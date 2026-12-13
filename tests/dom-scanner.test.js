import test from 'node:test';
import assert from 'node:assert/strict';

import { buildDescriptor, scanDOM } from '../src/content/dom-scanner.js';
import { rankDescriptorsBasic } from '../src/content/actions.js';

function createMockElement({
  tagName = 'BUTTON',
  text = '',
  attrs = {},
  rect = { top: 50, left: 40, width: 120, height: 36 },
  disabled = false
}) {
  return {
    tagName,
    innerText: text,
    textContent: text,
    disabled,
    value: attrs.value || '',
    getAttribute(name) {
      return Object.hasOwn(attrs, name) ? attrs[name] : null;
    },
    getBoundingClientRect() {
      return { ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height };
    },
    closest() {
      return null;
    },
    ownerDocument: null
  };
}

test('buildDescriptor merges text, aria-label, placeholder, and role into searchableText', () => {
  const el = createMockElement({
    tagName: 'INPUT',
    attrs: {
      type: 'search',
      placeholder: 'Search products',
      'aria-label': 'Site search',
      name: 'q'
    }
  });
  const desc = buildDescriptor(el, 1);
  assert.equal(desc.id, 1);
  assert.equal(desc.tag, 'input');
  assert.equal(desc.inViewport, true);
  assert.ok(desc.searchableText.includes('search products'));
  assert.ok(desc.searchableText.includes('site search'));
});

test('scanDOM skips hidden elements and cross-origin iframes gracefully', () => {
  const visibleBtn = createMockElement({ tagName: 'BUTTON', text: 'Sign In' });
  const hiddenBtn = createMockElement({
    tagName: 'BUTTON',
    text: 'Hidden',
    rect: { top: 0, left: 0, width: 0, height: 0 }
  });

  const mockDoc = {
    createTreeWalker: null,
    querySelectorAll(sel) {
      if (sel === 'iframe') {
        return [{
          get contentDocument() {
            throw new Error('SecurityError: cross-origin frame');
          }
        }];
      }
      return [visibleBtn, hiddenBtn];
    }
  };

  const results = scanDOM(mockDoc);
  assert.equal(results.length, 1);
  assert.equal(results[0].text, 'Sign In');
});

test('rankDescriptorsBasic prioritizes exact and prefix matches', () => {
  const descriptors = [
    { id: 1, text: 'Sign up for newsletter', searchableText: 'sign up for newsletter', inViewport: true },
    { id: 2, text: 'Sign in', searchableText: 'sign in', inViewport: true },
    { id: 3, text: 'Learn more', searchableText: 'learn more', inViewport: true }
  ];
  const ranked = rankDescriptorsBasic('sign in', descriptors);
  assert.equal(ranked[0].descriptor.id, 2);
  assert.equal(ranked[0].score, 1);
});
