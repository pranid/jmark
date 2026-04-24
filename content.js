/**
 * jmark — content script
 *
 * Runs on JIRA Cloud ticket pages (*.atlassian.net/browse/*).
 * Extracts the ticket ID, title, and description, converts the
 * description from HTML to Markdown, and triggers a file download.
 */

'use strict';

/* ─── JIRA Page Extraction ─────────────────────────────────────────────────── */

/**
 * Extracts the JIRA ticket ID from the current page URL.
 *
 * @returns {string} Uppercase ticket ID (e.g. "PROJ-123") or "JIRA-TICKET" as fallback.
 */
function extractTicketId() {
  const match = window.location.pathname.match(/\/browse\/([A-Za-z0-9]+-\d+)/i);
  return match ? match[1].toUpperCase() : 'JIRA-TICKET';
}

/**
 * Extracts the ticket summary/title from the JIRA page DOM.
 * Tries several known selectors before falling back to the document title.
 *
 * @returns {string} Ticket title, or the first segment of document.title.
 */
function extractTitle() {
  const selectors = [
    '[data-testid="issue.views.issue-base.foundation.summary.heading"]',
    '[data-testid="issue-title"]',
    'h1[data-testid*="summary"]',
    '.issue-header-content h1',
    '#summary-val',
  ];

  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (element && element.textContent.trim()) {
      return element.textContent.trim();
    }
  }

  // Fallback: "PROJ-123: My ticket title - Jira" → "My ticket title"
  const titleMatch = document.title.match(/^[A-Za-z0-9]+-\d+[:\s]+(.+?)\s*[-–|]/i);
  if (titleMatch) return titleMatch[1].trim();

  return document.title.split(/[-–|]/)[0].trim();
}

/**
 * Locates the rendered description container element on the JIRA page.
 * Returns null when no non-empty description element is found.
 *
 * @returns {Element|null} The description root element, or null.
 */
function extractDescriptionElement() {
  const selectors = [
    '[data-testid="issue.views.field.rich-text.description"] .ak-renderer-document',
    '[data-component-selector="description-field"] .ak-renderer-document',
    '.ak-renderer-document',
    '[data-testid*="description"] [class*="renderer"]',
    '#description-val .user-content-block',
    '#description-val',
  ];

  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (element && element.textContent.trim().length > 0) {
      return element;
    }
  }

  return null;
}

/* ─── Language Detection ───────────────────────────────────────────────────── */

/**
 * Determines the programming language for a fenced code block by inspecting
 * CSS classes and data attributes on the pre/code elements and their parent.
 *
 * @param {Element} preElement  - The <pre> DOM element.
 * @param {Element|null} codeElement - The <code> child element, if present.
 * @returns {string} Language identifier string, or empty string if unknown.
 */
function detectCodeLanguage(preElement, codeElement) {
  const candidates = [preElement, codeElement, preElement.parentElement].filter(Boolean);

  for (const candidate of candidates) {
    const classAttribute = candidate.getAttribute('class') || '';
    const classMatch = classAttribute.match(/\blanguage-(\w+)\b/);
    if (classMatch) return classMatch[1];

    const dataLanguage = candidate.getAttribute('data-language');
    if (dataLanguage && dataLanguage !== 'none' && dataLanguage !== 'text') {
      return dataLanguage;
    }
  }

  return '';
}

/* ─── Markdown Conversion ──────────────────────────────────────────────────── */

/**
 * Converts an array/NodeList of DOM nodes to a Markdown string.
 *
 * @param {NodeList|Array<Node>} nodes   - Nodes to convert.
 * @param {Object}               context - Inherited conversion context.
 * @returns {string} Concatenated Markdown output.
 */
function convertNodesToMarkdown(nodes, context = {}) {
  return Array.from(nodes)
    .map(node => convertNodeToMarkdown(node, context))
    .join('');
}

/**
 * Converts a single DOM node to its Markdown equivalent.
 * Text nodes are returned as-is; unknown element tags recurse into children.
 *
 * @param {Node}   node    - The DOM node to convert.
 * @param {Object} context - Conversion context (e.g. { listDepth: number }).
 * @returns {string} Markdown string for this node and its descendants.
 */
function convertNodeToMarkdown(node, context = {}) {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const tag = node.tagName.toLowerCase();
  const children = node.childNodes;

  switch (tag) {
    case 'h1': return `\n# ${convertNodesToMarkdown(children).trim()}\n\n`;
    case 'h2': return `\n## ${convertNodesToMarkdown(children).trim()}\n\n`;
    case 'h3': return `\n### ${convertNodesToMarkdown(children).trim()}\n\n`;
    case 'h4': return `\n#### ${convertNodesToMarkdown(children).trim()}\n\n`;
    case 'h5': return `\n##### ${convertNodesToMarkdown(children).trim()}\n\n`;
    case 'h6': return `\n###### ${convertNodesToMarkdown(children).trim()}\n\n`;

    case 'p':
      return `${convertNodesToMarkdown(children)}\n\n`;

    case 'strong':
    case 'b':
      return `**${convertNodesToMarkdown(children)}**`;

    case 'em':
    case 'i':
      return `*${convertNodesToMarkdown(children)}*`;

    case 's':
    case 'del':
    case 'strike':
      return `~~${convertNodesToMarkdown(children)}~~`;

    case 'code': {
      // Inside a <pre> block the <pre> handler renders the fence — return raw text only.
      if (node.closest && node.closest('pre')) {
        return node.textContent;
      }
      return `\`${node.textContent}\``;
    }

    case 'pre': {
      const codeElement = node.querySelector('code');
      const codeContent = codeElement ? codeElement.textContent : node.textContent;
      const language = detectCodeLanguage(node, codeElement);
      return `\`\`\`${language}\n${codeContent.trim()}\n\`\`\`\n\n`;
    }

    case 'a': {
      const href = node.getAttribute('href') || '';
      const linkText = convertNodesToMarkdown(children).trim();
      if (!linkText || linkText === href) return href;
      return `[${linkText}](${href})`;
    }

    case 'img': {
      const src = node.getAttribute('src') || '';
      const alt = node.getAttribute('alt') || 'image';
      return `![${alt}](${src})`;
    }

    case 'ul':
      return `\n${convertListToMarkdown(node, false, context.listDepth || 0)}`;

    case 'ol':
      return `\n${convertListToMarkdown(node, true, context.listDepth || 0)}`;

    case 'li':
      // Handled structurally by convertListToMarkdown; this branch is a fallback.
      return convertNodesToMarkdown(children, context);

    case 'blockquote': {
      const quoteContent = convertNodesToMarkdown(children).trim();
      const quotedLines = quoteContent.split('\n').map(line => `> ${line}`).join('\n');
      return `${quotedLines}\n\n`;
    }

    case 'hr':
      return '\n---\n\n';

    case 'br':
      return '\n';

    case 'table':
      return convertTableToMarkdown(node);

    // These are visited via convertTableToMarkdown — suppress default recursion here.
    case 'thead':
    case 'tbody':
    case 'tfoot':
    case 'tr':
    case 'th':
    case 'td':
      return convertNodesToMarkdown(children, context);

    default:
      return convertNodesToMarkdown(children, context);
  }
}

/**
 * Converts a <ul> or <ol> element to a Markdown list string.
 * Supports arbitrary nesting and JIRA task-list items
 * (`data-task-list` on <ul>, `data-task-type` on <li>).
 *
 * @param {Element} listElement - The <ul> or <ol> DOM element.
 * @param {boolean} isOrdered   - True for ordered (<ol>), false for unordered (<ul>).
 * @param {number}  depth       - Current nesting depth (0 = top level).
 * @returns {string} Markdown list string, terminated with a blank line.
 */
function convertListToMarkdown(listElement, isOrdered, depth) {
  const indent = '  '.repeat(depth);
  const isTaskList = listElement.hasAttribute('data-task-list');
  let orderedIndex = 1;
  let result = '';

  for (const child of listElement.childNodes) {
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    if (child.tagName.toLowerCase() !== 'li') continue;

    let prefix;
    if (isTaskList) {
      const taskType = child.getAttribute('data-task-type');
      prefix = taskType === 'DONE' ? '- [x] ' : '- [ ] ';
    } else if (isOrdered) {
      prefix = `${orderedIndex}. `;
      orderedIndex++;
    } else {
      prefix = '- ';
    }

    const nestedBlocks = [];
    let itemText = '';

    for (const itemChild of child.childNodes) {
      const childTag = itemChild.nodeType === Node.ELEMENT_NODE
        ? itemChild.tagName.toLowerCase()
        : null;

      if (childTag === 'ul') {
        nestedBlocks.push(convertListToMarkdown(itemChild, false, depth + 1));
      } else if (childTag === 'ol') {
        nestedBlocks.push(convertListToMarkdown(itemChild, true, depth + 1));
      } else {
        itemText += convertNodeToMarkdown(itemChild, { listDepth: depth + 1 });
      }
    }

    result += `${indent}${prefix}${itemText.trim()}\n`;
    if (nestedBlocks.length > 0) {
      result += nestedBlocks.join('');
    }
  }

  return result + '\n';
}

/**
 * Converts an HTML <table> element to a GFM Markdown table.
 * The first row is treated as the header row; a separator is inserted after it.
 * Pipe characters inside cell content are escaped.
 *
 * @param {Element} tableElement - The <table> DOM element.
 * @returns {string} Markdown table string, or empty string for empty tables.
 */
function convertTableToMarkdown(tableElement) {
  const rows = Array.from(tableElement.querySelectorAll('tr'));
  if (rows.length === 0) return '';

  const tableData = rows.map(row => {
    const cells = Array.from(row.querySelectorAll('th, td'));
    return cells.map(cell => convertNodesToMarkdown(cell.childNodes).trim().replace(/\|/g, '\\|'));
  });

  const columnCount = Math.max(...tableData.map(row => row.length));

  // Pad all rows to the same column count.
  const normalizedRows = tableData.map(row => {
    while (row.length < columnCount) row.push('');
    return row;
  });

  const formatRow = columns => `| ${columns.join(' | ')} |`;
  const separatorRow = Array(columnCount).fill('---');

  const lines = [
    formatRow(normalizedRows[0]),
    formatRow(separatorRow),
    ...normalizedRows.slice(1).map(formatRow),
  ];

  return lines.join('\n') + '\n\n';
}

/**
 * Converts all children of a DOM element to a clean Markdown string.
 * Collapses more than two consecutive newlines to prevent excessive whitespace.
 *
 * @param {Element} element - Root DOM element whose content is converted.
 * @returns {string} Trimmed Markdown content.
 */
function elementToMarkdown(element) {
  const rawMarkdown = convertNodesToMarkdown(element.childNodes);
  return rawMarkdown.replace(/\n{3,}/g, '\n\n').trim();
}

/* ─── Download ─────────────────────────────────────────────────────────────── */

/**
 * Triggers a browser file download with the given content.
 *
 * @param {string} filename - Desired file name including extension.
 * @param {string} content  - UTF-8 string content for the file.
 * @returns {void}
 */
function downloadFile(filename, content) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(objectUrl);
}

/**
 * Orchestrates extraction, conversion, and download for the current JIRA ticket.
 * Returns a result object so the popup can display success/failure feedback.
 *
 * @returns {{ success: boolean, filename?: string, error?: string }}
 */
function handleDownload() {
  const ticketId = extractTicketId();
  const title = extractTitle();
  const descriptionElement = extractDescriptionElement();

  if (!descriptionElement) {
    return { success: false, error: 'Description element not found on page' };
  }

  const markdownBody = elementToMarkdown(descriptionElement);

  const fullContent = [
    `# ${ticketId}: ${title}`,
    '',
    `**URL:** ${window.location.href}`,
    '',
    '---',
    '',
    markdownBody,
  ].join('\n');

  const filename = `${ticketId}.md`;
  downloadFile(filename, fullContent);

  return { success: true, filename };
}

/* ─── Chrome Extension Wiring ──────────────────────────────────────────────── */

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === 'download') {
      const result = handleDownload();
      sendResponse(result);
    }
    // Return true to keep the message channel open for async sendResponse.
    return true;
  });
}

/* ─── Test Exports (Node.js / Jest context only) ───────────────────────────── */

if (typeof module !== 'undefined') {
  module.exports = {
    extractTicketId,
    elementToMarkdown,
    convertNodeToMarkdown,
    convertNodesToMarkdown,
    convertListToMarkdown,
    convertTableToMarkdown,
  };
}
