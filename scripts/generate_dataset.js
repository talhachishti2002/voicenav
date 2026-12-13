import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

// Rich, diverse training utterances (16 per intent * 25 intents = 400 utterances)
const TRAIN_DATA = {
  scroll_down: [
    'scroll down', 'page down', 'go down', 'scroll down a bit', 'take me down',
    'go lower', 'move down the page', 'scroll further down', 'slide down',
    'keep scrolling down', 'scroll down more', 'down a little', 'next screen down',
    'advance down the page', 'pan down', 'head further down'
  ],
  scroll_up: [
    'scroll up', 'page up', 'go up', 'scroll up a bit', 'take me up',
    'go higher', 'move up the page', 'scroll further up', 'slide up',
    'keep scrolling up', 'scroll up more', 'up a little', 'previous screen up',
    'pan up', 'head higher', 'climb back up'
  ],
  scroll_top: [
    'scroll to top', 'go to top', 'back to top', 'top of page', 'jump to the top',
    'scroll all the way up', 'take me to the very top', 'return to top', 'page top',
    'to the top please', 'beginning of page', 'start of the page', 'scroll to beginning',
    'go to the very top', 'top of the screen', 'jump up to top'
  ],
  scroll_bottom: [
    'scroll to bottom', 'go to bottom', 'bottom of page', 'scroll to the end', 'jump to bottom',
    'scroll all the way down', 'take me to the very bottom', 'go to footer', 'page bottom',
    'to the bottom please', 'end of page', 'end of the article', 'scroll to footer',
    'go to the very end', 'bottom of the screen', 'all the way down'
  ],
  go_back: [
    'go back', 'previous page', 'back', 'navigate back', 'step back',
    'take me back', 'return to previous page', 'back one page', 'history back',
    'go back a page', 'head back', 'backwards', 'last page visited',
    'move back', 'bring me back', 'browser back'
  ],
  go_forward: [
    'go forward', 'next page', 'forward', 'navigate forward', 'step forward',
    'take me forward', 'return to next page', 'forward one page', 'history forward',
    'go forward a page', 'head forward', 'advance forward', 'move forward',
    'browser forward', 'go ahead a page', 'forward again'
  ],
  reload: [
    'reload', 'refresh', 'reload page', 'refresh this tab', 'reload the page',
    'refresh page', 'load page again', 'restart this page', 'refresh browser',
    'update this page', 'reload current tab', 'refresh current page', 'hit refresh',
    'do a reload', 'reload website', 'refresh site'
  ],
  new_tab: [
    'new tab', 'open a new tab', 'create new tab', 'open blank tab', 'start a new tab',
    'add tab', 'make a new tab', 'launch new tab', 'another tab',
    'give me a new tab', 'open fresh tab', 'create a browser tab', 'new browser tab',
    'tab new', 'open empty tab', 'plus tab'
  ],
  close_tab: [
    'close tab', 'close this tab', 'shut tab', 'close current tab', 'exit this tab',
    'remove this tab', 'dismiss tab', 'kill this tab', 'close the tab',
    'get rid of this tab', 'shut down this tab', 'close active tab', 'delete this tab',
    'end this tab', 'drop this tab', 'close browser tab'
  ],
  next_tab: [
    'next tab', 'switch to next tab', 'tab right', 'go to next tab', 'move to right tab',
    'cycle tab forward', 'next browser tab', 'open tab on the right', 'right tab',
    'forward tab', 'jump to next tab', 'select next tab', 'step right tab',
    'switch right tab', 'advance tab', 'tab ahead'
  ],
  prev_tab: [
    'previous tab', 'prev tab', 'last tab', 'tab left', 'switch to previous tab',
    'go to previous tab', 'move to left tab', 'cycle tab backward', 'left tab',
    'open tab on the left', 'jump to previous tab', 'select previous tab', 'step left tab',
    'switch left tab', 'back tab', 'earlier tab'
  ],
  open_url: [
    'go to youtube.com', 'open wikipedia.org', 'visit github.com', 'navigate to google.com',
    'open reddit.com', 'load bbc.com', 'browse to example.org', 'take me to amazon.com',
    'go to gmail.com', 'open stackoverflow.com', 'visit medium.com', 'navigate to openai.com',
    'load nytimes.com', 'go to arxiv.org', 'open coursera.org', 'visit linkedin.com'
  ],
  click: [
    'click login', 'click sign in', 'press submit button', 'click number 5', 'tap continue',
    'select settings', 'click the checkout button', 'hit play', 'press the menu icon',
    'click add to cart', 'choose dark mode', 'click on learn more', 'tap number 3',
    'click download pdf', 'select privacy policy', 'activate home link'
  ],
  type_text: [
    'type hello world', 'enter my email', 'type laptop into search box', 'write good morning',
    'input john doe', 'dictate testing one two three', 'type password123', 'enter street address',
    'write thank you in comment box', 'type artificial intelligence', 'enter phone number',
    'input feedback message', 'type username into login field', 'dictate meeting notes',
    'write a reply', 'enter verification code'
  ],
  search: [
    'search for running shoes', 'search artificial intelligence', 'look up weather',
    'google best laptops', 'find wireless headphones', 'search wikipedia for alan turing',
    'look up python tutorials', 'search news today', 'find coffee shops nearby',
    'google machine learning', 'search for winter jackets', 'look up train schedule',
    'find cheap flights', 'search recipes for pasta', 'google chrome extensions',
    'search for backpacks'
  ],
  submit: [
    'submit', 'submit form', 'press enter', 'send form', 'hit enter',
    'submit the form', 'confirm form', 'send this form', 'enter key',
    'complete submission', 'send it', 'submit search', 'hit return',
    'press return key', 'submit details', 'apply form'
  ],
  read_page: [
    'read page', 'read this page aloud', 'read article', 'start reading', 'speak page',
    'read aloud', 'read the text', 'narrate this page', 'read content to me',
    'voiceover page', 'read main article', 'speak the article', 'read out loud',
    'read this website', 'start reading page', 'tell me what the page says'
  ],
  stop_reading: [
    'stop reading', 'be quiet', 'mute speech', 'silence', 'stop speaking',
    'pause reading', 'cancel speech', 'shut up', 'end voiceover',
    'stop talking', 'hush', 'stop tts', 'cancel reading',
    'quiet please', 'turn off reading', 'stop narration'
  ],
  zoom_in: [
    'zoom in', 'make text bigger', 'increase zoom', 'enlarge page', 'magnify',
    'make font larger', 'zoom closer', 'scale up page', 'bigger text',
    'make everything bigger', 'increase magnification', 'zoom in a bit', 'larger view',
    'boost zoom', 'make page larger', 'bigger font size'
  ],
  zoom_out: [
    'zoom out', 'make text smaller', 'decrease zoom', 'shrink page', 'demagnify',
    'make font smaller', 'zoom further out', 'scale down page', 'smaller text',
    'make everything smaller', 'reduce magnification', 'zoom out a bit', 'smaller view',
    'lower zoom', 'make page smaller', 'smaller font size'
  ],
  help: [
    'help', 'what can I say', 'show commands', 'list commands', 'help me',
    'commands', 'open help', 'show cheat sheet', 'what commands work',
    'how do I use this', 'available commands', 'voice commands list', 'guide me',
    'show instructions', 'display help', 'what can you do'
  ],
  stop_listening: [
    'stop listening', 'turn off mic', 'pause listening', 'goodbye voicenav', 'mic off',
    'disable microphone', 'stop voice control', 'mute microphone', 'sleep',
    'quit listening', 'deactivate mic', 'stop recognition', 'stop hearing me',
    'turn microphone off', 'pause voice control', 'go to sleep'
  ],
  show_numbers: [
    'show numbers', 'number elements', 'show labels', 'display numbers', 'show hints',
    'put numbers on buttons', 'label links', 'turn on numbers', 'show numbered badges',
    'number all links', 'display element numbers', 'show click numbers', 'label elements',
    'show overlay numbers', 'turn on hints', 'highlight with numbers'
  ],
  hide_numbers: [
    'hide numbers', 'clear numbers', 'remove labels', 'close numbers', 'hide hints',
    'turn off numbers', 'remove numbered badges', 'clear overlays', 'hide labels',
    'remove element numbers', 'turn off hints', 'dismiss numbers', 'clear badges',
    'hide overlay numbers', 'erase numbers', 'stop showing numbers'
  ],
  focus: [
    'focus search box', 'focus email field', 'focus password', 'focus username input',
    'select search bar', 'put cursor in email', 'focus comment field', 'focus name box',
    'highlight input field', 'move cursor to search', 'focus phone input', 'focus address field',
    'focus the text box', 'activate search box', 'go to password field', 'focus zip code'
  ],
  go_to_section: [
    'go to the reviews section', 'jump to pricing', 'scroll to FAQ', 'skip to features section',
    'go to comments section', 'jump to specifications', 'scroll to contact section', 'skip to footer section',
    'go to the overview section', 'jump to documentation', 'scroll to testimonials', 'skip to details section',
    'go to the support section', 'jump to installation', 'scroll to summary section', 'skip to examples section'
  ],
  undo: [
    'undo', 'undo last scroll', 'undo navigation', 'undo that', 'revert last action',
    'undo my last move', 'cancel last scroll', 'take back that scroll', 'undo scroll',
    'go back to previous scroll', 'revert scroll', 'undo previous action', 'undo last step',
    'restore previous scroll', 'undo page jump', 'undo that scroll'
  ]
};

// Held-out test utterances (6 per intent * 25 intents = 150 utterances, never in train, with ASR noise)
const TEST_DATA = {
  scroll_down: [
    'scrol down', 'scroll down slightly', 'bring page down', 'scroll downward',
    'move screen down', 'downward scroll'
  ],
  scroll_up: [
    'scrol up', 'scroll up slightly', 'bring page up', 'scroll upward',
    'move screen up', 'upward scroll'
  ],
  scroll_top: [
    'go straight to top', 'all the way to top', 'scroll top now',
    'jump back to start of page', 'up to the top', 'topmost part'
  ],
  scroll_bottom: [
    'go straight to bottom', 'all the way to end', 'scroll bottom now',
    'jump down to footer', 'down to the bottom', 'very bottom of page'
  ],
  go_back: [
    'bak page', 'return back', 'step backward', 'go back one step',
    'take me to previous page', 'back please'
  ],
  go_forward: [
    'forwrd page', 'step ahead', 'go forward one step', 'advance one page',
    'take me to next page in history', 'forward please'
  ],
  reload: [
    're load page', 'refresh screen', 'reload tab again', 'freshen this page',
    'do refresh', 'reload now'
  ],
  new_tab: [
    'open brand new tab', 'start fresh tab', 'nu tab', 'add a new tab',
    'create blank tab', 'one more tab'
  ],
  close_tab: [
    'klose tab', 'shut this tab now', 'close active browser tab', 'remove current tab',
    'exit current tab', 'close tab please'
  ],
  next_tab: [
    'switch to tab on right', 'move one tab right', 'nex tab', 'go right tab',
    'jump next tab', 'tab to the right'
  ],
  prev_tab: [
    'switch to tab on left', 'move one tab left', 'previus tab', 'go left tab',
    'jump prev tab', 'tab to the left'
  ],
  open_url: [
    'go to cnn.com', 'open hackernews.org', 'visit mozilla.org', 'navigate to docs.python.org',
    'browse to yahoo.com', 'load spotify.com'
  ],
  click: [
    'clik register', 'tap sign out', 'press number 8', 'click the pricing button',
    'choose read more', 'click download'
  ],
  type_text: [
    'type machine learning', 'enter alice@example.com', 'write hello there',
    'type blue sneakers into search', 'dictate project report', 'input my city'
  ],
  search: [
    'serch for running shoes', 'find mechanical keyboards', 'look up neural networks',
    'google weather forecast', 'search for headphones', 'find javascript docs'
  ],
  submit: [
    'submt form', 'press enter key', 'send the form now', 'submit my request',
    'hit enter button', 'submit now'
  ],
  read_page: [
    'reed page aloud', 'read whole article', 'speak this page to me',
    'start reading aloud', 'narrate article', 'read text on page'
  ],
  stop_reading: [
    'stop reedng', 'quiet now', 'mute voice', 'stop the speech',
    'silence reading', 'pause tts'
  ],
  zoom_in: [
    'zom in', 'make view larger', 'increase text size', 'zoom in closer',
    'bigger page please', 'enlarge text'
  ],
  zoom_out: [
    'zom out', 'make view smaller', 'decrease text size', 'zoom out more',
    'smaller page please', 'shrink text'
  ],
  help: [
    'halp', 'show available commands', 'list what i can say', 'open command guide',
    'need help', 'what commands are there'
  ],
  stop_listening: [
    'stop listning', 'turn microphone off now', 'pause mic', 'disable voice',
    'stop voice listening', 'mic sleep'
  ],
  show_numbers: [
    'show numbrs', 'display click labels', 'number every button', 'put badges on links',
    'turn numbers on', 'show badge numbers'
  ],
  hide_numbers: [
    'hide numbrs', 'clear click labels', 'remove all badges', 'turn numbers off',
    'hide badge numbers', 'clear number hints'
  ],
  focus: [
    'focus on search box', 'focus on email input', 'put focus on password field',
    'focus billing address', 'focus query box', 'select username input'
  ],
  go_to_section: [
    'jump to the reviews section', 'skip to pricing section', 'go to troubleshooting section',
    'scroll to the changelog section', 'jump to the footer section', 'skip to overview'
  ],
  undo: [
    'undo last change', 'revert that scroll', 'undo scroll down',
    'undo my scroll', 'revert last navigation', 'undo please'
  ]
};

function flatten(map) {
  const rows = [];
  for (const [intent, utterances] of Object.entries(map)) {
    for (const text of utterances) {
      rows.push({ text, intent });
    }
  }
  return rows;
}

const trainRows = flatten(TRAIN_DATA);
const testRows = flatten(TEST_DATA);

// Verify zero train/test overlap
const trainSet = new Set(trainRows.map((r) => r.text.toLowerCase().trim()));
for (const row of testRows) {
  if (trainSet.has(row.text.toLowerCase().trim())) {
    throw new Error(`Train/test leakage detected: "${row.text}"`);
  }
}

fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'data', 'commands_train.json'), JSON.stringify(trainRows, null, 2));
fs.writeFileSync(path.join(ROOT, 'data', 'commands_test.json'), JSON.stringify(testRows, null, 2));

console.log(`Wrote ${trainRows.length} training utterances and ${testRows.length} held-out test utterances (0 overlap).`);
