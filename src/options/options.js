import { getSettings, saveSettings } from '../utils/storage.js';
import { planWithLLM } from '../nlu/llm-fallback.js';

const PROVIDER_DEFAULTS = {
  gemini: 'gemini-2.5-pro',
  openai: 'gpt-4o',
  anthropic: 'claude-sonnet-4-20250514',
  ollama: 'qwen2.5:3b'
};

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
const llmModeEl = document.getElementById('llm-mode');
const llmProviderEl = document.getElementById('llm-provider');
const llmModelEl = document.getElementById('llm-model');
const llmEndpointEl = document.getElementById('llm-endpoint');
const endpointRow = document.getElementById('endpoint-row');
const llmApiKeyEl = document.getElementById('llm-api-key');
const testLlmBtn = document.getElementById('test-llm-btn');
const saveStatusEl = document.getElementById('save-status');

function updateProviderVisibility(setDefaultModel = false) {
  const p = llmProviderEl.value;
  endpointRow.classList.toggle('hidden', p !== 'ollama');
  if (setDefaultModel || !llmModelEl.value.trim()) {
    llmModelEl.value = PROVIDER_DEFAULTS[p] || 'gemini-2.5-pro';
  }
}

function showStatus(text, isError = false) {
  saveStatusEl.textContent = text;
  saveStatusEl.classList.toggle('err', isError);
}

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
  llmModeEl.value = s.llmMode || 'smart';
  llmProviderEl.value = s.llmProvider || 'gemini';
  llmModelEl.value = s.llmModel || PROVIDER_DEFAULTS[llmProviderEl.value];
  llmEndpointEl.value = s.llmEndpoint || 'http://localhost:11434/v1/chat/completions';
  llmApiKeyEl.value = s.llmApiKey || '';
  updateProviderVisibility(false);
}

llmProviderEl.addEventListener('change', () => updateProviderVisibility(true));

speechRateEl.addEventListener('input', () => {
  speechRateVal.textContent = Number(speechRateEl.value).toFixed(1);
});

scrollRatioEl.addEventListener('input', () => {
  scrollRatioVal.textContent = scrollRatioEl.value;
});

function collectFormValues() {
  return {
    language: languageEl.value,
    speechRate: Number.parseFloat(speechRateEl.value) || 1.0,
    scrollRatio: (Number.parseInt(scrollRatioEl.value, 10) || 80) / 100,
    ttsEnabled: ttsEnabledEl.checked,
    pushToTalk: pushToTalkEl.checked,
    overlayColor: overlayColorEl.value,
    highContrast: highContrastEl.checked,
    embeddingsEnabled: embeddingsEnabledEl.checked,
    llmEnabled: llmEnabledEl.checked,
    llmMode: llmModeEl.value,
    llmProvider: llmProviderEl.value,
    llmModel: llmModelEl.value.trim() || PROVIDER_DEFAULTS[llmProviderEl.value],
    llmEndpoint: llmEndpointEl.value.trim() || 'http://localhost:11434/v1/chat/completions',
    llmApiKey: llmApiKeyEl.value.trim()
  };
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  await saveSettings(collectFormValues());
  showStatus('Settings saved!');
  setTimeout(() => showStatus(''), 2500);
});

testLlmBtn?.addEventListener('click', async () => {
  const vals = collectFormValues();
  showStatus('Testing LLM connection...');
  try {
    const res = await planWithLLM(
      'scroll down',
      [{ id: 1, tag: 'button', role: 'button', text: 'Continue', inViewport: true }],
      {
        provider: vals.llmProvider,
        model: vals.llmModel,
        endpoint: vals.llmEndpoint,
        apiKey: vals.llmApiKey,
        timeoutMs: 12000
      }
    );
    if (res.ok) {
      showStatus(`Connected to ${res.provider} (${res.model})!`);
    } else {
      showStatus(`Failed: ${res.error}`, true);
    }
  } catch (err) {
    showStatus(`Error: ${err.message}`, true);
  }
});

loadOptions();
