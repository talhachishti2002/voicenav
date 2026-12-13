/**
 * Text-to-Speech (TTS) wrapper around the Web Speech Synthesis API.
 * Tracks active speaking state so speech recognition can mute echo/self-hearing.
 */

let speakingActive = false;
let lastSpokenAt = 0;
let lastSpokenText = '';

export function isCurrentlySpeaking(cooldownMs = 500) {
  if (speakingActive) return true;
  if (lastSpokenAt > 0 && Date.now() - lastSpokenAt < cooldownMs) return true;
  return false;
}

export function getLastSpokenText() {
  return lastSpokenText;
}

export function speak(text, { enabled = true, rate = 1.0, lang = 'en-US', onStart = null, onEnd = null } = {}) {
  if (!enabled || !text) return false;
  if (typeof globalThis.speechSynthesis === 'undefined' || typeof globalThis.SpeechSynthesisUtterance === 'undefined') {
    return false;
  }

  try {
    globalThis.speechSynthesis.cancel();
    const cleanText = String(text).trim();
    const utterance = new globalThis.SpeechSynthesisUtterance(cleanText);
    utterance.rate = Math.min(2.0, Math.max(0.5, Number(rate) || 1.0));
    utterance.lang = lang || 'en-US';

    lastSpokenText = cleanText.toLowerCase();
    speakingActive = true;

    utterance.onstart = () => {
      speakingActive = true;
      if (typeof onStart === 'function') onStart();
    };
    const finish = () => {
      speakingActive = false;
      lastSpokenAt = Date.now();
      if (typeof onEnd === 'function') onEnd();
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    globalThis.speechSynthesis.speak(utterance);
    return true;
  } catch {
    speakingActive = false;
    return false;
  }
}

export function stopSpeaking() {
  speakingActive = false;
  lastSpokenAt = Date.now();
  if (typeof globalThis.speechSynthesis === 'undefined') return false;
  try {
    globalThis.speechSynthesis.cancel();
    return true;
  } catch {
    return false;
  }
}
