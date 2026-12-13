import { createLogger } from '../utils/logger.js';
import { getSessionState, setSessionState } from '../utils/storage.js';

const log = createLogger('SW');

const RESTRICTED_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'edge://',
  'about:',
  'view-source:',
  'devtools://'
];

const RESTRICTED_HOSTS = [
  'chrome.google.com/webstore',
  'chromewebstore.google.com'
];

export function isRestrictedUrl(url) {
  if (!url) return true;
  if (RESTRICTED_PREFIXES.some((prefix) => url.startsWith(prefix))) return true;
  if (RESTRICTED_HOSTS.some((host) => url.includes(host))) return true;
  return false;
}

// Configure the side panel to open when the toolbar action icon is clicked.
if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err) => {
    log.warn('Failed to set side panel behavior:', err.message);
  });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  log.info('Extension installed/updated:', details.reason);
  await setSessionState({ listening: false, lastStatus: 'Ready' });
});

// Handle Alt+Shift+V shortcut: open side panel and tell it to toggle listening.
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-listening') return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ tabId: tab.id });
    }
    // Give the side panel a moment to mount if it was just opened, then signal toggle.
    setTimeout(() => {
      chrome.runtime.sendMessage({ type: 'TOGGLE_LISTENING' }).catch(() => {});
    }, 150);
  } catch (err) {
    log.warn('Command handler error:', err.message);
  }
});

/**
 * Send a message to the active tab's content script, injecting content.js on demand
 * if the tab was already open before the extension loaded.
 */
async function sendToActiveTab(payload) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    return { ok: false, restricted: false, error: 'No active tab found.' };
  }
  if (isRestrictedUrl(tab.url)) {
    return {
      ok: false,
      restricted: true,
      url: tab.url,
      error: 'VoiceNav cannot run on restricted browser pages (such as chrome:// or Chrome Web Store).'
    };
  }

  try {
    const response = await chrome.tabs.sendMessage(tab.id, payload);
    return { ok: true, tabId: tab.id, url: tab.url, title: tab.title, response };
  } catch (firstErr) {
    // Content script may not be injected yet (e.g. tab existed before load unpacked).
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['src/content/content.js']
      });
      const response = await chrome.tabs.sendMessage(tab.id, payload);
      return { ok: true, tabId: tab.id, url: tab.url, title: tab.title, response };
    } catch (injectErr) {
      return {
        ok: false,
        restricted: false,
        url: tab.url,
        error: `Could not reach page content script: ${injectErr.message || firstErr.message}`
      };
    }
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case 'VOICE_TRANSCRIPT': {
        const { text, isFinal, confidence } = message;
        await setSessionState({
          lastTranscript: text || '',
          lastStatus: isFinal ? `Heard: "${text}"` : 'Listening...'
        });
        const result = await sendToActiveTab({
          type: 'SHOW_HEARD_TOAST',
          text,
          isFinal,
          confidence
        });
        sendResponse(result);
        break;
      }

      case 'SET_LISTENING_STATE': {
        const state = await setSessionState({
          listening: Boolean(message.listening),
          lastStatus: message.listening ? 'Listening...' : 'Paused'
        });
        sendResponse({ ok: true, state });
        break;
      }

      case 'GET_SESSION_STATE': {
        const state = await getSessionState();
        sendResponse({ ok: true, state });
        break;
      }

      case 'PING_ACTIVE_TAB': {
        const result = await sendToActiveTab({ type: 'PING' });
        sendResponse(result);
        break;
      }

      default:
        sendResponse({ ok: false, error: `Unknown message type: ${message?.type}` });
    }
  })();

  // Keep message channel open for async response.
  return true;
});
