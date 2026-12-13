/**
 * Page-level action execution module.
 * Designed as an ES module so it can be unit-tested in Node and dynamically
 * imported by the MV3 content script.
 */

const DESTRUCTIVE_PATTERN = /\b(delete\s+account|close\s+account|remove\s+account|delete\s+forever|permanently\s+delete|confirm\s+purchase|place\s+order|complete\s+order|pay\s+now|checkout|buy\s+now|send\s+money|transfer\s+funds)\b/i;

/**
 * Check whether an element label or text represents a destructive/irreversible action
 * that requires explicit spoken confirmation before clicking or submitting.
 */
export function isDestructiveAction(labelOrText) {
  if (!labelOrText || typeof labelOrText !== 'string') return false;
  return DESTRUCTIVE_PATTERN.test(labelOrText.trim());
}

/**
 * Set value on an input/textarea cleanly so modern reactive frameworks (React/Vue) detect it.
 */
export function setInputValue(el, value) {
  if (!el) return false;
  el.focus();
  const proto = el.tagName === 'TEXTAREA'
    ? globalThis.HTMLTextAreaElement?.prototype
    : globalThis.HTMLInputElement?.prototype;
  const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
  if (descriptor?.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function isVisibleSimple(el) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return false;
  const style = globalThis.getComputedStyle ? getComputedStyle(el) : null;
  if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getElementLabel(el) {
  return [
    el.innerText,
    el.textContent,
    el.getAttribute?.('aria-label'),
    el.getAttribute?.('placeholder'),
    el.getAttribute?.('title'),
    el.getAttribute?.('alt'),
    el.value
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findBasicTargetElement(targetText) {
  if (!targetText || typeof document === 'undefined') return null;
  const query = targetText.toLowerCase().trim();
  const candidates = Array.from(
    document.querySelectorAll('a, button, input, textarea, select, [role="button"], [role="link"]')
  ).filter(isVisibleSimple);

  let best = null;
  let bestScore = 0;

  for (const el of candidates) {
    const label = getElementLabel(el).toLowerCase();
    if (!label) continue;
    if (label === query) return { element: el, label: getElementLabel(el), score: 1 };
    if (label.includes(query) && 0.85 > bestScore) {
      best = el;
      bestScore = 0.85;
    } else if (query.includes(label) && label.length >= 3 && 0.7 > bestScore) {
      best = el;
      bestScore = 0.7;
    }
  }
  return best ? { element: best, label: getElementLabel(best), score: bestScore } : null;
}

function findSearchInput() {
  if (typeof document === 'undefined') return null;
  const selectors = [
    'input[type="search"]',
    '[role="searchbox"]',
    'input[name="q"]',
    'input[name="search"]',
    'input[name="search_query"]',
    'input[aria-label*="search" i]',
    'input[placeholder*="search" i]',
    'textarea[name="q"]',
    'textarea[aria-label*="search" i]'
  ];
  for (const sel of selectors) {
    const matches = Array.from(document.querySelectorAll(sel)).filter(isVisibleSimple);
    if (matches.length > 0) return matches[0];
  }
  return null;
}

function extractReadablePageText(maxChars = 2500) {
  if (typeof document === 'undefined') return '';
  const root = document.querySelector('main, article, [role="main"]') || document.body;
  const text = (root?.innerText || '').replace(/\s+/g, ' ').trim();
  return text.slice(0, maxChars);
}

/**
 * Execute a parsed intent on the current page.
 */
export function executePageAction(command, options = {}) {
  const { intent, slots = {}, confirmed = false } = command;
  const scrollRatio = options.scrollRatio ?? 0.8;

  switch (intent) {
    case 'scroll_down': {
      const amount = Math.round((window.innerHeight || 800) * scrollRatio);
      window.scrollBy({ top: amount, behavior: 'smooth' });
      return { ok: true, spoken: 'Scrolling down', ack: 'Scrolled down' };
    }

    case 'scroll_up': {
      const amount = Math.round((window.innerHeight || 800) * scrollRatio);
      window.scrollBy({ top: -amount, behavior: 'smooth' });
      return { ok: true, spoken: 'Scrolling up', ack: 'Scrolled up' };
    }

    case 'scroll_top': {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return { ok: true, spoken: 'Scrolled to top', ack: 'Scrolled to top' };
    }

    case 'scroll_bottom': {
      const maxY = Math.max(
        document.body?.scrollHeight || 0,
        document.documentElement?.scrollHeight || 0
      );
      window.scrollTo({ top: maxY, behavior: 'smooth' });
      return { ok: true, spoken: 'Scrolled to bottom', ack: 'Scrolled to bottom' };
    }

    case 'go_back': {
      window.history.back();
      return { ok: true, spoken: 'Going back', ack: 'Navigated back' };
    }

    case 'go_forward': {
      window.history.forward();
      return { ok: true, spoken: 'Going forward', ack: 'Navigated forward' };
    }

    case 'reload': {
      window.location.reload();
      return { ok: true, spoken: 'Reloading page', ack: 'Reloaded page' };
    }

    case 'click': {
      const match = findBasicTargetElement(slots.target);
      if (!match) {
        return {
          ok: false,
          spoken: `I could not find ${slots.target || 'that element'}`,
          error: `No element matched "${slots.target || ''}"`
        };
      }
      if (!confirmed && isDestructiveAction(match.label)) {
        return {
          ok: false,
          needsConfirmation: true,
          pendingCommand: command,
          spoken: `Warning: "${match.label.slice(0, 40)}" looks destructive. Say confirm to proceed or cancel.`,
          error: `Confirmation required for "${match.label.slice(0, 40)}"`
        };
      }
      match.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      match.element.click();
      return {
        ok: true,
        spoken: `Clicked ${slots.target || match.label.slice(0, 30)}`,
        ack: `Clicked "${match.label.slice(0, 50)}"`
      };
    }

    case 'type_text': {
      const text = slots.text || '';
      if (!text) {
        return { ok: false, spoken: 'What should I type?', error: 'No text to type' };
      }
      let targetEl = null;
      if (slots.target) {
        targetEl = findBasicTargetElement(slots.target)?.element || null;
      }
      if (!targetEl) {
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
          targetEl = active;
        } else {
          targetEl = findSearchInput() || document.querySelector('input:not([type="hidden"]), textarea');
        }
      }
      if (!targetEl) {
        return { ok: false, spoken: 'I could not find a text field', error: 'No input element found' };
      }
      if (targetEl.isContentEditable) {
        targetEl.focus();
        targetEl.textContent = text;
        targetEl.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        setInputValue(targetEl, text);
      }
      return { ok: true, spoken: `Typed ${text}`, ack: `Typed "${text}"` };
    }

    case 'search': {
      const query = slots.text || '';
      if (!query) {
        return { ok: false, spoken: 'What would you like to search for?', error: 'Empty search query' };
      }
      const searchInput = findSearchInput();
      if (!searchInput) {
        return {
          ok: false,
          fallbackSearchUrl: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
          spoken: `Searching Google for ${query}`,
          ack: `Searching Google for "${query}"`
        };
      }
      setInputValue(searchInput, query);
      if (searchInput.form) {
        if (typeof searchInput.form.requestSubmit === 'function') {
          searchInput.form.requestSubmit();
        } else {
          searchInput.form.submit();
        }
      } else {
        searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
        searchInput.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
      }
      return { ok: true, spoken: `Searching for ${query}`, ack: `Searched for "${query}"` };
    }

    case 'submit': {
      const active = document.activeElement;
      const form = active?.form || document.querySelector('form');
      if (!form) {
        return { ok: false, spoken: 'No form found to submit', error: 'No form found' };
      }
      const submitBtn = form.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
      const btnLabel = submitBtn ? getElementLabel(submitBtn) : 'submit';
      if (!confirmed && isDestructiveAction(btnLabel)) {
        return {
          ok: false,
          needsConfirmation: true,
          pendingCommand: command,
          spoken: `Warning: submitting "${btnLabel.slice(0, 40)}" looks destructive. Say confirm or cancel.`,
          error: `Confirmation required for "${btnLabel.slice(0, 40)}"`
        };
      }
      if (typeof form.requestSubmit === 'function') {
        form.requestSubmit(submitBtn || undefined);
      } else {
        form.submit();
      }
      return { ok: true, spoken: 'Submitted form', ack: 'Form submitted' };
    }

    case 'read_page': {
      const text = extractReadablePageText();
      if (!text) {
        return { ok: false, spoken: 'There is no readable text on this page', error: 'Empty page text' };
      }
      return { ok: true, textToRead: text, spoken: '', ack: `Reading ${text.length} characters` };
    }

    default:
      return { ok: false, spoken: `Unsupported page action: ${intent}`, error: `Unsupported action: ${intent}` };
  }
}
