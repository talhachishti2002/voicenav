/**
 * Urdu (ur-PK) & Roman-Urdu command normalization mapper.
 * Translates common Urdu voice navigation phrases into canonical English commands
 * before passing them to the NLU pipeline.
 */

const URDU_EXACT_MAP = {
  'نیچے جاؤ': 'scroll down',
  'نیچے سکرول کریں': 'scroll down',
  'اوپر جاؤ': 'scroll up',
  'اوپر سکرول کریں': 'scroll up',
  'سب سے اوپر جاؤ': 'scroll to top',
  'سب سے نیچے جاؤ': 'scroll to bottom',
  'واپس جاؤ': 'go back',
  'پیچھے جاؤ': 'go back',
  'آگے جاؤ': 'go forward',
  'تازہ کریں': 'reload page',
  'ری لوڈ کریں': 'reload page',
  'نیا ٹیب': 'new tab',
  'ٹیب بند کریں': 'close tab',
  'اگلا ٹیب': 'next tab',
  'پچھلا ٹیب': 'previous tab',
  'پڑھو': 'read page',
  'صفحہ پڑھو': 'read page',
  'پڑھنا بند کرو': 'stop reading',
  'خاموش': 'stop reading',
  'بڑا کرو': 'zoom in',
  'زوم ان': 'zoom in',
  'چھوٹا کرو': 'zoom out',
  'زوم آؤٹ': 'zoom out',
  'مدد': 'help',
  'نمبر دکھاؤ': 'show numbers',
  'نمبر چھپاؤ': 'hide numbers',
  'سننا بند کرو': 'stop listening',
  'مائیک بند کرو': 'stop listening',
  'واپس کرو': 'undo',
  'انڈو': 'undo',
  'neeche jao': 'scroll down',
  'oopar jao': 'scroll up',
  'wapas jao': 'go back',
  'aage jao': 'go forward',
  'naya tab': 'new tab',
  'tab band karo': 'close tab',
  'madad': 'help',
  'number dikhao': 'show numbers',
  'number chupao': 'hide numbers'
};

export function mapUrduCommand(text) {
  if (!text || typeof text !== 'string') return text;
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  if (Object.hasOwn(URDU_EXACT_MAP, trimmed)) {
    return URDU_EXACT_MAP[trimmed];
  }
  if (Object.hasOwn(URDU_EXACT_MAP, lower)) {
    return URDU_EXACT_MAP[lower];
  }

  // Prefix patterns for parameterized commands
  const searchUr = trimmed.match(/^(?:تلاش کریں|سرچ کریں|ڈھونڈو)\s+(.+)$/);
  if (searchUr) return `search for ${searchUr[1].trim()}`;

  const clickUr = trimmed.match(/^(?:کلک کریں|کلک کرو|دباؤ)\s+(.+)$/);
  if (clickUr) return `click ${clickUr[1].trim()}`;

  const typeUr = trimmed.match(/^(?:لکھو|ٹائپ کریں)\s+(.+)$/);
  if (typeUr) return `type ${typeUr[1].trim()}`;

  const openUr = trimmed.match(/^(?:کھولو|جاؤ)\s+(.+)$/);
  if (openUr) return `go to ${openUr[1].trim()}`;

  return text;
}
