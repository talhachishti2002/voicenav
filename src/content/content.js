/**
 * VoiceNav Content Script Entry Point (MV3 classic script wrapper).
 * Lazily imports ES modules (actions.js, dom-scanner.js, highlighter.js)
 * via chrome.runtime.getURL and watches SPA DOM mutations with debouncing.
 */
(() => {
  if (window.__voiceNavInjected) return;
  window.__voiceNavInjected = true;

  let toastTimer = null;
  let modulesPromise = null;
  let observerStarted = false;

  async function loadModules() {
    if (!modulesPromise) {
      modulesPromise = Promise.all([
        import(chrome.runtime.getURL('src/content/actions.js')),
        import(chrome.runtime.getURL('src/content/dom-scanner.js')),
        import(chrome.runtime.getURL('src/content/highlighter.js'))
      ]).then(([actions, scanner, highlighter]) => ({ actions, scanner, highlighter }));
    }
    const mods = await modulesPromise;
    if (!observerStarted) {
      observerStarted = true;
      mods.scanner.observeDOMChanges(document, () => {
        mods.scanner.scanDOM(document);
      }, 450);
    }
    return mods;
  }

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
      info: 'rgba(59, 130, 246, 0.75)',
      success: 'rgba(34, 197, 94, 0.85)',
      error: 'rgba(239, 68, 68, 0.9)',
      warning: 'rgba(245, 158, 11, 0.9)'
    };
    const icons = {
      info: '🎙',
      success: '✓',
      error: '✕',
      warning: '⚠'
    };
    el.style.borderColor = borderColors[variant] || borderColors.info;
    el.textContent = `${icons[variant] || ''} ${text}`.trim();
    el.style.opacity = '1';
    el.style.transform = 'translateY(0)';

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
    }, 3200);
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'PING') {
      sendResponse({ ok: true, ack: 'VoiceNav content script active' });
      return false;
    }

    if (message?.type === 'SHOW_HEARD_TOAST') {
      const label = message.isFinal ? `Heard: ${message.text}` : `Listening: ${message.text}`;
      showToast(label, 'info');
      sendResponse({ ok: true, ack: `Displayed "${message.text}"` });
      return false;
    }

    if (message?.type === 'SCAN_DOM') {
      (async () => {
        try {
          const { scanner } = await loadModules();
          const descriptors = scanner.scanDOM(document);
          const sections = scanner.scanSections(document);
          const mainRoot = document.querySelector('main, article, [role="main"]') || document.body;
          const pageSnippet = (mainRoot?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 600);
          sendResponse({
            ok: true,
            descriptors,
            sections,
            pageTitle: document.title || '',
            pageUrl: window.location.href,
            pageSnippet,
            cacheVersion: scanner.getCacheVersion()
          });
        } catch (err) {
          sendResponse({ ok: false, error: err.message });
        }
      })();
      return true;
    }

    if (message?.type === 'EXECUTE_ACTION') {
      (async () => {
        try {
          const { actions } = await loadModules();
          const result = actions.executePageAction(message.command, message.options || {});
          const toastMsg = result.ok
            ? (result.ack || `Executed ${message.command.intent}`)
            : (result.error || result.spoken || 'Action failed');
          showToast(toastMsg, (result.needsConfirmation || result.disambiguation) ? 'warning' : (result.ok ? 'success' : 'error'));
          sendResponse(result);
        } catch (err) {
          showToast(`Error: ${err.message}`, 'error');
          sendResponse({ ok: false, error: err.message, spoken: 'Action failed' });
        }
      })();
      return true;
    }

    return false;
  });
})();
