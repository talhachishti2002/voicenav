import { getSettings, saveSettings } from '../utils/storage.js';

const form = document.getElementById('options-form');
const languageEl = document.getElementById('language');
const speechRateEl = document.getElementById('speech-rate');
const speechRateVal = document.getElementById('speech-rate-val');
const scrollRatioEl = document.getElementById('scroll-ratio');
const scrollRatioVal = document.getElementById('scroll-ratio-val');
const ttsEnabledEl = document.getElementById('tts-enabled');
const pushToTalkEl = document.getElementById('push-to-talk');
const overlayColorEl = document.getElementById('overlay-color');
const highContrastEl = document.getElementById('high-contrast');
const embeddingsEnabledEl = document.getElementById('embeddings-enabled');
const llmEnabledEl = document.getElementById('llm-enabled');
const llmProviderEl = document.getElementById('llm-provider');
const llmApiKeyEl = document.getElementById('llm-api-key');
const saveStatusEl = document.getElementById('save-status');

async function loadOptions() {
  const s = await getSettings();
  languageEl.value = s.language || 'en-US';
  speechRateEl.value = String(s.speechRate ?? 1.0);
  speechRateVal.textContent = Number(speechRateEl.value).toFixed(1);
  scrollRatioEl.value = String(Math.round((s.scrollRatio ?? 0.8) * 100));
  scrollRatioVal.textContent = scrollRatioEl.value;
  ttsEnabledEl.checked = Boolean(s.ttsEnabled);
  pushToTalkEl.checked = Boolean(s.pushToTalk);
  overlayColorEl.value = s.overlayColor || '#2563eb';
  highContrastEl.checked = Boolean(s.highContrast);
  embeddingsEnabledEl.checked = Boolean(s.embeddingsEnabled);
  llmEnabledEl.checked = Boolean(s.llmEnabled);
  llmProviderEl.value = s.llmProvider || 'gemini';
  llmApiKeyEl.value = s.llmApiKey || '';
}

speechRateEl.addEventListener('input', () => {
  speechRateVal.textContent = Number(speechRateEl.value).toFixed(1);
});

scrollRatioEl.addEventListener('input', () => {
  scrollRatioVal.textContent = scrollRatioEl.value;
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  await saveSettings({
    language: languageEl.value,
    speechRate: Number.parseFloat(speechRateEl.value) || 1.0,
    scrollRatio: (Number.parseInt(scrollRatioEl.value, 10) || 80) / 100,
    ttsEnabled: ttsEnabledEl.checked,
    pushToTalk: pushToTalkEl.checked,
    overlayColor: overlayColorEl.value,
    highContrast: highContrastEl.checked,
    embeddingsEnabled: embeddingsEnabledEl.checked,
    llmEnabled: llmEnabledEl.checked,
    llmProvider: llmProviderEl.value,
    llmApiKey: llmApiKeyEl.value.trim()
  });

  saveStatusEl.textContent = 'Settings saved!';
  setTimeout(() => {
    saveStatusEl.textContent = '';
  }, 2500);
});

loadOptions();
