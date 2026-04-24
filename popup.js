/**
 * jmark — popup script
 *
 * Checks whether the active tab is a JIRA ticket page and, when the user
 * clicks the download button, sends a message to the content script to
 * trigger extraction and download.
 */

'use strict';

const downloadButton = document.getElementById('downloadBtn');
const statusElement = document.getElementById('status');

/**
 * Returns true when the given URL matches a JIRA Cloud ticket page.
 *
 * @param {string} url - The URL to test.
 * @returns {boolean}
 */
function isJiraTicketPage(url) {
  return /https?:\/\/[^/]+\.atlassian\.net\/browse\/[A-Za-z0-9]+-\d+/i.test(url);
}

/**
 * Updates the status message displayed below the download button.
 *
 * @param {string}  message - Text to show.
 * @param {boolean} isError - When true, styles the message as an error.
 * @returns {void}
 */
function setStatus(message, isError = false) {
  statusElement.textContent = message;
  statusElement.className = `status${isError ? ' status--error' : ''}`;
}

/**
 * Sends a download request to the content script and handles the response.
 * If the content script is not present (e.g. page opened before extension
 * was installed), injects it dynamically and retries once.
 *
 * @param {number} tabId - ID of the active Chrome tab.
 * @returns {Promise<void>}
 */
async function triggerDownload(tabId) {
  downloadButton.disabled = true;
  setStatus('Extracting description…');

  try {
    const response = await sendDownloadMessage(tabId);
    handleDownloadResponse(response);
  } catch (firstError) {
    // Content script may not be loaded if the page was open before install.
    if (firstError.message && firstError.message.includes('Receiving end does not exist')) {
      try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
        const response = await sendDownloadMessage(tabId);
        handleDownloadResponse(response);
      } catch (retryError) {
        setStatus(`Error: ${retryError.message}`, true);
      }
    } else {
      setStatus(`Error: ${firstError.message}`, true);
    }
  } finally {
    downloadButton.disabled = false;
  }
}

/**
 * Sends the download action message to the content script in the given tab.
 *
 * @param {number} tabId - ID of the Chrome tab to message.
 * @returns {Promise<Object>} Response from the content script.
 */
function sendDownloadMessage(tabId) {
  return chrome.tabs.sendMessage(tabId, { action: 'download' });
}

/**
 * Processes the response from the content script and updates the status UI.
 *
 * @param {{ success: boolean, filename?: string, error?: string }|null} response
 * @returns {void}
 */
function handleDownloadResponse(response) {
  if (response && response.success) {
    setStatus(`Saved: ${response.filename}`);
  } else {
    const errorMessage = (response && response.error) ? response.error : 'Unknown error';
    setStatus(`Error: ${errorMessage}`, true);
  }
}

/**
 * Initialises the popup: queries the active tab and enables or disables
 * the download button based on whether the page is a JIRA ticket.
 *
 * @returns {Promise<void>}
 */
async function initialize() {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!activeTab || !isJiraTicketPage(activeTab.url || '')) {
    downloadButton.disabled = true;
    setStatus('Open a JIRA ticket to use jmark');
    return;
  }

  downloadButton.addEventListener('click', () => triggerDownload(activeTab.id));
}

initialize();
