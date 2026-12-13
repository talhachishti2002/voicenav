import test from 'node:test';
import assert from 'node:assert/strict';

import { INTENTS, INTENT_NAMES } from '../src/nlu/intents.js';
import { classifyRule, normalizeUtterance } from '../src/nlu/rule-classifier.js';
import { extractSlots, normalizeUrlSlot } from '../src/nlu/slot-extractor.js';
import { isDestructiveAction } from '../src/content/actions.js';

test('all core intents are defined with descriptions and examples', () => {
  assert.ok(INTENTS.length >= 25);
  for (const intent of INTENTS) {
    assert.ok(intent.name);
    assert.ok(intent.description.length > 5);
    assert.ok(Array.isArray(intent.examples) && intent.examples.length >= 2);
  }
});

test('normalizeUtterance strips polite prefixes, punctuation, and extra spaces', () => {
  assert.equal(normalizeUtterance('  Hey VoiceNav, scroll down please! '), 'scroll down');
  assert.equal(normalizeUtterance('Could you   click   login?'), 'click login');
});

test('rule classifier handles all 22 core intents accurately', () => {
  const cases = [
    ['scroll down', 'scroll_down'],
    ['page up', 'scroll_up'],
    ['scroll to top', 'scroll_top'],
    ['go to bottom', 'scroll_bottom'],
    ['go back', 'go_back'],
    ['go forward', 'go_forward'],
    ['reload page', 'reload'],
    ['open a new tab', 'new_tab'],
    ['close this tab', 'close_tab'],
    ['next tab', 'next_tab'],
    ['previous tab', 'prev_tab'],
    ['go to youtube.com', 'open_url'],
    ['click login', 'click'],
    ['type hello world', 'type_text'],
    ['search for running shoes', 'search'],
    ['submit form', 'submit'],
    ['read this page aloud', 'read_page'],
    ['stop reading', 'stop_reading'],
    ['zoom in', 'zoom_in'],
    ['zoom out', 'zoom_out'],
    ['what can I say', 'help'],
    ['stop listening', 'stop_listening'],
    ['show numbers', 'show_numbers'],
    ['hide numbers', 'hide_numbers'],
    ['focus search box', 'focus']
  ];

  for (const [utterance, expected] of cases) {
    const res = classifyRule(utterance);
    assert.equal(res.intent, expected, `Expected "${utterance}" -> ${expected}, got ${res.intent}`);
    assert.ok(res.confidence >= 0.75, `Low confidence for "${utterance}": ${res.confidence}`);
    assert.ok(INTENT_NAMES.includes(res.intent));
  }
});

test('slot extractor extracts target, text, url, number, and direction', () => {
  const clickSlots = extractSlots('click the sign in button', 'click');
  assert.equal(clickSlots.target, 'sign in');

  const numClickSlots = extractSlots('click number 7', 'click');
  assert.equal(numClickSlots.number, 7);

  const typeSlots = extractSlots('type laptop into search box', 'type_text');
  assert.equal(typeSlots.text, 'laptop');
  assert.equal(typeSlots.target, 'search box');

  const searchSlots = extractSlots('search for running shoes', 'search');
  assert.equal(searchSlots.text, 'running shoes');

  const urlSlots = extractSlots('go to github dot com', 'open_url');
  assert.equal(urlSlots.url, 'https://github.com');
  assert.equal(normalizeUrlSlot('youtube'), 'https://www.youtube.com');

  const scrollSlots = extractSlots('scroll down', 'scroll_down');
  assert.equal(scrollSlots.direction, 'down');
  assert.equal(extractSlots('scroll up', 'scroll_up').direction, 'up');
  assert.equal(extractSlots('scroll to top', 'scroll_top').direction, 'top');
  assert.equal(extractSlots('scroll to bottom', 'scroll_bottom').direction, 'bottom');
  assert.equal(extractSlots('go back', 'go_back').direction, 'back');
  assert.equal(extractSlots('go forward', 'go_forward').direction, 'forward');
  assert.equal(extractSlots('next tab', 'next_tab').direction, 'next');
  assert.equal(extractSlots('previous tab', 'prev_tab').direction, 'prev');
  assert.equal(extractSlots('zoom in', 'zoom_in').direction, 'in');
  assert.equal(extractSlots('zoom out', 'zoom_out').direction, 'out');
  assert.equal(extractSlots('click the third link', 'click').number, 3);
  assert.equal(extractSlots('focus email box', 'focus').target, 'email');
});

test('destructive safety check flags dangerous actions and spares safe ones', () => {
  assert.equal(isDestructiveAction('Delete Account'), true);
  assert.equal(isDestructiveAction('Confirm Purchase'), true);
  assert.equal(isDestructiveAction('Pay Now $49.99'), true);
  assert.equal(isDestructiveAction('Sign In'), false);
  assert.equal(isDestructiveAction('Add to Cart'), false);
});
