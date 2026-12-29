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
// Second batch (26 Dec): "Teach it back". Translated as its own call, so earlier replies stay cached.
const SRC2 = {
  teach: ['Now you teach it', 'ಈಗ ನೀವು ಕಲಿಸಿ'],
  teachIntro: ['Explain this page as if you are teaching your child, in your own words.', 'ನಿಮ್ಮ ಮಗುವಿಗೆ ಕಲಿಸುವಂತೆ ಈ ಪುಟವನ್ನು ನಿಮ್ಮ ಮಾತಿನಲ್ಲೇ ವಿವರಿಸಿ.'],
  covered: ['Explained', 'ವಿವರಿಸಿದ್ದೀರಿ'],
  partly: ['Partly', 'ಸ್ವಲ್ಪ ಮಾತ್ರ'],
  missing: ['Not yet', 'ಇನ್ನೂ ಹೇಳಿಲ್ಲ'],
  wrongPoint: ['Check again', 'ಮತ್ತೆ ನೋಡಿ'],
  tryAgain: ['Try again', 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ'],
  yourTeaching: ['Your teaching', 'ನಿಮ್ಮ ಕಲಿಸುವಿಕೆ'],
  teachScore: ['You explained 3 of 4 points', 'ನೀವು ${n} ರಲ್ಲಿ ${c} ಅಂಶ ವಿವರಿಸಿದ್ದೀರಿ'],
  tooShort: ['Say a little more, as if teaching your child.', 'ಇನ್ನೂ ಸ್ವಲ್ಪ ಹೇಳಿ, ಮಗುವಿಗೆ ಕಲಿಸುವಂತೆ.'],
};
// Third batch (28 Dec): onboarding and the profile. Kannada is translated too (null here), not hand-written.
// The app's name is never sent to Translate: "Saathi" came back as ಸತಿ (wife) and சாதி (caste).
const SRC3 = {
  welcome: ['Welcome', null],
  welcomeSub: ["Your child's homework, explained to you, in your language.", null],
  pickLang: ['Which language do you speak at home?', null],
  youAre: ['What does your child call you?', null],
  yourName: ['Your name (you can leave it empty)', null],
  childName: ["Your child's name", null],
  childClass: ['Which class is your child in?', null],
  board: ['Which school board?', null],
  addAnother: ['Add another child', null],
  next: ['Next', null],
  back: ['Back', null],
  done: ['Done', null],
  ready: ['All set', null],
  tour1: ["Take a photo of your child's homework. It is explained to you in your language and read aloud.", null],
  tour2: ["Check your child's answers. A hint for each mistake, never the answer.", null],
  tour3: ['Say what the teacher said. The dates are kept, and you get a reminder on time.', null],
  startNow: ['Start with a photo', null],
  trySample: ['Try a sample page first', null],
  profile: ['Your profile', null],
  deleteAll: ['Delete all my data on this phone', null],
  deleteSure: ['This deletes every diary, word and setting on this phone. Delete?', null],
  other: ['Other', null],
};
// Fourth batch (29 Dec): the longer onboarding (optional subjects, where the data goes).
const SRC4 = {
  hardSubjects: ['Which subjects does your child find hard? (you can skip this)', null],
  dataTitle: ['Your data', null],
  dataNote: ["Your diary, your child's name and class stay on this phone. Photos and voice go to Sarvam AI only to read, explain and speak; photos are not kept, only the text results. No account is needed.", null],
};
const NUMS = { streak: { 3: 'n' }, ofRight: { 4: 'r', 7: 'n' }, teachScore: { 3: 'c', 4: 'n' } };

// Not sent to Translate: a greeting is a custom, not a sentence ("Hello" comes back as "हैलो"), and the
// ask hint is a code-mixed example in Latin letters, the way parents really type.
const HELLO = { 'en-IN': 'Hello', 'kn-IN': 'ನಮಸ್ಕಾರ', 'hi-IN': 'नमस्ते', 'ta-IN': 'வணக்கம்', 'te-IN': 'నమస్కారం', 'ml-IN': 'നമസ്കാരം', 'mr-IN': 'नमस्कार', 'bn-IN': 'নমস্কার', 'gu-IN': 'નમસ્તે', 'pa-IN': 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', 'od-IN': 'ନମସ୍କାର' };
const EXAMPLE = { 'en-IN': 'what is a fraction?', 'kn-IN': 'ee fraction andre enu?', 'hi-IN': 'yeh fraction kya hai?', 'ta-IN': 'indha fraction na enna?', 'te-IN': 'ee fraction ante enti?', 'ml-IN': 'ee fraction enthaanu?', 'mr-IN': 'ha fraction mhanje kay?', 'bn-IN': 'ei fraction mane ki?', 'gu-IN': 'aa fraction etle shu?', 'pa-IN': 'eh fraction ki hai?', 'od-IN': 'ei fraction mane kana?' };

// Kept by hand, never sent to Translate: two labels added before this batch existed (restored 29 Dec after a
// re-run dropped them), and what a child calls a parent or grandparent (mother, father, grandmother, grandfather).
const FIXED = {"note": {"kn-IN": "ಶಾಲೆಯ ಸೂಚನೆ", "hi-IN": "स्कूल की सूचना", "ta-IN": "பள்ளி குறிப்பு", "te-IN": "స్కూల్ సూచన", "ml-IN": "സ്കൂൾ അറിയിപ്പ്", "mr-IN": "शाळेची सूचना", "bn-IN": "স্কুলের নোট", "gu-IN": "શાળાની સૂચના", "pa-IN": "ਸਕੂਲ ਦੀ ਸੂਚਨਾ", "od-IN": "ସ୍କୁଲ ସୂଚନା", "en-IN": "School note"}, "toTeacher": {"kn-IN": "ಶಿಕ್ಷಕರಿಗೆ ಬರೆಯಿರಿ", "hi-IN": "शिक्षक को लिखें", "ta-IN": "ஆசிரியருக்கு எழுதுங்கள்", "te-IN": "ఉపాధ్యాయులకు వ్రాయండి", "ml-IN": "അധ്യാപകർക്ക് എഴുതുക", "mr-IN": "शिक्षकांना लिहा", "bn-IN": "শিক্ষককে লিখুন", "gu-IN": "શિક્ષકને લખો", "pa-IN": "ਅਧਿਆਪਕ ਨੂੰ ਲਿਖੋ", "od-IN": "ଶିକ୍ଷକଙ୍କୁ ଲେଖନ୍ତୁ", "en-IN": "Write to the teacher"}};
const KIN = {"kn-IN": ["ಅಮ್ಮ", "ಅಪ್ಪ", "ಅಜ್ಜಿ", "ಅಜ್ಜ"], "hi-IN": ["माँ", "पापा", "दादी", "दादा"], "ta-IN": ["அம்மா", "அப்பா", "பாட்டி", "தாத்தா"], "te-IN": ["అమ్మ", "నాన్న", "అమ్మమ్మ", "తాతయ్య"], "ml-IN": ["അമ്മ", "അച്ഛൻ", "അമ്മൂമ്മ", "അപ്പൂപ്പൻ"], "mr-IN": ["आई", "बाबा", "आजी", "आजोबा"], "bn-IN": ["মা", "বাবা", "ঠাকুমা", "দাদু"], "gu-IN": ["મમ્મી", "પપ્પા", "દાદી", "દાદા"], "pa-IN": ["ਮੰਮੀ", "ਪਾਪਾ", "ਦਾਦੀ", "ਦਾਦਾ"], "od-IN": ["ମା", "ବାପା", "ଜେଜେମା", "ଜେଜେବାପା"], "en-IN": ["Mom", "Dad", "Grandma", "Grandpa"]};

const SRC5 = {
  openCamera: ['Open camera', null],
  pickGallery: ['Or choose a photo from the gallery or WhatsApp', null],
  retake: ['Take another photo', null],
  unreadable: ["I couldn't read enough on this photo. Take it again in good light, with the whole page flat in the frame.", null],
  offline: ['No internet right now. Your diary still opens; try this again when you are back online.', null],
  notHomework: ["This doesn't look like a homework page. For the best help, take a photo of a textbook page or worksheet.", null],
  askAbout: ['Ask about', null],
  anySchoolwork: ['Any schoolwork', null],
  askGeneral: ['Ask anything about schoolwork. For a page, take a photo or pick it above.', null],
  listening: ['Listening', null],
};
const SRC6 = {
  bRight: ['Right', null],
  bWrong: ['Wrong', null],
  bUnsure: ['Not sure', null],
  bLook: ['Please check this one yourself', null],
  askChildQ: ['Ask about this question', null],
  checkedOne: ['Each answer was read from the handwriting and checked.', null],
  noWritten: ['No written answers on this photo. Take a photo of the answer page.', null],
  playingAgain: ['Playing. Tap to hear again', null],
  twoThings: ['Two things to ask this week', null],
  working: ['Working', null],
};
const BATCHES = [SRC, SRC2, SRC3, SRC4, SRC5, SRC6];
const keys = BATCHES.flatMap((b) => Object.keys(b));
const ALL = Object.assign({}, ...BATCHES);
const inputOf = (b) => Object.keys(b).map((k, i) => `${i + 1}. ${b[k][0]}`).join('\n');
const input = inputOf(SRC);
const RAW = new URL('./i18n-sarvam.json', import.meta.url).pathname;
const raw = existsSync(RAW) && !process.argv.includes('--fresh') ? JSON.parse(readFileSync(RAW, 'utf8')) : {};

// native digits (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam) -> 0-9
const ascii = (s) => s.replace(/[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/g, (c) => String(c.charCodeAt(0) & 0xf));
// Lines come back numbered, after an optional preamble ("Translation:"); sometimes without numbers at all,
// then they are taken in order only if the count matches exactly. A closing full stop or danda is dropped
// from labels; the two real sentences keep theirs. Odia replies write the danda as ' |'.
const KEEP_STOP = new Set(['unsure', 'right', 'teachIntro', 'tooShort', 'welcomeSub', 'tour1', 'tour2', 'tour3', 'deleteSure', 'pickLang', 'youAre', 'childClass', 'board', 'hardSubjects', 'dataNote', 'unreadable', 'offline', 'notHomework', 'askGeneral', 'checkedOne', 'noWritten']);
function parse(text, n, bkeys) {
  const all = ascii(text).replace(/ \|/g, '।').split('\n').map((l) => l.trim()).filter(Boolean);
  let out = [];
  for (const line of all) {
    const m = /^(\d+)\s*[.)।]\s*(.+)$/.exec(line);
    if (m) out[Number(m[1]) - 1] = m[2];
  }
  if (!out.length && all.length === n) out = all;
  return out.map((v, i) => (KEEP_STOP.has(bkeys[i]) ? v : v.replace(/\s*[.।|]$/, '')));
}

let sent = 0;
const table = { 'kn-IN': Object.fromEntries(keys.filter((k) => ALL[k][1] !== null).map((k) => [k, ALL[k][1]])) };
for (const lang of ['kn-IN', ...LANGS]) {
  table[lang] ||= {};
  for (const [bi, b] of BATCHES.entries()) {
    if (lang === 'kn-IN' && Object.values(b)[0][1] !== null) continue; // hand-reviewed Kannada
    const rk = bi ? `${lang}#${bi + 1}` : lang; // first batch keeps its old cache key
    const bin = inputOf(b), bkeys = Object.keys(b);
    if (!raw[rk]) { raw[rk] = await translate(bin, lang, 'en-IN'); sent += bin.length; writeFileSync(RAW, JSON.stringify(raw, null, 2) + '\n'); }
    const lines = parse(raw[rk], bkeys.length, bkeys);
    const got = bkeys.filter((_, i) => lines[i]).length;
    if (got !== bkeys.length || lines.length !== bkeys.length) throw new Error(`${lang} batch ${bi + 1}: parsed ${got} of ${bkeys.length} lines:\n${raw[rk]}`);
    bkeys.forEach((k, i) => {
      let v = lines[i];
      for (const [num, arg] of Object.entries(NUMS[k] || {})) {
        if (v.split(num).length !== 2) throw new Error(`${lang}.${k}: expected the number ${num} once in "${v}"`);
        v = v.replace(num, '${' + arg + '}');
      }
      table[lang][k] = v;
    });
  }
}

// English is a language too: its table is the English source itself (numbers become the same arguments).
table['en-IN'] = Object.fromEntries(keys.map((k) => {
  let v = ALL[k][0];
  for (const [num, arg] of Object.entries(NUMS[k] || {})) v = v.replace(num, '${' + arg + '}');
  return [k, KEEP_STOP.has(k) ? v : v.replace(/\.$/, '')];
}));

const q = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const ARGS = { streak: 'n', ofRight: 'r, n', teachScore: 'c, n' };
const val = (k, v) => (NUMS[k] ? `(${ARGS[k]}) => \`${v.replace(/`/g, '\\`')}\`` : q(v));
const body = Object.entries(table).map(([lang, t]) => {
  const rows = [`hello: ${q(HELLO[lang])}`, ...keys.map((k) => `${k}: ${val(k, t[k])}`), ...Object.keys(FIXED).map((k) => `${k}: ${q(FIXED[k][lang])}`), `kin: [${KIN[lang].map(q).join(', ')}]`, `askExample: ${q(`${t.eg}: “${EXAMPLE[lang]}”`)}`];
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
console.log(`public/i18n.js: ${keys.length + 2} strings x ${Object.keys(table).length} languages. Sent to Sarvam Translate this run: ${sent} characters.`);
