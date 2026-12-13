/**
 * VoiceNav Content Script Entry Point (MV3 classic script wrapper).
 * Prevents duplicate initialization on dynamic injection and displays
 * non-intrusive status toasts on the active web page.
 */
(() => {
  if (window.__voiceNavInjected) return;
  window.__voiceNavInjected = true;

  let toastTimer = null;

  function ensureToastElement() {
    let el = document.getElementById('voicenav-toast');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'voicenav-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    Object.assign(el.style, {
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      zIndex: '2147483647',
      maxWidth: '340px',
      padding: '10px 14px',
      borderRadius: '10px',
      background: 'rgba(15, 23, 42, 0.94)',
      color: '#f8fafc',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: '13px',
      fontWeight: '500',
      lineHeight: '1.4',
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
      border: '1px solid rgba(59, 130, 246, 0.55)',
      pointerEvents: 'none',
      opacity: '0',
      transition: 'opacity 0.18s ease, transform 0.18s ease',
      transform: 'translateY(6px)'
    });
    (document.body || document.documentElement).appendChild(el);
    return el;
  }

  function showToast(text, variant = 'info') {
    const el = ensureToastElement();
    const borderColors = {
      info: 'rgba(59, 130, 246, 0.65)',
      success: 'rgba(34, 197, 94, 0.7)',
      error: 'rgba(239, 68, 68, 0.75)',
      warning: 'rgba(245, 158, 11, 0.75)'
    };
    el.style.borderColor = borderColors[variant] || borderColors.info;
    el.textContent = text;
    el.style.opacity = '1';
    el.style.transform = 'translateY(0)';

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
    }, 3000);
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'PING') {
      sendResponse({ ok: true, ack: 'VoiceNav content script active' });
      return false;
    }

    if (message?.type === 'SHOW_HEARD_TOAST') {
      const label = message.isFinal ? `Heard: ${message.text}` : `Listening: ${message.text}`;
      showToast(label, message.isFinal ? 'success' : 'info');
      sendResponse({ ok: true, ack: `Displayed "${message.text}"` });
      return false;
    }

    return false;
  });
})();
