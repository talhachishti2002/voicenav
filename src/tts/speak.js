/**
 * Text-to-Speech (TTS) wrapper around the Web Speech Synthesis API.
 * Safe to import in Node.js tests (becomes a no-op when speechSynthesis is absent).
 */

export function speak(text, { enabled = true, rate = 1.0, lang = 'en-US' } = {}) {
  if (!enabled || !text) return false;
  if (typeof globalThis.speechSynthesis === 'undefined' || typeof globalThis.SpeechSynthesisUtterance === 'undefined') {
    return false;
  }

  try {
    globalThis.speechSynthesis.cancel();
    const utterance = new globalThis.SpeechSynthesisUtterance(String(text));
    utterance.rate = Math.min(2.0, Math.max(0.5, Number(rate) || 1.0));
    utterance.lang = lang || 'en-US';
    globalThis.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking() {
  if (typeof globalThis.speechSynthesis === 'undefined') return false;
  try {
    globalThis.speechSynthesis.cancel();
    return true;
  } catch {
    return false;
  }
}
