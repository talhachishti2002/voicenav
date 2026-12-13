/**
 * DOM Scanner for VoiceNav.
 * Collects visible actionable elements across document, open Shadow DOMs, and
 * same-origin iframes, building rich searchable descriptors and an ID->Element index.
 */

const ACTIONABLE_SELECTOR = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'textarea',
  'select',
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="searchbox"]',
  '[onclick]',
  '[tabindex]'
].join(', ');

/**
 * Maintain a live map from assigned element ID -> DOM Element so actions can target
 * elements across Shadow DOM and same-origin iframes without modifying DOM attributes.
 */
const elementRegistry = new Map();
let cachedDescriptors = [];
let cacheVersion = 0;

export function getElementById(id) {
  return elementRegistry.get(Number(id)) || null;
}

export function getCachedDescriptors() {
  return cachedDescriptors;
}

export function getCacheVersion() {
  return cacheVersion;
}

export function isElementVisible(el, win = globalThis.window) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return false;
  if (el.disabled || el.getAttribute?.('aria-disabled') === 'true') return false;
  if (el.id === 'voicenav-toast' || el.closest?.('#voicenav-overlay-root')) return false;
  if (el.closest?.('[aria-hidden="true"], [hidden]')) return false;

  const view = el.ownerDocument?.defaultView || win;
  const style = view?.getComputedStyle ? view.getComputedStyle(el) : null;
  if (style) {
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (Number.parseFloat(style.opacity) === 0) return false;
    if (style.clip === 'rect(0px, 0px, 0px, 0px)') return false;
  }

  const rect = el.getBoundingClientRect();
  if (rect.width < 6 || rect.height < 6) return false;

  // Exclude elements clipped off-screen horizontally or far above viewport
  const vw = view?.innerWidth || 1280;
  if (rect.right <= 0 || rect.left >= vw || rect.left < -10) return false;

  return true;
}

export function getAssociatedLabelText(el) {
  const doc = el.ownerDocument;
  if (!doc) return '';

  // Check aria-labelledby
  const labelledBy = el.getAttribute?.('aria-labelledby');
  if (labelledBy) {
    const parts = labelledBy
      .split(/\s+/)
      .map((id) => doc.getElementById(id)?.textContent?.trim())
      .filter(Boolean);
    if (parts.length) return parts.join(' ');
  }

  // Check <label for="id">
  if (el.id) {
    const escapedId = globalThis.CSS?.escape ? CSS.escape(el.id) : el.id.replace(/"/g, '\\"');
    const explicit = doc.querySelector(`label[for="${escapedId}"]`);
    if (explicit?.textContent) return explicit.textContent.trim();
  }

  // Check ancestor <label>
  const parentLabel = el.closest?.('label');
  if (parentLabel?.textContent) {
    return parentLabel.textContent.trim();
  }

  return '';
}

function collectRoots(rootDoc, outDocs = [], visited = new Set()) {
  if (!rootDoc || visited.has(rootDoc)) return outDocs;
  visited.add(rootDoc);
  outDocs.push({ root: rootDoc, offsetX: 0, offsetY: 0 });

  // Traverse open Shadow DOMs
  const walker = rootDoc.createTreeWalker ? rootDoc.createTreeWalker(rootDoc, 1) : null;
  if (walker) {
    let node = walker.currentNode;
    while (node) {
      if (node.shadowRoot) {
        collectShadowRoots(node.shadowRoot, outDocs, visited);
      }
      node = walker.nextNode();
    }
  }

  // Traverse same-origin iframes gracefully
  const iframes = rootDoc.querySelectorAll ? rootDoc.querySelectorAll('iframe') : [];
  for (const frame of iframes) {
    try {
      const frameDoc = frame.contentDocument;
      if (frameDoc) {
        const frameRect = frame.getBoundingClientRect();
        outDocs.push({ root: frameDoc, offsetX: frameRect.left, offsetY: frameRect.top });
      }
    } catch {
      // Cross-origin iframe: skip silently as required
    }
  }

  return outDocs;
}

function collectShadowRoots(shadowRoot, outDocs, visited) {
  if (!shadowRoot || visited.has(shadowRoot)) return;
  visited.add(shadowRoot);
  outDocs.push({ root: shadowRoot, offsetX: 0, offsetY: 0 });
  const elements = shadowRoot.querySelectorAll ? shadowRoot.querySelectorAll('*') : [];
  for (const el of elements) {
    if (el.shadowRoot) {
      collectShadowRoots(el.shadowRoot, outDocs, visited);
    }
  }
}

export function buildDescriptor(el, id, offsetX = 0, offsetY = 0) {
  const rect = el.getBoundingClientRect();
  const tag = (el.tagName || '').toLowerCase();
  const role = el.getAttribute?.('role') || '';
  const rawText = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const text = rawText.slice(0, 120);
  const ariaLabel = (el.getAttribute?.('aria-label') || '').trim();
  const placeholder = (el.getAttribute?.('placeholder') || '').trim();
  const title = (el.getAttribute?.('title') || '').trim();
  const alt = (el.getAttribute?.('alt') || '').trim();
  const name = (el.getAttribute?.('name') || '').trim();
  const type = (el.getAttribute?.('type') || '').trim();
  const href = (el.getAttribute?.('href') || '').trim();
  const valueText = (tag === 'input' && (type === 'submit' || type === 'button')) ? (el.value || '').trim() : '';
  const labelText = getAssociatedLabelText(el);

  const vh = globalThis.window?.innerHeight || 900;
  const vw = globalThis.window?.innerWidth || 1280;
  const top = rect.top + offsetY;
  const left = rect.left + offsetX;
  const inViewport = top >= 0 && top < vh && left >= 0 && left < vw;

  // Compute single deduplicated searchable string
  const parts = [text, valueText, ariaLabel, labelText, placeholder, title, alt, name, role]
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const uniqueParts = [...new Set(parts)];
  const searchableText = uniqueParts.join(' ').toLowerCase();

  return {
    id,
    tag,
    type,
    role,
    text: text || valueText,
    ariaLabel,
    placeholder,
    title,
    alt,
    name,
    href,
    labelText,
    searchableText,
    inViewport,
    rect: {
      top: Math.round(top),
      left: Math.round(left),
      width: Math.round(rect.width),
      height: Math.round(rect.height)
    }
  };
}

/**
 * Scan the document (plus open Shadow DOM and same-origin iframes) for actionable elements.
 * @param {Document} rootDoc
 * @param {{ nearViewportOnly?: boolean }} options
 */
export function scanDOM(rootDoc = globalThis.document, { nearViewportOnly = false } = {}) {
  elementRegistry.clear();
  if (!rootDoc) {
    cachedDescriptors = [];
    cacheVersion++;
    return [];
  }

  const roots = collectRoots(rootDoc);
  const seenElements = new Set();
  const descriptors = [];
  let nextId = 1;
  const vh = globalThis.window?.innerHeight || 900;

  for (const { root, offsetX, offsetY } of roots) {
    const nodes = root.querySelectorAll ? root.querySelectorAll(ACTIONABLE_SELECTOR) : [];
    for (const el of nodes) {
      if (seenElements.has(el)) continue;

      // Skip elements that only have tabindex="-1" and no interactive tag/role
      const tag = (el.tagName || '').toLowerCase();
      if (
        el.getAttribute?.('tabindex') === '-1' &&
        !['a', 'button', 'input', 'textarea', 'select'].includes(tag) &&
        !el.getAttribute?.('role') &&
        !el.getAttribute?.('onclick')
      ) {
        continue;
      }

      if (!isElementVisible(el)) continue;

      const rect = el.getBoundingClientRect();
      const absTop = rect.top + offsetY;
      if (nearViewportOnly && (absTop < -vh * 0.5 || absTop > vh * 1.5)) {
        continue;
      }

      const desc = buildDescriptor(el, nextId, offsetX, offsetY);
      if (!desc.searchableText && !['input', 'textarea', 'select'].includes(desc.tag)) {
        continue;
      }

      seenElements.add(el);
      elementRegistry.set(nextId, el);
      descriptors.push(desc);
      nextId++;
    }
  }

  cachedDescriptors = descriptors;
  cacheVersion++;
  return descriptors;
}

/**
 * Collect page headings and landmark sections for section navigation (Phase 6).
 */
export function scanSections(rootDoc = globalThis.document) {
  if (!rootDoc) return [];
  const nodes = Array.from(
    rootDoc.querySelectorAll('h1, h2, h3, h4, [role="heading"], section[aria-label], nav[aria-label]')
  );
  const sections = [];
  let idx = 1;
  for (const el of nodes) {
    if (!isElementVisible(el)) continue;
    const text = (el.getAttribute?.('aria-label') || el.innerText || el.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    if (!text) continue;
    sections.push({
      id: idx++,
      tag: el.tagName.toLowerCase(),
      text,
      element: el
    });
  }
  return sections;
}

/**
 * Watch DOM mutations on SPAs and invoke onUpdate (debounced).
 */
export function observeDOMChanges(rootDoc = globalThis.document, onUpdate, delayMs = 400) {
  if (!rootDoc?.body || typeof MutationObserver === 'undefined') return null;
  let timer = null;

  const observer = new MutationObserver((mutations) => {
    // Ignore our own overlay/toast mutations
    const relevant = mutations.some((m) => {
      const target = m.target;
      if (target?.id === 'voicenav-toast' || target?.id === 'voicenav-overlay-root') return false;
      if (target?.closest?.('#voicenav-overlay-root')) return false;
      return true;
    });
    if (!relevant) return;

    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      onUpdate();
    }, delayMs);
  });

  observer.observe(rootDoc.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class', 'hidden', 'aria-hidden', 'disabled']
  });

  return observer;
}
