# jmark

Chrome extension that downloads JIRA Cloud ticket descriptions as Markdown files.

Navigate to any JIRA ticket, click the extension icon, hit **Download as Markdown** — done. The file is saved as `PROJ-123.md` with the ticket title, URL, and full description body.

---

## Features

- Converts JIRA rich-text descriptions to clean Markdown
- Supports headings, bold/italic/strikethrough, inline code, fenced code blocks (with language), unordered/ordered/task lists, nested lists, links, images, blockquotes, tables
- Filename matches ticket ID (e.g. `DATA-42.md`)
- Works on any `*.atlassian.net/browse/*` URL
- No external dependencies — pure DOM walker, no bundler needed

---

## Installation

### From source (Developer mode)

```bash
# 1. Clone or download this repository
git clone <repo-url>
cd jira-chrome-extension

# 2. Generate the extension icons
npm run create-icons

# 3. Open Chrome and navigate to:
#    chrome://extensions/

# 4. Enable "Developer mode" (top-right toggle)

# 5. Click "Load unpacked" and select this directory
```

The jmark icon appears in the Chrome toolbar.

---

## Usage

1. Open any JIRA Cloud ticket: `https://your-org.atlassian.net/browse/PROJ-123`
2. Click the **jmark** icon in the toolbar
3. Click **Download as Markdown**
4. File downloads as `PROJ-123.md`

### Output format

```markdown
# PROJ-123: My Ticket Title

**URL:** https://your-org.atlassian.net/browse/PROJ-123

---

Description content here, fully converted to Markdown...
```

---

## Development

### Prerequisites

- Node.js 16+
- npm

### Setup

```bash
npm install
npm run create-icons
```

### Run tests

```bash
npm test
```

37 unit tests cover all conversion logic: headings, inline formatting, code blocks, lists (including JIRA task lists), tables, links, images, and whitespace normalisation.

### Project structure

```
jira-chrome-extension/
├── manifest.json              MV3 extension manifest
├── content.js                 Content script: DOM extraction + HTML→Markdown converter
├── popup.html                 Extension popup markup
├── popup.js                   Popup logic; relays messages to the content script
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── scripts/
│   └── create-icons.js        Generates PNG icons using Node.js built-ins only
├── tests/
│   └── converter.test.js      Jest unit tests (jsdom environment)
├── package.json
└── docs-claude/
    └── project-overview.md    Architecture and design decisions
```

---

## Custom / Self-hosted JIRA

The extension targets `*.atlassian.net` only. To support a self-hosted instance:

1. Add the domain to `host_permissions` in `manifest.json`
2. Add a matching entry to `content_scripts[0].matches`
3. Update `isJiraTicketPage()` in `popup.js` to match the new URL pattern

---

## Limitations

- JIRA Cloud only by default (see above for self-hosted)
- Attachments and inline images hosted on JIRA's CDN are preserved as image links, not downloaded
- Emoji, status lozenges, and mention badges render as plain text
