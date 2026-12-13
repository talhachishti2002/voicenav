/**
 * Storage helpers for MV3 non-persistent state.
 * Uses chrome.storage.local for user preferences/history and
 * chrome.storage.session for transient runtime state across worker restarts.
 */

export const DEFAULT_SETTINGS = {
  language: 'en-US',
  ttsEnabled: false,
  speechRate: 1.0,
  scrollRatio: 0.8,
  embeddingsEnabled: false,
  llmEnabled: false,
  llmMode: 'smart',
  llmProvider: 'gemini',
  llmModel: 'gemini-2.5-pro',
  llmEndpoint: 'http://localhost:11434/v1/chat/completions',
  llmApiKey: '',
  overlayColor: '#2563eb',
  highContrast: false,
  pushToTalk: false
};

export const DEFAULT_SESSION_STATE = {
  listening: false,
  lastTranscript: '',
  lastStatus: 'Idle',
  lastNavigationAction: null
};

export async function getSettings() {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return { ...DEFAULT_SETTINGS };
  }
  const res = await chrome.storage.local.get('voicenav_settings');
  return { ...DEFAULT_SETTINGS, ...(res.voicenav_settings || {}) };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const updated = { ...current, ...partial };
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ voicenav_settings: updated });
  }
  return updated;
}

export async function getSessionState() {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) {
    return { ...DEFAULT_SESSION_STATE };
  }
  const res = await chrome.storage.session.get('voicenav_session');
  return { ...DEFAULT_SESSION_STATE, ...(res.voicenav_session || {}) };
}

export async function setSessionState(partial) {
  const current = await getSessionState();
  const updated = { ...current, ...partial };
  if (typeof chrome !== 'undefined' && chrome.storage?.session) {
    await chrome.storage.session.set({ voicenav_session: updated });
  }
  return updated;
}

export async function appendHistory(entry, limit = 50) {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return [entry];
  }
  const res = await chrome.storage.local.get('voicenav_history');
  const history = Array.isArray(res.voicenav_history) ? res.voicenav_history : [];
  const next = [entry, ...history].slice(0, limit);
  await chrome.storage.local.set({ voicenav_history: next });
  return next;
}

export async function getHistory() {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return [];
  }
  const res = await chrome.storage.local.get('voicenav_history');
  return Array.isArray(res.voicenav_history) ? res.voicenav_history : [];
}
