/**
 * Numbered Overlay Highlighter for VoiceNav.
 * Draws non-intrusive numbered badges on actionable elements or disambiguation candidates.
 */

const OVERLAY_ROOT_ID = 'voicenav-overlay-root';
let activeOverlayMap = new Map(); // badgeNumber -> descriptorId

export function getOverlayElementId(badgeNumber) {
  return activeOverlayMap.get(Number(badgeNumber)) || null;
}

export function isOverlayVisible() {
  return Boolean(globalThis.document?.getElementById(OVERLAY_ROOT_ID));
}

export function hideNumbers() {
  activeOverlayMap.clear();
  const root = globalThis.document?.getElementById(OVERLAY_ROOT_ID);
  if (root) {
    root.remove();
    return true;
  }
  return false;
}

/**
 * Render numbered badges over the provided element descriptors.
 * @param {Array} descriptors
 * @param {{ color?: string, onlyInViewport?: boolean }} options
 * @returns {number} count of rendered badges
 */
export function showNumbers(descriptors, { color = '#2563eb', onlyInViewport = true } = {}) {
  if (typeof document === 'undefined') return 0;
  hideNumbers();

  const items = onlyInViewport
    ? descriptors.filter((d) => d.inViewport)
    : descriptors;

  if (!items.length) return 0;

  const root = document.createElement('div');
  root.id = OVERLAY_ROOT_ID;
  Object.assign(root.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '100vw',
    height: '100vh',
    pointerEvents: 'none',
    zIndex: '2147483646'
  });

  let badgeNum = 1;
  for (const desc of items) {
    const top = Math.max(2, Math.min(window.innerHeight - 24, desc.rect.top - 6));
    const left = Math.max(2, Math.min(window.innerWidth - 28, desc.rect.left - 6));

    const badge = document.createElement('span');
    badge.className = 'voicenav-number-badge';
    badge.textContent = String(badgeNum);
    Object.assign(badge.style, {
      position: 'fixed',
      top: `${top}px`,
      left: `${left}px`,
      minWidth: '20px',
      height: '20px',
      padding: '0 5px',
      borderRadius: '999px',
      background: color,
      color: '#ffffff',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '11px',
      fontWeight: '700',
      lineHeight: '20px',
      textAlign: 'center',
      boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
      border: '1.5px solid #ffffff',
      pointerEvents: 'none'
    });

    // Subtle outline box around candidate element
    const box = document.createElement('div');
    Object.assign(box.style, {
      position: 'fixed',
      top: `${desc.rect.top}px`,
      left: `${desc.rect.left}px`,
      width: `${desc.rect.width}px`,
      height: `${desc.rect.height}px`,
      border: `2px solid ${color}`,
      borderRadius: '4px',
      background: 'rgba(37, 99, 235, 0.08)',
      pointerEvents: 'none'
    });

    root.appendChild(box);
    root.appendChild(badge);
    activeOverlayMap.set(badgeNum, desc.id);
    badgeNum++;
  }

  (document.body || document.documentElement).appendChild(root);
  return badgeNum - 1;
}
