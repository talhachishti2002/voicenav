import { createLogger } from '../utils/logger.js';
import { getSessionState, setSessionState, getSettings, appendHistory } from '../utils/storage.js';
import { classifyRule, normalizeUtterance } from '../nlu/rule-classifier.js';
import { classifyML } from '../nlu/ml-classifier.js';
import { extractSlots } from '../nlu/slot-extractor.js';
import { INTENTS } from '../nlu/intents.js';
import { planWithLLM, isMultiStepCommand } from '../nlu/llm-fallback.js';

const log = createLogger('SW');
let mlModelPromise = null;

async function loadMLModel() {
  if (!mlModelPromise) {
    mlModelPromise = fetch(chrome.runtime.getURL('data/model.json'))
      .then((res) => (res.ok ? res.json() : null))
      .catch((err) => {
        log.warn('Could not load model.json, using rule fallback:', err.message);
        return null;
      });
  }
  return mlModelPromise;
}

/**
 * Primary NLU pipeline: ML classifier -> Rule classifier fallback.
 */
export async function classifyUtterance(text) {
  const model = await loadMLModel();
  if (model) {
    const mlRes = classifyML(text, model, 'naive_bayes');
    if (mlRes.intent !== 'unknown' && mlRes.confidence >= 0.45) {
      return mlRes;
    }
    const ruleRes = classifyRule(text);
    if (ruleRes.intent !== 'unknown' && ruleRes.confidence >= 0.5) {
      return ruleRes;
    }
    return mlRes.confidence >= ruleRes.confidence ? mlRes : ruleRes;
  }
  return classifyRule(text);
}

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

if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err) => {
    log.warn('Failed to set side panel behavior:', err.message);
  });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  log.info('Extension installed/updated:', details.reason);
  await setSessionState({ listening: false, lastStatus: 'Ready', pendingConfirmation: null });
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-listening') return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ tabId: tab.id });
    }
    setTimeout(() => {
      chrome.runtime.sendMessage({ type: 'TOGGLE_LISTENING' }).catch(() => {});
    }, 150);
  } catch (err) {
    log.warn('Command handler error:', err.message);
  }
});

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

async function sendToActiveTab(payload) {
  const tab = await getActiveTab();
  if (!tab?.id) {
    return { ok: false, restricted: false, error: 'No active tab found.' };
  }
  if (isRestrictedUrl(tab.url)) {
    return {
      ok: false,
      restricted: true,
      url: tab.url,
      error: 'VoiceNav cannot control restricted browser pages (such as chrome:// or Chrome Web Store).'
    };
  }

  try {
    const response = await chrome.tabs.sendMessage(tab.id, payload);
    return { ok: true, tabId: tab.id, url: tab.url, title: tab.title, response };
  } catch (firstErr) {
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

async function executeBrowserIntent(intent, slots) {
  const tab = await getActiveTab();

  switch (intent) {
    case 'new_tab': {
      await chrome.tabs.create({});
      return { ok: true, ack: 'Opened new tab', spoken: 'Opened a new tab' };
    }

    case 'close_tab': {
      if (!tab?.id) return { ok: false, error: 'No active tab to close', spoken: 'No active tab' };
      await chrome.tabs.remove(tab.id);
      return { ok: true, ack: 'Closed current tab', spoken: 'Closed tab' };
    }

    case 'next_tab':
    case 'prev_tab': {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      if (tabs.length <= 1 || !tab) {
        return { ok: false, error: 'Only one tab is open', spoken: 'No other tab to switch to' };
      }
      const idx = tabs.findIndex((t) => t.id === tab.id);
      const delta = intent === 'next_tab' ? 1 : -1;
      const targetTab = tabs[(idx + delta + tabs.length) % tabs.length];
      await chrome.tabs.update(targetTab.id, { active: true });
      return {
        ok: true,
        ack: `Switched to ${targetTab.title || 'tab'}`,
        spoken: intent === 'next_tab' ? 'Next tab' : 'Previous tab'
      };
    }

    case 'open_url': {
      if (!slots.url) {
        return { ok: false, error: 'No URL detected', spoken: 'Which website should I open?' };
      }
      if (tab?.id) {
        await chrome.tabs.update(tab.id, { url: slots.url });
      } else {
        await chrome.tabs.create({ url: slots.url });
      }
      return { ok: true, ack: `Opening ${slots.url}`, spoken: `Opening ${slots.url}` };
    }

    case 'zoom_in':
    case 'zoom_out': {
      if (!tab?.id) return { ok: false, error: 'No active tab', spoken: 'No active tab' };
      const currentZoom = await chrome.tabs.getZoom(tab.id);
      const step = intent === 'zoom_in' ? 0.15 : -0.15;
      const nextZoom = Math.min(3.0, Math.max(0.3, Math.round((currentZoom + step) * 100) / 100));
      await chrome.tabs.setZoom(tab.id, nextZoom);
      const pct = Math.round(nextZoom * 100);
      return { ok: true, ack: `Zoom set to ${pct}%`, spoken: `Zoom ${pct} percent` };
    }

    case 'help': {
      let contextHint = 'Try saying "scroll down", "show numbers", or "search for ...".';
      const scanRes = await sendToActiveTab({ type: 'SCAN_DOM' });
      if (scanRes.ok && scanRes.response?.ok) {
        const count = scanRes.response.descriptors?.length || 0;
        const secCount = scanRes.response.sections?.length || 0;
        const hasSearch = scanRes.response.descriptors?.some(
          (d) => d.type === 'search' || d.role === 'searchbox' || /search/i.test(d.searchableText)
        );
        contextHint = `This page has ${count} actionable elements${hasSearch ? ', a search box' : ''}, and ${secCount} sections.`;
      }
      return {
        ok: true,
        showHelp: true,
        contextHint,
        commands: INTENTS.map((i) => ({ name: i.name, example: i.examples[0], description: i.description })),
        ack: 'Displayed command help',
        spoken: `Here are available commands. ${contextHint}`
      };
    }

    case 'stop_listening': {
      return { ok: true, stopListening: true, ack: 'Stopped listening', spoken: 'Stopping voice control' };
    }

    case 'stop_reading': {
      return { ok: true, stopReading: true, ack: 'Stopped reading', spoken: '' };
    }

    default:
      return null;
  }
}

async function executeLLMPlan(text, settings) {
  const scanRes = await sendToActiveTab({ type: 'SCAN_DOM' });
  if (!scanRes.ok) {
    return {
      ok: false,
      restricted: scanRes.restricted,
      error: scanRes.error,
      spoken: scanRes.restricted ? 'Cannot run on this browser page' : 'Unable to reach page'
    };
  }

  const descriptors = scanRes.response?.descriptors || [];
  const llmRes = await planWithLLM(text, descriptors, {
    provider: settings.llmProvider || 'gemini',
    apiKey: settings.llmApiKey,
    timeoutMs: 10000
  });

  if (!llmRes.ok) {
    return { ok: false, fallbackToLocal: true, error: llmRes.error };
  }

  const stepLogs = [];
  let lastSpoken = 'Done';

  for (const act of llmRes.plan.actions) {
    if (act.type === 'open_url') {
      await chrome.tabs.update(scanRes.tabId, { url: act.url });
      stepLogs.push(`Opened ${act.url}`);
      lastSpoken = `Opening ${act.url}`;
      continue;
    }

    const mappedCommand = {
      intent:
        act.type === 'type' ? 'type_text'
          : act.type === 'scroll' ? `scroll_${act.direction || 'down'}`
          : act.type,
      slots: {
        text: act.text || null,
        target: null,
        url: act.url || null,
        direction: act.direction || null
      },
      resolvedElementId: act.id,
      transcript: text,
      confidence: 1
    };

    const execRes = await sendToActiveTab({
      type: 'EXECUTE_ACTION',
      command: mappedCommand,
      options: { scrollRatio: settings.scrollRatio, overlayColor: settings.overlayColor }
    });

    const resp = execRes.response || { ok: false, error: execRes.error };
    if (resp.needsConfirmation) {
      await setSessionState({ pendingConfirmation: resp.pendingCommand });
      return {
        ok: false,
        needsConfirmation: true,
        intent: 'llm_plan',
        confidence: 1,
        source: `llm-${llmRes.provider}`,
        error: resp.error,
        spoken: resp.spoken
      };
    }

    if (!resp.ok) {
      return {
        ok: false,
        intent: 'llm_plan',
        confidence: 1,
        source: `llm-${llmRes.provider}`,
        error: resp.error || 'LLM step failed',
        spoken: resp.spoken || 'One of the planned steps failed'
      };
    }
    stepLogs.push(resp.ack || act.type);
    if (resp.spoken) lastSpoken = resp.spoken;
  }

  await appendHistory({
    text,
    intent: 'llm_plan',
    confidence: 1,
    ok: true,
    timestamp: Date.now()
  });

  return {
    ok: true,
    intent: 'llm_plan',
    confidence: 1,
    source: `llm-${llmRes.provider}`,
    ack: stepLogs.join(' → '),
    spoken: lastSpoken
  };
}

async function processCommandTranscript(text) {
  const settings = await getSettings();
  const session = await getSessionState();
  const norm = normalizeUtterance(text);

  // Check if awaiting confirmation for a destructive action.
  if (session.pendingConfirmation) {
    if (/^(?:confirm|yes|proceed|do it|yes please)$/.test(norm)) {
      const pending = session.pendingConfirmation;
      await setSessionState({ pendingConfirmation: null });
      const tabRes = await sendToActiveTab({
        type: 'EXECUTE_ACTION',
        command: { ...pending, confirmed: true },
        options: { scrollRatio: settings.scrollRatio }
      });
      return {
        intent: pending.intent,
        confidence: 1,
        slots: pending.slots,
        source: 'confirmation',
        ...(tabRes.response || tabRes)
      };
    }
    if (/^(?:cancel|no|abort|stop|never mind)$/.test(norm)) {
      await setSessionState({ pendingConfirmation: null });
      return {
        ok: true,
        intent: 'cancel',
        confidence: 1,
        source: 'confirmation',
        ack: 'Cancelled destructive action',
        spoken: 'Action cancelled'
      };
    }
  }

  // Optional LLM planner for multi-step commands when enabled with a key.
  if (settings.llmEnabled && settings.llmApiKey && isMultiStepCommand(text)) {
    const llmPlanResult = await executeLLMPlan(text, settings);
    if (!llmPlanResult.fallbackToLocal) {
      return llmPlanResult;
    }
    log.warn('Multi-step LLM plan fell back to local NLU:', llmPlanResult.error);
  }

  const classification = await classifyUtterance(text);
  const slots = extractSlots(text, classification.intent);

  if (classification.intent === 'unknown' || classification.confidence < 0.45) {
    if (settings.embeddingsEnabled) {
      return {
        ok: false,
        needsSemanticIntent: true,
        text,
        intent: classification.intent,
        confidence: classification.confidence,
        source: classification.source
      };
    }
    if (settings.llmEnabled && settings.llmApiKey) {
      const llmFallbackResult = await executeLLMPlan(text, settings);
      if (!llmFallbackResult.fallbackToLocal) {
        return llmFallbackResult;
      }
      log.warn('LLM fallback failed:', llmFallbackResult.error);
    }
    return {
      ok: false,
      intent: 'unknown',
      confidence: classification.confidence,
      slots,
      source: classification.source,
      error: `Did not understand: "${text}"`,
      spoken: "Sorry, I didn't understand that command. Say help for options."
    };
  }

  return dispatchClassifiedCommand(text, classification, slots, settings);
}

async function dispatchClassifiedCommand(text, classification, slots, settings, preResolved = {}) {
  // Handle browser/UI-level intents first.
  const browserRes = await executeBrowserIntent(classification.intent, slots);
  if (browserRes) {
    await appendHistory({
      text,
      intent: classification.intent,
      confidence: classification.confidence,
      ok: browserRes.ok,
      timestamp: Date.now()
    });
    return {
      intent: classification.intent,
      confidence: classification.confidence,
      slots,
      source: classification.source,
      ...browserRes
    };
  }

  const command = {
    intent: classification.intent,
    slots,
    transcript: text,
    confidence: classification.confidence,
    ...preResolved
  };

  // If semantic embeddings are enabled and element/section isn't resolved yet,
  // scan the DOM and let sidepanel compute MiniLM semantic scores in WASM.
  const needsSemanticTarget =
    settings.embeddingsEnabled &&
    !preResolved.skipSemantic &&
    ['click', 'focus', 'go_to_section'].includes(classification.intent) &&
    !(classification.intent === 'click' && slots.number != null);

  if (needsSemanticTarget) {
    const scanRes = await sendToActiveTab({ type: 'SCAN_DOM' });
    if (!scanRes.ok) {
      return {
        ok: false,
        restricted: scanRes.restricted,
        intent: classification.intent,
        confidence: classification.confidence,
        slots,
        source: classification.source,
        error: scanRes.error,
        spoken: scanRes.restricted ? 'Cannot run on this browser page' : 'Unable to reach this page'
      };
    }
    if (scanRes.response?.ok) {
      return {
        ok: true,
        needsSemanticMatching: true,
        command,
        descriptors: scanRes.response.descriptors,
        sections: scanRes.response.sections,
        cacheVersion: scanRes.response.cacheVersion,
        pageKey: scanRes.url || `tab-${scanRes.tabId}`,
        intent: classification.intent,
        confidence: classification.confidence,
        slots,
        source: classification.source
      };
    }
  }

  const tabResult = await sendToActiveTab({
    type: 'EXECUTE_ACTION',
    command,
    options: { scrollRatio: settings.scrollRatio, overlayColor: settings.overlayColor }
  });

  if (!tabResult.ok) {
    return {
      ok: false,
      restricted: tabResult.restricted,
      intent: classification.intent,
      confidence: classification.confidence,
      slots,
      source: classification.source,
      error: tabResult.error,
      spoken: tabResult.restricted ? 'Cannot run on this browser page' : 'Unable to reach this page'
    };
  }

  const pageResp = tabResult.response || { ok: false, error: 'Empty response from page' };

  // Handle fallback search redirect if the page had no search box.
  if (!pageResp.ok && pageResp.fallbackSearchUrl) {
    await chrome.tabs.update(tabResult.tabId, { url: pageResp.fallbackSearchUrl });
    return {
      ok: true,
      intent: classification.intent,
      confidence: classification.confidence,
      slots,
      source: classification.source,
      ack: pageResp.ack,
      spoken: pageResp.spoken
    };
  }

  if (pageResp.needsConfirmation && pageResp.pendingCommand) {
    await setSessionState({ pendingConfirmation: pageResp.pendingCommand });
  }

  await appendHistory({
    text,
    intent: classification.intent,
    confidence: classification.confidence,
    ok: Boolean(pageResp.ok),
    timestamp: Date.now()
  });

  return {
    intent: classification.intent,
    confidence: classification.confidence,
    slots,
    source: classification.source,
    ...pageResp
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case 'VOICE_TRANSCRIPT': {
        const { text, isFinal } = message;
        await setSessionState({
          lastTranscript: text || '',
          lastStatus: isFinal ? `Command: "${text}"` : 'Listening...'
        });

        if (!isFinal) {
          const preview = await sendToActiveTab({
            type: 'SHOW_HEARD_TOAST',
            text,
            isFinal: false
          });
          sendResponse(preview);
          break;
        }

        const result = await processCommandTranscript(text);
        sendResponse(result);
        break;
      }

      case 'LLM_FALLBACK': {
        const settings = await getSettings();
        if (!settings.llmEnabled || !settings.llmApiKey) {
          sendResponse({
            ok: false,
            intent: 'unknown',
            confidence: 0,
            source: 'local',
            error: `Did not understand: "${message.text}"`,
            spoken: "Sorry, I didn't understand that command."
          });
          break;
        }
        const llmRes = await executeLLMPlan(message.text, settings);
        sendResponse(llmRes);
        break;
      }

      case 'EXECUTE_RESOLVED_COMMAND': {
        const settings = await getSettings();
        const { text, classification, slots, resolvedElementId, resolvedSectionId } = message;
        const result = await dispatchClassifiedCommand(
          text || classification?.intent || '',
          classification || { intent: message.command?.intent, confidence: 1, source: 'semantic' },
          slots || message.command?.slots || {},
          settings,
          { resolvedElementId, resolvedSectionId, skipSemantic: true }
        );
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

      default:
        sendResponse({ ok: false, error: `Unknown message type: ${message?.type}` });
    }
  })();

  return true;
});
