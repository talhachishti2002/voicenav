import { createLogger } from '../utils/logger.js';
import { getSettings } from '../utils/storage.js';

const log = createLogger('SidePanel');

const micBtn = document.getElementById('mic-toggle-btn');
const micBtnLabel = document.getElementById('mic-btn-label');
const statusBadge = document.getElementById('status-badge');
const transcriptBox = document.getElementById('transcript-box');
const confidencePill = document.getElementById('confidence-pill');
const commandLog = document.getElementById('command-log');
const clearLogBtn = document.getElementById('clear-log-btn');
const errorBanner = document.getElementById('error-banner');

let recognition = null;
let isListening = false;
let shouldKeepListening = false;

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

function updateButtonUI(listening) {
  micBtn.classList.toggle('is-listening', listening);
  micBtn.setAttribute('aria-pressed', String(listening));
  micBtnLabel.textContent = listening ? 'Stop Listening' : 'Start Listening';
}

async function initSpeechRecognition() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    showError('Web Speech API (SpeechRecognition) is unavailable in this browser.');
    setStatus('Unsupported', 'error');
    micBtn.disabled = true;
    return null;
  }

  const settings = await getSettings();
  const rec = new SpeechRec();
  rec.lang = settings.language || 'en-US';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  rec.onstart = () => {
    isListening = true;
    updateButtonUI(true);
    setStatus('Listening', 'listening');
    showError('');
    chrome.runtime.sendMessage({ type: 'SET_LISTENING_STATE', listening: true }).catch(() => {});
  };

  rec.onresult = async (event) => {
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
    if (!displayText) return;

    const isFinal = Boolean(finalText.trim());
    renderTranscript(displayText, isFinal, confidence);

    try {
      const reply = await chrome.runtime.sendMessage({
        type: 'VOICE_TRANSCRIPT',
        text: displayText,
        isFinal,
        confidence,
        timestamp: Date.now()
      });

      if (isFinal) {
        if (reply?.ok) {
          appendLog(displayText, reply.response?.ack || 'Delivered to active tab', true);
        } else {
          appendLog(displayText, reply?.error || 'Could not reach active tab', false);
          if (reply?.restricted) {
            showError(reply.error);
          }
        }
      }
    } catch (err) {
      log.error('Failed to send transcript:', err);
      if (isFinal) {
        appendLog(displayText, err.message, false);
      }
    }
  };

  rec.onerror = (event) => {
    log.warn('SpeechRecognition error:', event.error);
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      shouldKeepListening = false;
      showError('Microphone permission denied. Allow microphone access for VoiceNav in Chrome site settings and try again.');
      setStatus('Mic Denied', 'error');
    } else if (event.error === 'network') {
      showError('Speech recognition network error. Retrying when active...');
      setStatus('Network Error', 'error');
    } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
      showError(`Speech recognition error: ${event.error}`);
    }
  };

  rec.onend = () => {
    isListening = false;
    updateButtonUI(false);
    if (shouldKeepListening) {
      // Auto-restart continuous listening seamlessly unless stopped by the user.
      setTimeout(() => {
        if (shouldKeepListening && recognition) {
          try {
            recognition.start();
          } catch (err) {
            log.debug('Restart ignored:', err.message);
          }
        }
      }, 200);
    } else {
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
  const settings = await getSettings();
  recognition.lang = settings.language || 'en-US';
  shouldKeepListening = true;
  try {
    recognition.start();
  } catch (err) {
    log.warn('Start listening warning:', err.message);
  }
}

function stopListening() {
  shouldKeepListening = false;
  if (recognition && isListening) {
    recognition.stop();
  } else {
    updateButtonUI(false);
    setStatus('Idle', 'idle');
  }
}

micBtn.addEventListener('click', () => {
  if (isListening || shouldKeepListening) {
    stopListening();
  } else {
    startListening();
  }
});

clearLogBtn.addEventListener('click', () => {
  commandLog.innerHTML = '';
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

log.info('Side panel initialized');
