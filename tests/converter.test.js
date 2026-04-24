/**
 * converter.test.js
 *
 * Unit tests for jmark's HTML-to-Markdown conversion logic.
 * Uses jsdom (via jest-environment-jsdom) to provide the DOM environment.
 */

'use strict';

// Mock the Chrome extension API before importing content.js so the
// onMessage listener registration does not throw in the test environment.
global.chrome = {
  runtime: {
    onMessage: { addListener: jest.fn() },
  },
};

const {
  extractTicketId,
  elementToMarkdown,
  convertNodeToMarkdown,
  convertListToMarkdown,
  convertTableToMarkdown,
} = require('../content.js');

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Creates a <div> element containing the provided HTML string.
 * Useful for wrapping test HTML in a single root node.
 *
 * @param {string} html - Inner HTML to set on the wrapper div.
 * @returns {HTMLDivElement} Wrapper element with the provided HTML.
 */
function createContainer(html) {
  const container = document.createElement('div');
  container.innerHTML = html;
  return container;
}

// ─── extractTicketId ────────────────────────────────────────────────────────

describe('extractTicketId', () => {
  beforeEach(() => {
    // jsdom allows reassigning window.location in tests via this pattern.
    delete window.location;
    window.location = { pathname: '/', href: 'http://example.atlassian.net/' };
  });

  it('extracts a standard uppercase ticket ID from the URL path', () => {
    window.location.pathname = '/browse/PROJ-123';
    expect(extractTicketId()).toBe('PROJ-123');
  });

  it('normalises a lowercase ticket ID to uppercase', () => {
    window.location.pathname = '/browse/abc-456';
    expect(extractTicketId()).toBe('ABC-456');
  });

  it('handles numeric-only project keys', () => {
    window.location.pathname = '/browse/DATA2-99';
    expect(extractTicketId()).toBe('DATA2-99');
  });

  it('returns the JIRA-TICKET fallback when no ticket ID is present', () => {
    window.location.pathname = '/jira/software/projects';
    expect(extractTicketId()).toBe('JIRA-TICKET');
  });
});

// ─── Headings ───────────────────────────────────────────────────────────────

describe('elementToMarkdown — headings', () => {
  it.each([1, 2, 3, 4, 5, 6])('converts <h%i> to the correct Markdown heading', (level) => {
    const hashes = '#'.repeat(level);
    const container = createContainer(`<h${level}>Heading ${level}</h${level}>`);
    expect(elementToMarkdown(container)).toBe(`${hashes} Heading ${level}`);
  });
});

// ─── Inline formatting ───────────────────────────────────────────────────────

describe('elementToMarkdown — inline formatting', () => {
  it('wraps <strong> content in double asterisks', () => {
    const container = createContainer('<p>Some <strong>bold</strong> text</p>');
    expect(elementToMarkdown(container)).toContain('**bold**');
  });

  it('wraps <b> content in double asterisks', () => {
    const container = createContainer('<p>Some <b>bold</b> text</p>');
    expect(elementToMarkdown(container)).toContain('**bold**');
  });

  it('wraps <em> content in single asterisks', () => {
    const container = createContainer('<p>Some <em>italic</em> text</p>');
    expect(elementToMarkdown(container)).toContain('*italic*');
  });

  it('wraps <i> content in single asterisks', () => {
    const container = createContainer('<p>Some <i>italic</i> text</p>');
    expect(elementToMarkdown(container)).toContain('*italic*');
  });

  it('wraps <s> content in double tildes (strikethrough)', () => {
    const container = createContainer('<p>Some <s>struck</s> text</p>');
    expect(elementToMarkdown(container)).toContain('~~struck~~');
  });

  it('wraps <del> content in double tildes (strikethrough)', () => {
    const container = createContainer('<p>Some <del>struck</del> text</p>');
    expect(elementToMarkdown(container)).toContain('~~struck~~');
  });

  it('wraps <code> outside a <pre> in backticks', () => {
    const container = createContainer('<p>Run <code>npm install</code> first</p>');
    expect(elementToMarkdown(container)).toContain('`npm install`');
  });
});

// ─── Links and Images ────────────────────────────────────────────────────────

describe('elementToMarkdown — links and images', () => {
  it('converts an <a> element to a Markdown link', () => {
    const container = createContainer('<p><a href="https://example.com">Click here</a></p>');
    expect(elementToMarkdown(container)).toContain('[Click here](https://example.com)');
  });

  it('returns just the href when link text equals the href', () => {
    const container = createContainer('<p><a href="https://example.com">https://example.com</a></p>');
    expect(elementToMarkdown(container)).toContain('https://example.com');
    expect(elementToMarkdown(container)).not.toContain('[https://example.com](https://example.com)');
  });

  it('converts an <img> element to Markdown image syntax', () => {
    const container = createContainer('<img src="https://img.example.com/photo.png" alt="A photo">');
    expect(elementToMarkdown(container)).toContain('![A photo](https://img.example.com/photo.png)');
  });

  it('uses "image" as alt text when no alt attribute is present', () => {
    const container = createContainer('<img src="https://img.example.com/x.png">');
    expect(elementToMarkdown(container)).toContain('![image]');
  });
});

// ─── Code blocks ─────────────────────────────────────────────────────────────

describe('elementToMarkdown — code blocks', () => {
  it('converts a <pre><code> block to a fenced code block', () => {
    const container = createContainer('<pre><code>const x = 1;</code></pre>');
    const result = elementToMarkdown(container);
    expect(result).toContain('```');
    expect(result).toContain('const x = 1;');
  });

  it('includes the language when data-language is set on <pre>', () => {
    const container = createContainer('<pre data-language="javascript"><code>const x = 1;</code></pre>');
    expect(elementToMarkdown(container)).toContain('```javascript');
  });

  it('includes the language when language-* class is set on <code>', () => {
    const container = createContainer('<pre><code class="language-python">print("hi")</code></pre>');
    expect(elementToMarkdown(container)).toContain('```python');
  });

  it('produces a plain fenced block when no language is specified', () => {
    const container = createContainer('<pre><code>plain text</code></pre>');
    expect(elementToMarkdown(container)).toMatch(/^```\nplain text/);
  });
});

// ─── Lists ────────────────────────────────────────────────────────────────────

describe('convertListToMarkdown — unordered lists', () => {
  it('converts a simple <ul> to a Markdown bullet list', () => {
    const list = document.createElement('ul');
    list.innerHTML = '<li>Alpha</li><li>Beta</li><li>Gamma</li>';
    const result = convertListToMarkdown(list, false, 0);
    expect(result).toContain('- Alpha');
    expect(result).toContain('- Beta');
    expect(result).toContain('- Gamma');
  });

  it('indents nested <ul> items by two spaces per level', () => {
    const list = document.createElement('ul');
    list.innerHTML = '<li>Parent<ul><li>Child</li></ul></li>';
    const result = convertListToMarkdown(list, false, 0);
    expect(result).toContain('- Parent');
    expect(result).toContain('  - Child');
  });
});

describe('convertListToMarkdown — ordered lists', () => {
  it('converts a simple <ol> to a numbered Markdown list', () => {
    const list = document.createElement('ol');
    list.innerHTML = '<li>First</li><li>Second</li><li>Third</li>';
    const result = convertListToMarkdown(list, true, 0);
    expect(result).toContain('1. First');
    expect(result).toContain('2. Second');
    expect(result).toContain('3. Third');
  });
});

describe('convertListToMarkdown — task lists', () => {
  it('renders unchecked items as "- [ ]"', () => {
    const list = document.createElement('ul');
    list.setAttribute('data-task-list', '');
    list.innerHTML = '<li data-task-type="TODO">Pending task</li>';
    const result = convertListToMarkdown(list, false, 0);
    expect(result).toContain('- [ ] Pending task');
  });

  it('renders checked items as "- [x]"', () => {
    const list = document.createElement('ul');
    list.setAttribute('data-task-list', '');
    list.innerHTML = '<li data-task-type="DONE">Completed task</li>';
    const result = convertListToMarkdown(list, false, 0);
    expect(result).toContain('- [x] Completed task');
  });
});

// ─── Tables ───────────────────────────────────────────────────────────────────

describe('convertTableToMarkdown', () => {
  it('converts a simple table to GFM Markdown format', () => {
    const table = document.createElement('table');
    table.innerHTML = `
      <tr><th>Name</th><th>Role</th></tr>
      <tr><td>Alice</td><td>Engineer</td></tr>
      <tr><td>Bob</td><td>Designer</td></tr>
    `;
    const result = convertTableToMarkdown(table);
    expect(result).toContain('| Name | Role |');
    expect(result).toContain('| --- | --- |');
    expect(result).toContain('| Alice | Engineer |');
    expect(result).toContain('| Bob | Designer |');
  });

  it('escapes pipe characters in cell content', () => {
    const table = document.createElement('table');
    table.innerHTML = '<tr><th>Expr</th></tr><tr><td>a | b</td></tr>';
    const result = convertTableToMarkdown(table);
    expect(result).toContain('a \\| b');
  });

  it('returns empty string for a table with no rows', () => {
    const table = document.createElement('table');
    expect(convertTableToMarkdown(table)).toBe('');
  });
});

// ─── Block elements ───────────────────────────────────────────────────────────

describe('elementToMarkdown — block elements', () => {
  it('converts <blockquote> lines with > prefix', () => {
    const container = createContainer('<blockquote><p>Quoted text</p></blockquote>');
    expect(elementToMarkdown(container)).toContain('> Quoted text');
  });

  it('converts <hr> to Markdown horizontal rule', () => {
    const container = createContainer('<p>Above</p><hr><p>Below</p>');
    expect(elementToMarkdown(container)).toContain('---');
  });

  it('converts <br> to a newline', () => {
    const node = document.createElement('br');
    expect(convertNodeToMarkdown(node)).toBe('\n');
  });
});

// ─── Whitespace normalisation ─────────────────────────────────────────────────

describe('elementToMarkdown — whitespace', () => {
  it('collapses more than two consecutive newlines to two', () => {
    const container = createContainer('<h1>A</h1><h2>B</h2><h3>C</h3>');
    const result = elementToMarkdown(container);
    expect(result).not.toMatch(/\n{3,}/);
  });
});
