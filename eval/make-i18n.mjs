// One-off: build public/i18n.js, the interface's own words in all 10 languages, with Sarvam Translate.
// The Kannada strings were reviewed by hand and are kept exactly as they are; the other 9 languages are
// translated from the English source below, one batched call per language (numbered lines, parsed back,
// count checked). Raw replies are saved in eval/i18n-sarvam.json, so a re-run reuses them unless --fresh.
// Run: node eval/make-i18n.mjs [--fresh]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { translate, loadEnv } from '../src/sarvam.js';
loadEnv();

const LANGS = ['hi-IN', 'ta-IN', 'te-IN', 'ml-IN', 'mr-IN', 'bn-IN', 'gu-IN', 'pa-IN', 'od-IN'];

// key -> [English source, reviewed Kannada]. Numbers in a source line become function arguments:
// 'streak' has n = 3; 'ofRight' has r = 4 and n = 7.
const SRC = {
  snap: ["Take a photo of today's homework", 'ಇಂದಿನ ಹೋಮ್‌ವರ್ಕ್ ಫೋಟೋ ತೆಗೆಯಿರಿ'],
  check: ['Check answers', 'ಉತ್ತರ ಪರಿಶೀಲಿಸಿ'],
  ask: ['Ask a question', 'ಪ್ರಶ್ನೆ ಕೇಳಿ'],
  revision: ['Before the test', 'ಪರೀಕ್ಷೆಗೆ ಮುನ್ನ'],
  summary: ["This week's summary", 'ಈ ವಾರದ ಸಾರಾಂಶ'],
  stepReading: ['Reading the page', 'ಪುಟ ಓದುತ್ತಿದೆ'],
  stepMatching: ['Matching questions and answers', 'ಪ್ರಶ್ನೆ–ಉತ್ತರ ಜೋಡಿಸುತ್ತಿದೆ'],
  stepJudging: ['Checking right and wrong', 'ಸರಿ/ತಪ್ಪು ನೋಡುತ್ತಿದೆ'],
  stepExplaining: ['Explaining it for you', 'ನಿಮಗಾಗಿ ವಿವರಿಸುತ್ತಿದೆ'],
  stepVoicing: ['Getting the voice ready', 'ಧ್ವನಿ ಸಿದ್ಧವಾಗುತ್ತಿದೆ'],
  askPage: ['Ask about this page', 'ಈ ಪುಟದ ಬಗ್ಗೆ ಕೇಳಿ'],
  eg: ['For example', 'ಉದಾ'],
  today: ['Today', 'ಇಂದು'],
  streak: ['3 days this week', 'ಈ ವಾರ ${n} ದಿನ'],
  ofRight: ['4 correct out of 7', '${n} ರಲ್ಲಿ ${r} ಸರಿ'],
  noAnswers: ['No answers found', 'ಉತ್ತರಗಳು ಕಾಣಲಿಲ್ಲ'],
  unsure: ['Not sure. Please check this one yourself.', 'ಖಚಿತವಿಲ್ಲ. ನೀವೇ ಒಮ್ಮೆ ನೋಡಿ'],
  weak: ['Needs practice', 'ಅಭ್ಯಾಸ ಬೇಕಾದದ್ದು'],
  words: ['My words', 'ನನ್ನ ಪದಗಳು'],
  right: ['Correct!', 'ಸರಿ!'],
};
const NUMS = { streak: { 3: 'n' }, ofRight: { 4: 'r', 7: 'n' } };

// Not sent to Translate: a greeting is a custom, not a sentence ("Hello" comes back as "हैलो"), and the
// ask hint is a code-mixed example in Latin letters, the way parents really type.
const HELLO = { 'kn-IN': 'ನಮಸ್ಕಾರ', 'hi-IN': 'नमस्ते', 'ta-IN': 'வணக்கம்', 'te-IN': 'నమస్కారం', 'ml-IN': 'നമസ്കാരം', 'mr-IN': 'नमस्कार', 'bn-IN': 'নমস্কার', 'gu-IN': 'નમસ્તે', 'pa-IN': 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', 'od-IN': 'ନମସ୍କାର' };
const EXAMPLE = { 'kn-IN': 'ee fraction andre enu?', 'hi-IN': 'yeh fraction kya hai?', 'ta-IN': 'indha fraction na enna?', 'te-IN': 'ee fraction ante enti?', 'ml-IN': 'ee fraction enthaanu?', 'mr-IN': 'ha fraction mhanje kay?', 'bn-IN': 'ei fraction mane ki?', 'gu-IN': 'aa fraction etle shu?', 'pa-IN': 'eh fraction ki hai?', 'od-IN': 'ei fraction mane kana?' };

const keys = Object.keys(SRC);
const input = keys.map((k, i) => `${i + 1}. ${SRC[k][0]}`).join('\n');
const RAW = new URL('./i18n-sarvam.json', import.meta.url).pathname;
const raw = existsSync(RAW) && !process.argv.includes('--fresh') ? JSON.parse(readFileSync(RAW, 'utf8')) : {};

// native digits (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam) -> 0-9
const ascii = (s) => s.replace(/[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/g, (c) => String(c.charCodeAt(0) & 0xf));
// Lines come back numbered, after an optional preamble ("Translation:"); sometimes without numbers at all,
// then they are taken in order only if the count matches exactly. A closing full stop or danda is dropped
// from labels; the two real sentences keep theirs. Odia replies write the danda as ' |'.
const KEEP_STOP = new Set(['unsure', 'right']);
function parse(text, n) {
  const all = ascii(text).replace(/ \|/g, '।').split('\n').map((l) => l.trim()).filter(Boolean);
  let out = [];
  for (const line of all) {
    const m = /^(\d+)\s*[.)।]\s*(.+)$/.exec(line);
    if (m) out[Number(m[1]) - 1] = m[2];
  }
  if (!out.length && all.length === n) out = all;
  return out.map((v, i) => (KEEP_STOP.has(Object.keys(SRC)[i]) ? v : v.replace(/\s*[.।|]$/, '')));
}

let sent = 0;
const table = { 'kn-IN': Object.fromEntries(keys.map((k) => [k, SRC[k][1]])) };
for (const lang of LANGS) {
  if (raw[lang]) continue;
  raw[lang] = await translate(input, lang, 'en-IN'); sent += input.length;
  writeFileSync(RAW, JSON.stringify(raw, null, 2) + '\n'); // saved at once: a parse problem never costs a second call
}
for (const lang of LANGS) {
  const lines = parse(raw[lang], keys.length);
  const got = keys.filter((_, i) => lines[i]).length;
  if (got !== keys.length || lines.length !== keys.length) throw new Error(`${lang}: parsed ${got} of ${keys.length} lines:\n${raw[lang]}`);
  table[lang] = {};
  keys.forEach((k, i) => {
    let v = lines[i];
    for (const [num, arg] of Object.entries(NUMS[k] || {})) {
      if (v.split(num).length !== 2) throw new Error(`${lang}.${k}: expected the number ${num} once in "${v}"`);
      v = v.replace(num, '${' + arg + '}');
    }
    table[lang][k] = v;
  });
}

const q = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const val = (k, v) => (NUMS[k] ? `(${k === 'ofRight' ? 'r, n' : 'n'}) => \`${v.replace(/`/g, '\\`')}\`` : q(v));
const body = Object.entries(table).map(([lang, t]) => {
  const rows = [`hello: ${q(HELLO[lang])}`, ...keys.map((k) => `${k}: ${val(k, t[k])}`), `askExample: ${q(`${t.eg}: “${EXAMPLE[lang]}”`)}`];
  return `  '${lang}': {\n${rows.map((r) => '    ' + r + ',').join('\n')}\n  },`;
}).join('\n');

writeFileSync(new URL('../public/i18n.js', import.meta.url).pathname, `// The interface's own words, per language. Generated by eval/make-i18n.mjs (Sarvam Translate,
// sarvam-translate:v1, from English); Kannada was reviewed by hand. Edit the generator, not this file.
export const I18N = {
${body}
};
export const LANG_CODES = Object.keys(I18N);
export const strings = (lang) => I18N[lang] || I18N['kn-IN'];
// <html lang>: BCP 47 uses "or" for Odia
export const htmlLang = (lang) => (lang === 'od-IN' ? 'or' : String(lang).split('-')[0]);
`);
console.log(`public/i18n.js: ${keys.length + 2} strings x ${Object.keys(table).length} languages. Sent to Sarvam Translate this run: ${sent} characters (${input.length} per language).`);
