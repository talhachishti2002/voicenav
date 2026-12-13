import test from 'node:test';
import assert from 'node:assert/strict';

import { mapUrduCommand } from '../src/nlu/urdu-mapper.js';
import { classifyRule } from '../src/nlu/rule-classifier.js';
import { extractSlots } from '../src/nlu/slot-extractor.js';
import { isPlausibleMlIntent } from '../src/background/service-worker.js';

test('Urdu and Roman-Urdu commands normalize to English intents', () => {
  assert.equal(mapUrduCommand('نیچے جاؤ'), 'scroll down');
  assert.equal(mapUrduCommand('واپس جاؤ'), 'go back');
  assert.equal(mapUrduCommand('تلاش کریں running shoes'), 'search for running shoes');
  assert.equal(mapUrduCommand('neeche jao'), 'scroll down');

  const urRes = classifyRule('نیچے جاؤ');
  assert.equal(urRes.intent, 'scroll_down');

  const urSearch = classifyRule('تلاش کریں laptops');
  assert.equal(urSearch.intent, 'search');
  assert.equal(extractSlots('تلاش کریں laptops', 'search').text, 'laptops');
});

test('undo intent classifies properly', () => {
  assert.equal(classifyRule('undo').intent, 'undo');
  assert.equal(classifyRule('undo last scroll').intent, 'undo');
});

test('go to page-element routes to click while domains route to open_url', () => {
  assert.equal(classifyRule('go to login').intent, 'click');
  assert.equal(classifyRule('open shopping cart').intent, 'click');
  assert.equal(classifyRule('go to youtube.com').intent, 'open_url');
  assert.equal(classifyRule('open github').intent, 'open_url');
  assert.equal(classifyRule('click search').intent, 'click');
});

test('play_media and search-and-play commands parse cleanly and ML sanity gate prevents false close_tab/scroll', () => {
  assert.equal(classifyRule('play the first song').intent, 'play_media');
  assert.equal(classifyRule('play this song').intent, 'play_media');
  assert.equal(extractSlots('play the first song', 'play_media').number, 1);

  const searchPlay = extractSlots('search for haal e dil and play', 'search');
  assert.equal(searchPlay.text, 'haal e dil');
  assert.equal(searchPlay.autoPlayFirst, true);

  assert.equal(isPlausibleMlIntent('play this song', 'close_tab'), false);
  assert.equal(isPlausibleMlIntent('the first song', 'scroll_top'), false);
  assert.equal(isPlausibleMlIntent('close this tab', 'close_tab'), true);
});
