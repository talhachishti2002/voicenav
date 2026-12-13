import test from 'node:test';
import assert from 'node:assert/strict';

import {
  levenshteinDistance,
  levenshteinSimilarity,
  jaroWinkler,
  tokenOverlapScore,
  soundex,
  phoneticSimilarity
} from '../src/matching/fuzzy.js';
import { buildTfIdfIndex, rankByTfIdf, rankElementsHybrid } from '../src/matching/tfidf.js';

const SAMPLE_ELEMENTS = [
  { id: 1, text: 'Login', ariaLabel: 'Login', searchableText: 'login button', inViewport: true },
  { id: 2, text: 'Sign up', ariaLabel: 'Create account', searchableText: 'sign up create account button', inViewport: true },
  { id: 3, text: 'Search', ariaLabel: 'Search products', placeholder: 'Search...', searchableText: 'search products input searchbox', inViewport: true },
  { id: 4, text: '', ariaLabel: 'Shopping bag', searchableText: 'shopping bag button', inViewport: true },
  { id: 5, text: 'Checkout', ariaLabel: 'Proceed to checkout', searchableText: 'checkout proceed to checkout button', inViewport: true },
  { id: 6, text: 'Settings', ariaLabel: 'Account settings', searchableText: 'settings account settings link', inViewport: true },
  { id: 7, text: 'Notifications', ariaLabel: 'View notifications', searchableText: 'notifications view notifications button', inViewport: true },
  { id: 8, text: 'Profile', ariaLabel: 'User profile menu', searchableText: 'profile user profile menu button', inViewport: true },
  { id: 9, text: 'Download PDF', ariaLabel: 'Download annual report PDF', searchableText: 'download pdf annual report link', inViewport: true },
  { id: 10, text: 'Privacy Policy', ariaLabel: '', searchableText: 'privacy policy link', inViewport: false },
  { id: 11, text: 'Submit Review', ariaLabel: 'Submit product review', searchableText: 'submit review product review button', inViewport: true },
  { id: 12, text: 'Cancel Order', ariaLabel: '', searchableText: 'cancel order button', inViewport: true },
  { id: 13, text: 'Help Center', ariaLabel: 'Customer support and help', searchableText: 'help center customer support link', inViewport: true },
  { id: 14, text: 'Dark Mode', ariaLabel: 'Toggle dark theme', searchableText: 'dark mode toggle dark theme button', inViewport: true },
  { id: 15, text: 'Forgot Password?', ariaLabel: '', searchableText: 'forgot password link', inViewport: true }
];

test('Levenshtein, Jaro-Winkler, token overlap, and Soundex primitives work accurately', () => {
  assert.equal(levenshteinDistance('kitten', 'sitting'), 3);
  assert.ok(levenshteinSimilarity('login', 'log in') > 0.7);
  assert.ok(jaroWinkler('martha', 'marhta') > 0.94);
  assert.ok(tokenOverlapScore('annual report pdf', 'download annual report pdf') > 0.7);
  assert.equal(soundex('sign'), soundex('sine'));
  assert.ok(phoneticSimilarity('sine up', 'sign up') > 0.85);
});

test('TF-IDF index ranks relevant multi-term descriptors highest', () => {
  const index = buildTfIdfIndex(SAMPLE_ELEMENTS);
  const ranked = rankByTfIdf('annual report', SAMPLE_ELEMENTS, index);
  assert.equal(ranked[0].descriptor.id, 9);
  assert.ok(ranked[0].score > ranked[1].score);
});

const MATCHING_CASES = [
  ['login', 1],
  ['log in', 1],
  ['loggin', 1],
  ['sign up', 2],
  ['sine up', 2],
  ['create account', 2],
  ['search', 3],
  ['serch products', 3],
  ['shopping bag', 4],
  ['shoping bag', 4],
  ['checkout', 5],
  ['check out', 5],
  ['proceed to checkout', 5],
  ['settings', 6],
  ['account settings', 6],
  ['setings', 6],
  ['notifications', 7],
  ['notifcations', 7],
  ['view notifications', 7],
  ['profile', 8],
  ['user profile', 8],
  ['pro file', 8],
  ['download pdf', 9],
  ['annual report', 9],
  ['privacy policy', 10],
  ['privcy polcy', 10],
  ['submit review', 11],
  ['product review', 11],
  ['cancel order', 12],
  ['cansel order', 12],
  ['help center', 13],
  ['customer support', 13],
  ['dark mode', 14],
  ['dark theme', 14],
  ['forgot password', 15],
  ['forgat pasword', 15]
];

test('hybrid matcher accurately resolves 36+ exact, fuzzy, phonetic, and TF-IDF cases', () => {
  const index = buildTfIdfIndex(SAMPLE_ELEMENTS);
  for (const [query, expectedId] of MATCHING_CASES) {
    const ranked = rankElementsHybrid(query, SAMPLE_ELEMENTS, { tfidfIndex: index, topK: 3 });
    assert.ok(ranked.length > 0, `No results for "${query}"`);
    assert.equal(
      ranked[0].descriptor.id,
      expectedId,
      `Query "${query}" matched id=${ranked[0].descriptor.id} (${ranked[0].descriptor.text || ranked[0].descriptor.ariaLabel}) instead of ${expectedId}`
    );
  }
});

test('lexical hybrid matcher without embeddings does NOT falsely match unrelated "cart" to "Shopping bag"', () => {
  const ranked = rankElementsHybrid('cart', SAMPLE_ELEMENTS, { topK: 3 });
  // Without semantic embeddings, "cart" has near-zero lexical overlap with "Shopping bag"
  assert.ok((ranked[0]?.score ?? 0) < 0.35, `Expected low lexical score for "cart", got ${ranked[0]?.score}`);
});
