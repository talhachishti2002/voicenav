import { scanDOM, scanSections, getElementById, getCachedDescriptors } from './dom-scanner.js';
import { showNumbers, hideNumbers, getOverlayElementId, isOverlayVisible } from './highlighter.js';
import { rankElementsHybrid } from '../matching/tfidf.js';

const DESTRUCTIVE_PATTERN = /\b(delete\s+account|close\s+account|remove\s+account|delete\s+forever|permanently\s+delete|confirm\s+purchase|place\s+order|complete\s+order|pay\s+now|checkout|buy\s+now|send\s+money|transfer\s+funds)\b/i;

// Track scroll history on the current page for "undo"
const scrollHistory = [];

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

function getElementLabel(el, desc = null) {
  if (desc) {
    return desc.text || desc.ariaLabel || desc.labelText || desc.placeholder || desc.title || desc.alt || desc.name || '';
  }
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

/**
 * Baseline Phase 3 substring ranker over scanned DOM descriptors.
 * Replaced/augmented by Phase 4 hybrid fuzzy+TF-IDF and Phase 6 embeddings when passed via options.rankElements.
 */
export function rankDescriptorsBasic(query, descriptors) {
  const q = (query || '').toLowerCase().trim();
  if (!q) return [];

  const scored = [];
  for (const desc of descriptors) {
    const label = (desc.text || desc.ariaLabel || desc.labelText || desc.placeholder || desc.searchableText || '').toLowerCase();
    const hay = desc.searchableText || label;
    if (!hay) continue;

    let score = 0;
    if (label === q) score = 1.0;
    else if (label.startsWith(q)) score = 0.9;
    else if (hay.includes(q)) score = 0.8;
    else if (q.includes(label) && label.length >= 3) score = 0.7;

    if (score > 0) {
      scored.push({ descriptor: desc, score: desc.inViewport ? score : score * 0.92 });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

function resolveTarget(query, descriptors, options = {}) {
  const ranker = options.rankElements || rankElementsHybrid;
  const ranked = ranker(query, descriptors, options);
  if (!ranked.length) return { status: 'none', matches: [] };

  const top = ranked[0];
  const threshold = options.matchThreshold ?? 0.30;
  const margin = options.disambiguationMargin ?? 0.04;

  if (top.score < threshold) {
    return { status: 'none', matches: [] };
  }

  // Only disambiguate when two or more candidates genuinely tie closely
  const closeMatches = ranked.filter((m) => top.score - m.score <= margin && m.score >= threshold).slice(0, 5);
  const isUniqueExact = top.breakdown?.exact === 1.0 && (ranked[1]?.breakdown?.exact ?? 0) < 1.0;
  const topInViewUnique = top.descriptor?.inViewport && closeMatches.filter((m) => m.descriptor?.inViewport).length === 1;
  if (closeMatches.length > 1 && !isUniqueExact && !topInViewUnique) {
    return { status: 'ambiguous', matches: closeMatches };
  }

  return { status: 'clear', match: top, matches: ranked.slice(0, 3) };
}

function findSearchInput(descriptors) {
  const candidates = descriptors.filter((d) =>
    (d.tag === 'input' || d.tag === 'textarea' || d.role === 'searchbox') &&
    (d.type === 'search' ||
      d.role === 'searchbox' ||
      /\bsearch\b|\bquery\b|^q$/i.test(`${d.name} ${d.placeholder} ${d.ariaLabel} ${d.labelText}`))
  );
  if (candidates.length > 0) {
    return getElementById(candidates[0].id);
  }
  return null;
}

function findProminentContentLinks() {
  if (typeof document === 'undefined') return [];
  const selectors = [
    'ytd-video-renderer a#video-title',
    'ytd-rich-item-renderer a#video-title',
    'a#video-title',
    'a[href*="/watch?v="]',
    'main h3 a',
    'main h2 a',
    '#search a h3',
    'article a[href]',
    'main a[href]'
  ];

  const seenHrefs = new Set();
  const results = [];
  for (const sel of selectors) {
    const nodes = Array.from(document.querySelectorAll(sel));
    for (const node of nodes) {
      const link = node.tagName === 'A' ? node : node.closest?.('a');
      if (!link) continue;
      const rect = link.getBoundingClientRect?.();
      if (!rect || rect.width < 12 || rect.height < 12) continue;
      const href = link.getAttribute('href') || '';
      const text = (link.innerText || link.textContent || link.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length < 3) continue;
      if (href && seenHrefs.has(href)) continue;
      if (href) seenHrefs.add(href);
      results.push({ element: link, label: text });
    }
    if (results.length >= 10) break;
  }
  return results;
}

function handleOrdinalOrMediaSelection(targetText, ordinalNum = null) {
  const num = ordinalNum || 1;
  const mediaLinks = findProminentContentLinks();

  // If on a video watch page with an explicit "play this" / "play it" and no result list, click play button
  if (/^(?:it|this|this\s+song|this\s+video|play)$/i.test((targetText || '').trim())) {
    const playBtn = document.querySelector('.ytp-play-button, button[aria-label*="play" i]');
    const videoEl = document.querySelector('video');
    if (videoEl && videoEl.paused && playBtn) {
      playBtn.click();
      return { ok: true, spoken: 'Playing video', ack: 'Clicked Play button' };
    }
    if (videoEl && videoEl.paused) {
      videoEl.play().catch(() => {});
      return { ok: true, spoken: 'Playing video', ack: 'Started video playback' };
    }
  }

  if (mediaLinks.length >= num) {
    const chosen = mediaLinks[num - 1];
    hideNumbers();
    chosen.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    chosen.element.click();
    return {
      ok: true,
      spoken: `Opening ${chosen.label.slice(0, 35)}`,
      ack: `Opened #${num}: "${chosen.label.slice(0, 50)}"`
    };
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
  const overlayColor = options.overlayColor || '#2563eb';

  switch (intent) {
    case 'scroll_down': {
      scrollHistory.push({ type: 'scroll', y: window.scrollY || 0 });
      const amount = Math.round((window.innerHeight || 800) * scrollRatio);
      window.scrollBy({ top: amount, behavior: 'smooth' });
      return { ok: true, spoken: 'Scrolling down', ack: 'Scrolled down' };
    }

    case 'scroll_up': {
      scrollHistory.push({ type: 'scroll', y: window.scrollY || 0 });
      const amount = Math.round((window.innerHeight || 800) * scrollRatio);
      window.scrollBy({ top: -amount, behavior: 'smooth' });
      return { ok: true, spoken: 'Scrolling up', ack: 'Scrolled up' };
    }

    case 'scroll_top': {
      scrollHistory.push({ type: 'scroll', y: window.scrollY || 0 });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return { ok: true, spoken: 'Scrolled to top', ack: 'Scrolled to top' };
    }

    case 'scroll_bottom': {
      scrollHistory.push({ type: 'scroll', y: window.scrollY || 0 });
      const maxY = Math.max(
        document.body?.scrollHeight || 0,
        document.documentElement?.scrollHeight || 0
      );
      window.scrollTo({ top: maxY, behavior: 'smooth' });
      return { ok: true, spoken: 'Scrolled to bottom', ack: 'Scrolled to bottom' };
    }

    case 'undo': {
      if (scrollHistory.length > 0) {
        const last = scrollHistory.pop();
        window.scrollTo({ top: last.y, behavior: 'smooth' });
        return { ok: true, spoken: 'Undid last scroll', ack: `Restored scroll to ${Math.round(last.y)}px` };
      }
      if (window.history.length > 1) {
        window.history.back();
        return { ok: true, spoken: 'Undid navigation', ack: 'Navigated back' };
      }
      return { ok: false, spoken: 'Nothing to undo', error: 'No scroll or navigation history to undo' };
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

    case 'show_numbers': {
      const descriptors = scanDOM(document);
      const count = showNumbers(descriptors, { color: overlayColor, onlyInViewport: true });
      return {
        ok: count > 0,
        spoken: count > 0 ? `Showing ${count} numbered elements` : 'No visible elements found',
        ack: `Displayed ${count} numbered badges`
      };
    }

    case 'hide_numbers': {
      const removed = hideNumbers();
      return {
        ok: true,
        spoken: removed ? 'Hid numbers' : 'No numbers shown',
        ack: removed ? 'Cleared numbered overlays' : 'No overlay active'
      };
    }

    case 'click': {
      // 0. If caller already resolved a specific element ID (e.g. via semantic embeddings or LLM)
      if (command.resolvedElementId != null) {
        if (!getCachedDescriptors().length) scanDOM(document);
        const el = getElementById(command.resolvedElementId);
        if (!el) {
          return { ok: false, spoken: 'Resolved element not found', error: 'Resolved element not found' };
        }
        const label = getElementLabel(el);
        if (!confirmed && isDestructiveAction(label)) {
          return {
            ok: false,
            needsConfirmation: true,
            pendingCommand: command,
            spoken: `Warning: "${label.slice(0, 40)}" looks destructive. Say confirm or cancel.`,
            error: `Confirmation required for "${label.slice(0, 40)}"`
          };
        }
        hideNumbers();
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.click();
        return {
          ok: true,
          spoken: `Clicked ${slots.target || label.slice(0, 30)}`,
          ack: `Clicked "${label.slice(0, 50)}"`
        };
      }

      // 1. Click by overlay badge number or explicit numeric ID
      if (slots.number != null && (!slots.target || /^(?:number|item|#)?\s*\d+$/.test(slots.target))) {
        if (!getCachedDescriptors().length) {
          scanDOM(document);
        }
        const targetId = isOverlayVisible()
          ? getOverlayElementId(slots.number)
          : slots.number;
        const el = targetId ? getElementById(targetId) : null;
        if (!el) {
          return {
            ok: false,
            spoken: `Number ${slots.number} not found`,
            error: `No element for number ${slots.number}`
          };
        }
        const label = getElementLabel(el);
        if (!confirmed && isDestructiveAction(label)) {
          return {
            ok: false,
            needsConfirmation: true,
            pendingCommand: command,
            spoken: `Warning: "${label.slice(0, 40)}" looks destructive. Say confirm or cancel.`,
            error: `Confirmation required for "${label.slice(0, 40)}"`
          };
        }
        hideNumbers();
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.click();
        return {
          ok: true,
          spoken: `Clicked number ${slots.number}`,
          ack: `Clicked #${slots.number} ("${label.slice(0, 40)}")`
        };
      }

      // 2. Handle pronouns ("click it") or ordinal content targets ("click the first song/result/link")
      const cleanTarget = (slots.target || '').trim().toLowerCase();
      if (/^(?:it|this|that|this\s+one|first\s+one)$/.test(cleanTarget) ||
          /\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)\b/.test(cleanTarget)) {
        const ordinalHit = handleOrdinalOrMediaSelection(cleanTarget, slots.number || 1);
        if (ordinalHit) return ordinalHit;
      }

      // 3. Click by spoken target text
      const descriptors = scanDOM(document);
      const resolved = resolveTarget(slots.target, descriptors, options);

      if (resolved.status === 'none') {
        return {
          ok: false,
          spoken: `I could not find ${slots.target || 'that element'}`,
          error: `No element matched "${slots.target || ''}"`
        };
      }

      if (resolved.status === 'ambiguous') {
        const matchDescriptors = resolved.matches.map((m) => m.descriptor);
        const count = showNumbers(matchDescriptors, { color: overlayColor, onlyInViewport: false });
        return {
          ok: false,
          disambiguation: true,
          matches: matchDescriptors,
          spoken: `I found ${count} matches. Say click number 1 through ${count}.`,
          error: `Ambiguous target "${slots.target}": ${count} close matches highlighted`
        };
      }

      const bestDesc = resolved.match.descriptor;
      const el = getElementById(bestDesc.id);
      if (!el) {
        return { ok: false, spoken: 'Target element is no longer on the page', error: 'Stale element' };
      }

      const label = getElementLabel(el, bestDesc);
      if (!confirmed && isDestructiveAction(label)) {
        return {
          ok: false,
          needsConfirmation: true,
          pendingCommand: command,
          spoken: `Warning: "${label.slice(0, 40)}" looks destructive. Say confirm or cancel.`,
          error: `Confirmation required for "${label.slice(0, 40)}"`
        };
      }

      hideNumbers();
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.click();
      return {
        ok: true,
        spoken: `Clicked ${slots.target || label.slice(0, 30)}`,
        ack: `Clicked "${label.slice(0, 50)}" (score ${resolved.match.score.toFixed(2)})`
      };
    }

    case 'play_media': {
      const target = (slots.target || '').trim();
      // Ordinal or "this song" / "it"
      if (slots.number != null || /^(?:it|this|this\s+song|this\s+video|the\s+song|the\s+video)$/i.test(target)) {
        const mediaHit = handleOrdinalOrMediaSelection(target, slots.number || 1);
        if (mediaHit) return mediaHit;
      }

      // Try matching visible video/song titles on the page first
      const descriptors = scanDOM(document);
      const ranked = rankElementsHybrid(target, descriptors, options);
      if (ranked[0] && ranked[0].score >= 0.45) {
        const el = getElementById(ranked[0].descriptor.id);
        if (el) {
          const label = getElementLabel(el, ranked[0].descriptor);
          hideNumbers();
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.click();
          return { ok: true, spoken: `Playing ${label.slice(0, 35)}`, ack: `Clicked "${label.slice(0, 50)}"` };
        }
      }

      // Otherwise search for the song/video in the site's search bar and auto-play top result
      const searchInput = findSearchInput(descriptors);
      if (searchInput && target) {
        setInputValue(searchInput, target);
        if (searchInput.form) {
          if (typeof searchInput.form.requestSubmit === 'function') searchInput.form.requestSubmit();
          else searchInput.form.submit();
        } else {
          searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        }
        return {
          ok: true,
          autoPlayFirst: true,
          spoken: `Searching and playing ${target}`,
          ack: `Searching "${target}" and opening #1 result...`
        };
      }

      return {
        ok: false,
        spoken: `Could not find ${target || 'media'} to play`,
        error: `No playable match for "${target}"`
      };
    }

    case 'focus': {
      if (command.resolvedElementId != null) {
        if (!getCachedDescriptors().length) scanDOM(document);
        const el = getElementById(command.resolvedElementId);
        if (!el) {
          return { ok: false, spoken: 'Resolved field not found', error: 'Resolved field not found' };
        }
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
        const label = getElementLabel(el);
        return { ok: true, spoken: `Focused ${label || slots.target}`, ack: `Focused "${label.slice(0, 40)}"` };
      }
      const descriptors = scanDOM(document);
      const inputDescriptors = descriptors.filter((d) =>
        ['input', 'textarea', 'select'].includes(d.tag) || d.role === 'searchbox'
      );
      const pool = inputDescriptors.length ? inputDescriptors : descriptors;
      const resolved = resolveTarget(slots.target, pool, options);
      const bestDesc = resolved.match?.descriptor || resolved.matches?.[0]?.descriptor;
      const el = bestDesc ? getElementById(bestDesc.id) : null;
      if (!el) {
        return {
          ok: false,
          spoken: `I could not find ${slots.target || 'that field'}`,
          error: `No field matched "${slots.target || ''}"`
        };
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
      const label = getElementLabel(el, bestDesc);
      return {
        ok: true,
        spoken: `Focused ${label || slots.target}`,
        ack: `Focused "${label.slice(0, 40)}"`
      };
    }

    case 'type_text': {
      const text = slots.text || '';
      if (!text) {
        return { ok: false, spoken: 'What should I type?', error: 'No text to type' };
      }
      let targetEl = null;
      const descriptors = scanDOM(document);
      if (slots.target) {
        const inputDescriptors = descriptors.filter((d) =>
          ['input', 'textarea', 'select'].includes(d.tag) || d.role === 'searchbox'
        );
        const resolved = resolveTarget(slots.target, inputDescriptors.length ? inputDescriptors : descriptors, options);
        const bestDesc = resolved.match?.descriptor || resolved.matches?.[0]?.descriptor;
        if (bestDesc) targetEl = getElementById(bestDesc.id);
      }
      if (!targetEl) {
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
          targetEl = active;
        } else {
          targetEl = findSearchInput(descriptors);
          if (!targetEl) {
            const firstInput = descriptors.find((d) => d.tag === 'input' || d.tag === 'textarea');
            if (firstInput) targetEl = getElementById(firstInput.id);
          }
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
      const descriptors = scanDOM(document);
      const searchInput = findSearchInput(descriptors);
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
        searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        searchInput.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      }
      return {
        ok: true,
        autoPlayFirst: Boolean(slots.autoPlayFirst),
        spoken: `Searching for ${query}`,
        ack: slots.autoPlayFirst ? `Searched "${query}" and opening #1 result...` : `Searched for "${query}"`
      };
    }

    case 'submit': {
      const active = document.activeElement;
      const form = active?.form || document.querySelector('form');
      if (!form) {
        if (active && active !== document.body) {
          active.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          active.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          return { ok: true, spoken: 'Pressed enter', ack: 'Dispatched Enter key' };
        }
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

    case 'go_to_section': {
      const sections = scanSections(document);
      if (!sections.length) {
        return { ok: false, spoken: 'No sections found on this page', error: 'No sections found' };
      }
      let targetSection = null;
      if (command.resolvedSectionId != null) {
        targetSection = sections.find((s) => s.id === command.resolvedSectionId) || null;
      }
      if (!targetSection && slots.target) {
        const asDescriptors = sections.map((s) => ({
          id: s.id,
          text: s.text,
          searchableText: s.text.toLowerCase(),
          inViewport: true
        }));
        const ranked = rankElementsHybrid(slots.target, asDescriptors, { topK: 1 });
        if (ranked[0]?.score >= 0.25) {
          targetSection = sections.find((s) => s.id === ranked[0].descriptor.id) || null;
        }
      }
      if (!targetSection) {
        return {
          ok: false,
          spoken: `I could not find the ${slots.target || ''} section`,
          error: `No section matched "${slots.target || ''}"`
        };
      }
      targetSection.element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return {
        ok: true,
        spoken: `Jumped to ${targetSection.text.slice(0, 40)}`,
        ack: `Scrolled to section "${targetSection.text.slice(0, 50)}"`
      };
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
