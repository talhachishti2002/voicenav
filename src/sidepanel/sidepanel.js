import { createLogger } from '../utils/logger.js';
import { getSettings, saveSettings, getHistory } from '../utils/storage.js';
import { speak, stopSpeaking, isCurrentlySpeaking, getLastSpokenText } from '../tts/speak.js';
import { INTENTS } from '../nlu/intents.js';
import { extractSlots } from '../nlu/slot-extractor.js';
import { rankElementsHybrid } from '../matching/tfidf.js';
import {
  initEmbeddings,
  computeSemanticElementScores,
  classifyIntentSemantic,
  rankSectionsSemantic
} from '../matching/embeddings.js';

const log = createLogger('SidePanel');

const micBtn = document.getElementById('mic-toggle-btn');
const micBtnLabel = document.getElementById('mic-btn-label');
const aiModeLabel = document.getElementById('ai-mode-label');
const ttsToggle = document.getElementById('tts-toggle');
const embeddingsToggle = document.getElementById('embeddings-toggle');
const pttHint = document.getElementById('ptt-hint');
const manualForm = document.getElementById('manual-cmd-form');
const manualInput = document.getElementById('manual-cmd-input');
const statusBadge = document.getElementById('status-badge');
const transcriptBox = document.getElementById('transcript-box');
const intentMeta = document.getElementById('intent-meta');
const confidencePill = document.getElementById('confidence-pill');
const commandLog = document.getElementById('command-log');
const clearLogBtn = document.getElementById('clear-log-btn');
const openOptionsBtn = document.getElementById('open-options-btn');
const helpBtn = document.getElementById('help-btn');
const helpCard = document.getElementById('help-card');
const helpContextHint = document.getElementById('help-context-hint');
const helpList = document.getElementById('help-list');
const closeHelpBtn = document.getElementById('close-help-btn');
const errorBanner = document.getElementById('error-banner');

let recognition = null;
let isListening = false;
let shouldKeepListening = false;
let cachedSettings = null;
let networkRetryCount = 0;
let pttActive = false;
let processingCommand = false;
let lastDispatchedText = '';
let lastDispatchedAt = 0;

function formatActiveEngine(s) {
  if (s?.llmEnabled && (s.llmProvider === 'ollama' || s.llmApiKey)) {
    const model = s.llmModel || (s.llmProvider === 'ollama' ? 'qwen2.5:3b' : 'LLM');
    return `High-Level LLM (${model})`;
  }
  if (s?.embeddingsEnabled) {
    return 'Local AI + MiniLM Embeddings';
  }
  return 'Local AI (Rules + Naive Bayes)';
}

async function refreshSettings() {
  cachedSettings = await getSettings();
  if (ttsToggle) {
    ttsToggle.checked = Boolean(cachedSettings.ttsEnabled);
  }
  if (embeddingsToggle) {
    embeddingsToggle.checked = Boolean(cachedSettings.embeddingsEnabled);
  }
  if (aiModeLabel) {
    aiModeLabel.textContent = formatActiveEngine(cachedSettings);
  }
  document.body.classList.toggle('high-contrast', Boolean(cachedSettings.highContrast));
  if (pttHint) {
    pttHint.innerHTML = cachedSettings.pushToTalk
      ? 'Hold <kbd>Space</kbd> to talk'
      : '<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>V</kbd>';
  }
  updateButtonUI(shouldKeepListening || isListening);
  return cachedSettings;
}

function setStatus(text, kind = 'idle') {
  statusBadge.textContent = text;
  statusBadge.className = `vn-badge vn-badge-${kind}`;
}

function showError(msg) {
  if (!msg) {
    errorBanner.classList.add('hidden');
    errorBanner.textContent = '';
    return;
  }
  errorBanner.textContent = msg;
  errorBanner.classList.remove('hidden');
}

function appendLog(text, detail, ok = true) {
  const li = document.createElement('li');
  li.className = `vn-log-item ${ok ? 'is-ok' : 'is-error'}`;
  const strong = document.createElement('strong');
  strong.textContent = text;
  const meta = document.createElement('span');
  meta.className = 'vn-log-meta';
  meta.textContent = detail;
  li.appendChild(strong);
  li.appendChild(meta);
  commandLog.prepend(li);
  while (commandLog.children.length > 30) {
    commandLog.removeChild(commandLog.lastChild);
  }
}

async function restoreHistory() {
  const history = await getHistory();
  for (const item of history.slice(0, 10).reverse()) {
    appendLog(item.text, `${item.intent} (${Math.round((item.confidence || 0) * 100)}%)`, Boolean(item.ok));
  }
}

function renderTranscript(text, isFinal, confidence) {
  transcriptBox.innerHTML = '';
  const span = document.createElement('span');
  span.className = isFinal ? 'vn-transcript-final' : 'vn-transcript-interim';
  span.textContent = text || '...';
  transcriptBox.appendChild(span);
  confidencePill.textContent = typeof confidence === 'number' && confidence > 0
    ? `${Math.round(confidence * 100)}%`
    : '—';
}

function renderHelp(commands, contextHint = '') {
  helpList.innerHTML = '';
  if (helpContextHint) {
    helpContextHint.textContent = contextHint;
  }
  for (const cmd of commands || []) {
    const li = document.createElement('li');
    const code = document.createElement('code');
    code.textContent = cmd.example;
    const span = document.createElement('span');
    span.textContent = ` — ${cmd.description}`;
    li.appendChild(code);
    li.appendChild(span);
    helpList.appendChild(li);
  }
  helpCard.classList.remove('hidden');
  helpBtn?.setAttribute('aria-expanded', 'true');
}

function updateButtonUI(listening) {
  micBtn.classList.toggle('is-listening', listening);
  micBtn.setAttribute('aria-pressed', String(listening));
  if (cachedSettings?.pushToTalk) {
    micBtnLabel.textContent = listening ? 'Release to Stop' : 'Hold to Talk';
  } else {
    micBtnLabel.textContent = listening ? 'Stop Listening' : 'Start Listening';
  }
}

async function resolveSemanticIfNeeded(text, reply) {
  let currentReply = reply;

  if (currentReply?.needsSemanticIntent) {
    setStatus('Embedding...', 'listening');
    const semIntent = await classifyIntentSemantic(text, INTENTS);
    if (semIntent.intent !== 'unknown' && semIntent.confidence >= 0.40) {
      const slots = extractSlots(text, semIntent.intent);
      currentReply = await chrome.runtime.sendMessage({
        type: 'EXECUTE_RESOLVED_COMMAND',
        text,
        classification: semIntent,
        slots
      });
    } else {
      const settings = cachedSettings || await refreshSettings();
      if (settings.llmEnabled && (settings.llmProvider === 'ollama' || settings.llmApiKey)) {
        currentReply = await chrome.runtime.sendMessage({ type: 'LLM_FALLBACK', text });
      } else {
        currentReply = {
          ok: false,
          intent: 'unknown',
          confidence: semIntent.confidence,
          source: 'semantic',
          error: `Did not understand: "${text}"`,
          spoken: "I didn't understand that."
        };
      }
    }
    setStatus(shouldKeepListening ? 'Listening' : 'Idle', shouldKeepListening ? 'listening' : 'idle');
  }

  if (currentReply?.needsSemanticMatching) {
    setStatus('Matching...', 'listening');
    const { command, descriptors, sections, pageKey, cacheVersion } = currentReply;
    const targetQuery = command?.slots?.target || text;

    if (command.intent === 'go_to_section') {
      const rankedSections = await rankSectionsSemantic(targetQuery, sections || []);
      const bestSec = rankedSections[0];
      currentReply = await chrome.runtime.sendMessage({
        type: 'EXECUTE_RESOLVED_COMMAND',
        text,
        classification: { intent: command.intent, confidence: command.confidence, source: `${currentReply.source}+semantic` },
        slots: command.slots,
        resolvedSectionId: bestSec && bestSec.score >= 0.25 ? bestSec.section.id : null
      });
    } else {
      const semanticScores = await computeSemanticElementScores(targetQuery, descriptors || [], pageKey, cacheVersion);
      const ranked = rankElementsHybrid(targetQuery, descriptors || [], {
        semanticScores,
        semanticWeight: 0.55,
        topK: 3
      });
      const best = ranked[0];
      currentReply = await chrome.runtime.sendMessage({
        type: 'EXECUTE_RESOLVED_COMMAND',
        text,
        classification: { intent: command.intent, confidence: command.confidence, source: `${currentReply.source}+semantic` },
        slots: command.slots,
        resolvedElementId: best && best.score >= 0.28 ? best.descriptor.id : undefined
      });
    }
    setStatus(shouldKeepListening ? 'Listening' : 'Idle', shouldKeepListening ? 'listening' : 'idle');
  }

  return currentReply;
}

async function handleTranscript(text, isFinal, confidence = 1) {
  renderTranscript(text, isFinal, confidence);

  // Never spam the service worker or page toasts with interim words
  if (!isFinal) return;

  const cleanLower = text.trim().toLowerCase();
  const now = Date.now();
  // Deduplicate rapid repeated final results from continuous ASR
  if (cleanLower === lastDispatchedText && now - lastDispatchedAt < 1200) {
    return;
  }
  if (processingCommand) {
    return;
  }

  lastDispatchedText = cleanLower;
  lastDispatchedAt = now;
  processingCommand = true;

  const settings = cachedSettings || await refreshSettings();
  if (settings.llmEnabled && (settings.llmProvider === 'ollama' || settings.llmApiKey)) {
    setStatus('Thinking...', 'listening');
  }

  try {
    let reply = await chrome.runtime.sendMessage({
      type: 'VOICE_TRANSCRIPT',
      text,
      isFinal: true,
      confidence,
      timestamp: now
    });

    if (settings.embeddingsEnabled && (reply?.needsSemanticIntent || reply?.needsSemanticMatching)) {
      reply = await resolveSemanticIfNeeded(text, reply);
    }

    if (reply?.intent) {
      intentMeta.textContent = `Intent: ${reply.intent} (${Math.round((reply.confidence || 0) * 100)}%, ${reply.source || 'nlu'})`;
    }

    if (reply?.stopReading) {
      stopSpeaking();
    }

    if (reply?.stopListening) {
      stopListening();
    }

    if (reply?.showHelp && reply?.commands) {
      renderHelp(reply.commands, reply.contextHint || '');
    }

    if (reply?.textToRead) {
      speak(reply.textToRead, {
        enabled: true,
        rate: settings.speechRate,
        lang: settings.language
      });
    } else if (reply?.spoken) {
      speak(reply.spoken, {
        enabled: settings.ttsEnabled,
        rate: settings.speechRate,
        lang: settings.language
      });
    }

    if (reply?.ok) {
      showError('');
      appendLog(text, reply.ack || `Executed ${reply.intent}`, true);
    } else {
      appendLog(text, reply?.error || 'Command failed', false);
      if (reply?.restricted) {
        showError(reply.error);
      }
    }
  } catch (err) {
    log.error('Failed to process transcript:', err);
    appendLog(text, err.message, false);
  } finally {
    processingCommand = false;
    if (shouldKeepListening) {
      setStatus('Listening', 'listening');
    } else {
      setStatus('Idle', 'idle');
    }
  }
}

async function initSpeechRecognition() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    showError('Web Speech API (SpeechRecognition) is unavailable in this browser. You can still type commands below.');
    setStatus('Text Only', 'idle');
    micBtn.disabled = true;
    return null;
  }

  const settings = await refreshSettings();
  const rec = new SpeechRec();
  rec.lang = settings.language || 'en-US';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  rec.onstart = () => {
    isListening = true;
    networkRetryCount = 0;
    updateButtonUI(true);
    setStatus('Listening', 'listening');
    showError('');
    chrome.runtime.sendMessage({ type: 'SET_LISTENING_STATE', listening: true }).catch(() => {});
  };

  rec.onresult = async (event) => {
    // Echo gate: ignore microphone pickup while VoiceNav TTS is speaking (plus 550ms tail)
    if (isCurrentlySpeaking(550)) {
      return;
    }

    let interim = '';
    let finalText = '';
    let confidence = 0;

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      if (res.isFinal) {
        finalText += res[0].transcript;
        confidence = res[0].confidence || 0;
      } else {
        interim += res[0].transcript;
      }
    }

    const displayText = (finalText || interim).trim();
    if (!displayText || displayText.length < 2) return;

    const isFinal = Boolean(finalText.trim());

    // Ignore acoustic noise blips or self-echo of last spoken TTS phrase
    if (isFinal) {
      if (confidence > 0 && confidence < 0.25) return;
      const lastTts = getLastSpokenText();
      if (lastTts && displayText.toLowerCase() === lastTts) return;
    }

    await handleTranscript(displayText, isFinal, confidence);
  };

  rec.onerror = (event) => {
    log.warn('SpeechRecognition error:', event.error);
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      shouldKeepListening = false;
      updateButtonUI(false);
      showError('Microphone permission denied. Click the tune/lock icon in Chrome or open chrome://settings/content/microphone to allow VoiceNav.');
      setStatus('Mic Denied', 'error');
    } else if (event.error === 'network') {
      networkRetryCount += 1;
      if (networkRetryCount <= 3 && shouldKeepListening) {
        const delayMs = 800 * networkRetryCount;
        showError(`ASR network error. Retrying (${networkRetryCount}/3)...`);
        setStatus('Retrying', 'error');
        setTimeout(() => {
          if (shouldKeepListening && recognition) {
            try { recognition.start(); } catch {}
          }
        }, delayMs);
      } else {
        shouldKeepListening = false;
        updateButtonUI(false);
        showError('Speech recognition network error persisted. Check internet connection or use the manual command box below.');
        setStatus('Network Error', 'error');
      }
    } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
      showError(`Speech recognition error: ${event.error}`);
    }
  };

  rec.onend = () => {
    isListening = false;
    if (shouldKeepListening) {
      // Keep UI calm ("Listening") during Chrome's silent continuous restart—no flickering!
      if (networkRetryCount === 0) {
        setTimeout(() => {
          if (shouldKeepListening && recognition && !isListening) {
            try {
              recognition.start();
            } catch (err) {
              log.debug('Restart ignored:', err.message);
            }
          }
        }, 160);
      }
    } else {
      updateButtonUI(false);
      setStatus('Idle', 'idle');
      chrome.runtime.sendMessage({ type: 'SET_LISTENING_STATE', listening: false }).catch(() => {});
    }
  };

  return rec;
}

async function startListening() {
  if (!recognition) {
    recognition = await initSpeechRecognition();
  }
  if (!recognition) return;
  const settings = await refreshSettings();
  recognition.lang = settings.language || 'en-US';
  shouldKeepListening = true;
  updateButtonUI(true);
  setStatus('Listening', 'listening');
  try {
    recognition.start();
  } catch (err) {
    log.warn('Start listening warning:', err.message);
  }
}

function stopListening() {
  shouldKeepListening = false;
  updateButtonUI(false);
  setStatus('Idle', 'idle');
  if (recognition && isListening) {
    recognition.stop();
  }
}

micBtn.addEventListener('click', () => {
  if (cachedSettings?.pushToTalk) return;
  if (isListening || shouldKeepListening) {
    stopListening();
  } else {
    startListening();
  }
});

micBtn.addEventListener('mousedown', () => {
  if (cachedSettings?.pushToTalk && !pttActive) {
    pttActive = true;
    startListening();
  }
});
window.addEventListener('mouseup', () => {
  if (cachedSettings?.pushToTalk && pttActive) {
    pttActive = false;
    stopListening();
  }
});
window.addEventListener('keydown', (e) => {
  if (!cachedSettings?.pushToTalk) return;
  if (e.code === 'Space' && document.activeElement !== manualInput && !e.repeat) {
    e.preventDefault();
    pttActive = true;
    startListening();
  }
});
window.addEventListener('keyup', (e) => {
  if (!cachedSettings?.pushToTalk) return;
  if (e.code === 'Space' && pttActive) {
    e.preventDefault();
    pttActive = false;
    stopListening();
  }
});

ttsToggle?.addEventListener('change', async () => {
  cachedSettings = await saveSettings({ ttsEnabled: ttsToggle.checked });
  if (!ttsToggle.checked) stopSpeaking();
});

embeddingsToggle?.addEventListener('change', async () => {
  const enabled = embeddingsToggle.checked;
  cachedSettings = await saveSettings({ embeddingsEnabled: enabled });
  if (enabled) {
    setStatus('Loading AI...', 'listening');
    try {
      await initEmbeddings();
      appendLog('Semantic AI ready', 'Loaded Xenova/all-MiniLM-L6-v2 (quantized)', true);
      setStatus(shouldKeepListening ? 'Listening' : 'Idle', shouldKeepListening ? 'listening' : 'idle');
    } catch (err) {
      showError(`Failed to load embeddings model: ${err.message}`);
      embeddingsToggle.checked = false;
      cachedSettings = await saveSettings({ embeddingsEnabled: false });
      setStatus('Error', 'error');
    }
  }
});

manualForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const cmd = manualInput.value.trim();
  if (!cmd) return;
  manualInput.value = '';
  await handleTranscript(cmd, true, 1.0);
});

clearLogBtn.addEventListener('click', () => {
  commandLog.innerHTML = '';
});

openOptionsBtn?.addEventListener('click', () => {
  if (chrome.runtime?.openOptionsPage) {
    chrome.runtime.openOptionsPage();
  }
});

helpBtn?.addEventListener('click', () => {
  if (helpCard.classList.contains('hidden')) {
    renderHelp(INTENTS.map((i) => ({ example: i.examples[0], description: i.description })));
  } else {
    helpCard.classList.add('hidden');
    helpBtn.setAttribute('aria-expanded', 'false');
  }
});

closeHelpBtn?.addEventListener('click', () => {
  helpCard.classList.add('hidden');
  helpBtn?.setAttribute('aria-expanded', 'false');
});

chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area === 'local' && changes.voicenav_settings) {
    refreshSettings();
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'TOGGLE_LISTENING') {
    if (isListening || shouldKeepListening) {
      stopListening();
    } else {
      startListening();
    }
  }
});

refreshSettings();
restoreHistory();
log.info('Side panel initialized');
