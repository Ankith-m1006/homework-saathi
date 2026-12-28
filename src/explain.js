// Feature 1: snap and understand. Photo -> Sarvam Vision (classify + parse) -> Sarvam 105B explains the idea
// TO THE PARENT in their language -> transliteration for school words -> Bulbul reads it aloud.
import * as sarvam from './sarvam.js';

export const LANGS = {
  'kn-IN': 'Kannada', 'hi-IN': 'Hindi', 'ta-IN': 'Tamil', 'te-IN': 'Telugu', 'ml-IN': 'Malayalam', 'mr-IN': 'Marathi',
  'bn-IN': 'Bengali', 'gu-IN': 'Gujarati', 'pa-IN': 'Punjabi', 'od-IN': 'Odia', 'en-IN': 'English',
};

// The Unicode block of each language's script. A live check of all 10 languages (eval/languages.mjs) found Telugu
// explained entirely in English and Marathi with an empty "spoken" text, so the spoken text is now checked.
export const SCRIPT = {
  'kn-IN': [0x0c80, 0x0cff], 'hi-IN': [0x0900, 0x097f], 'mr-IN': [0x0900, 0x097f], 'ta-IN': [0x0b80, 0x0bff],
  'te-IN': [0x0c00, 0x0c7f], 'ml-IN': [0x0d00, 0x0d7f], 'bn-IN': [0x0980, 0x09ff], 'gu-IN': [0x0a80, 0x0aff],
  'pa-IN': [0x0a00, 0x0a7f], 'od-IN': [0x0b00, 0x0b7f],
};

// Which language a page is written in, from Sarvam Vision's first read. A Kannada- or Hindi-medium page read with
// language en-IN comes back garbled but still in its own script ("ಸಸ್ಯಗಳು" -> "ಸನ್ಸ್ಗರು"); read with kn-IN it is
// word-perfect (eval/vis-lang.mjs). Hindi and Marathi share a script: the parent's own language wins.
export function pageLanguage(text, parentLang = 'kn-IN') {
  const order = [parentLang, ...Object.keys(SCRIPT).filter((l) => l !== parentLang && l !== 'mr-IN')];
  for (const l of order) if (SCRIPT[l] && scriptShare(text, l) >= 0.4) return l;
  return 'en-IN';
}

// Share of letters in the language's own script (English school words inside the sentence are allowed).
export function scriptShare(text, lang) {
  const r = SCRIPT[lang];
  if (!r) return 1;
  let inS = 0, letters = 0;
  for (const ch of String(text || '')) {
    if (!/\p{L}|\p{M}/u.test(ch)) continue;
    letters++;
    const c = ch.codePointAt(0);
    if (c >= r[0] && c <= r[1]) inS++;
  }
  return letters ? inS / letters : 0;
}

export function speaksLanguage(data, lang) {
  const spoken = String(data?.spoken || '');
  return spoken.trim().length >= 40 && scriptShare(spoken, lang) >= 0.5;
}

export const EXPLAIN_SCHEMA = {
  name: 'explanation',
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['subject', 'topic_en', 'topic_local', 'glance', 'spoken', 'ask_child', 'terms'],
    properties: {
      subject: { type: 'string', enum: ['Maths', 'EVS', 'Science', 'English', 'Social', 'Language', 'Other'] },
      topic_en: { type: 'string' },
      topic_local: { type: 'string' },
      glance: { type: 'array', items: { type: 'string' } },
      spoken: { type: 'string' },
      ask_child: {
        type: 'object', additionalProperties: false, required: ['local', 'en'],
        properties: { local: { type: 'string' }, en: { type: 'string' } },
      },
      terms: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['en', 'script', 'meaning_local'],
          properties: { en: { type: 'string' }, script: { type: 'string' }, meaning_local: { type: 'string' } },
        },
      },
    },
  },
};

export function explainPrompt(pageText, kind, lang, grade = null, board = null, pageLang = 'en-IN') {
  const L = LANGS[lang] || 'Kannada';
  const medium = pageLang !== 'en-IN' ? `\n- This page is written in ${LANGS[pageLang]}, not English (${LANGS[pageLang]}-medium or a ${LANGS[pageLang]} lesson). Explain it the same way; terms are the harder ${LANGS[pageLang]} or English words on it, with script as written on the page.` : '';
  const forClass = medium + (grade ? `\n- The child is in Class ${grade}. Pitch the explanation and the question for the child at that class: simple words for the early classes, a little more for the later ones.` : '') + (board ? `\n- The school follows the ${board} syllabus; use the terms that syllabus uses.` : '');
  return [
    {
      role: 'system',
      content: `You help a parent who is more at home in ${L} than English guide their child's English-medium homework.
You explain TO THE PARENT, so they can teach the child. You never just hand over the answers to the questions.
Rules:
- Use ONLY what is on the page below. If the page is unclear, say so plainly.
- Write in simple, spoken ${L}, the way a friendly neighbour who is a teacher would talk. Short sentences.
- Keep English school words in English inside the ${L} sentence when parents usually hear them that way.
- Every field must be about THIS page's own topic. Read the page first; do not assume a subject.
- glance: exactly 3 short lines, all in ${L}: (1) what this page is about, (2) the one main idea in plain words, (3) how the parent can tell the child has understood. Do not write the words "key idea".
- spoken: 3 to 5 ${L} sentences (under 600 characters) to be read aloud. No lists, no symbols that sound odd when read.
- ask_child: ONE open guiding question the parent can ask the child about THIS page's topic, using a real thing at home that fits it (for shapes a box or a die, for money coins, for water a cup, for plants a pot). It must need the child to think or count, not a yes/no answer, and must not give away a homework answer. Give it in ${L} and in English.
- terms: up to 6 DIFFERENT English school words from the page a parent might not know (no repeats). script: how the English word sounds, written in ${L} script (a sound-alike spelling, not a translation). meaning_local: a short ${L} meaning.
- topic_local: the topic name in ${L}. topic_en: the topic in English.${forClass}`,
    },
    { role: 'user', content: `This photo was sorted as: ${kind}.\n\nPage text (read by OCR):\n"""\n${pageText.slice(0, 12000)}\n"""` },
  ];
}

// stage(name) lets the caller show progress: reading, sorting, explaining, voicing.
export async function explainPage(image, { mime = 'image/jpeg', lang = 'kn-IN', grade = null, board = null, stage = () => {} } = {}) {
  const t0 = Date.now();
  const timings = {};
  const mark = (k) => { timings[k] = Date.now() - t0; };

  stage('reading');
  let [parsed, sorted] = await Promise.all([
    sarvam.visionParse(image, { mime, filename: mime.includes('png') ? 'page.png' : 'page.jpg', contentType: 'mixed' }),
    sarvam.visionClassify(image, { mime, filename: mime.includes('png') ? 'page.png' : 'page.jpg' }).catch((e) => ({ error: e.message })),
  ]);
  const kind = pickKind(sorted.raw) || 'worksheet';
  const sortedBy = sorted.raw?.result ? { type: sorted.raw.result.type, confidence: sorted.raw.result.confidence, reasoning: sorted.raw.result.reasoning } : null;
  // A blurry or empty photo: say so, never explain a guess (and never cache it, so a retake is fresh).
  const pageLang = pageLanguage(parsed.markdown, lang);
  if (pageLang !== 'en-IN') parsed = await sarvam.visionParse(image, { mime, filename: mime.includes('png') ? 'page.png' : 'page.jpg', contentType: 'mixed', language: pageLang });
  mark('vision');
  const readWords = (String(parsed.markdown).match(/[\p{L}\p{N}]{2,}/gu) || []).length;
  if (readWords < 6) return { unreadable: true, kind, readWords, timings };
  // The child's own answers, snapped with the main button: the app sends it to "Check answers" instead.
  if (kind === 'answer_sheet') return { redirect: 'check', kind, timings };

  stage('explaining');
  // Grounding check: the school words must come from the page. A live run on an EVS page once came back as
  // "Maths, Fractions" (the model anchored on an example); if no word is on the page, generate again.
  let data, usage;
  for (let attempt = 0; attempt < 2; attempt++) {
    ({ data, usage } = await sarvam.chat({ messages: explainPrompt(parsed.markdown, kind, lang, grade, board, pageLang), schema: EXPLAIN_SCHEMA, maxTokens: 4000, temperature: attempt ? 0 : 0.2 }));
    const ok = grounded(data, parsed.markdown), says = speaksLanguage(data, lang);
    if (ok && says) break;
    console.log(`[explain] ${ok ? '' : `not grounded (${data.subject} / ${data.topic_en}) `}${says ? '' : `spoken not in ${lang} (${String(data.spoken || '').length} chars)`}, retrying`);
  }
  data = await fixLanguage(data, lang);
  mark('explain');

  stage('voicing');
  const [voice, terms] = await Promise.all([
    sarvam.speak(data.spoken, { language: lang }),
    dedupeTerms(data.terms),
  ]);
  mark('voice');

  return { kind, classify: sortedBy, page: parsed.markdown, pageLang, lang, ...data, terms, audio: voice.audio.toString('base64'), audioType: voice.type, usage, timings };
}

export function grounded(data, page) {
  const text = String(page).toLowerCase();
  const terms = (data.terms || []).map((t) => t.en.toLowerCase().trim()).filter(Boolean);
  if (!terms.length) return true;
  const found = terms.filter((t) => text.includes(t) || text.includes(t.replace(/s$/, '')));
  return found.length >= Math.ceil(terms.length / 2);
}

// The model sometimes repeats a word; keep the first of each.
export function dedupeTerms(terms = []) {
  const seen = new Set();
  return terms.filter((t) => { const k = t.en.trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
}

// Classify output shape is not documented in detail; accept the common forms.
export function pickKind(raw) {
  if (!raw) return null;
  const r = Array.isArray(raw) ? raw[0] : raw;
  const c = r?.result?.type || r?.label || r?.type || r?.class || r?.category || r?.predicted_class || r?.result?.label || r?.pages?.[0]?.label;
  return typeof c === 'string' ? c.toLowerCase() : null;
}

// Last resort when 105B still answers in the wrong language: Sarvam Translate puts the English into the parent's
// language, so the parent never hears English instead of their own language, and never an empty voice.
export async function fixLanguage(data, lang) {
  if (!SCRIPT[lang] || speaksLanguage(data, lang)) return data;
  const out = { ...data };
  const english = String(data.spoken || '').trim().length >= 40 ? data.spoken : (data.glance || []).join(' ');
  if (!english.trim()) return out;
  try {
    out.spoken = await sarvam.translate(english, lang, 'en-IN');
    if (scriptShare(data.topic_local, lang) < 0.5 && data.topic_en) out.topic_local = await sarvam.translate(data.topic_en, lang, 'en-IN');
    out.translated = true;
  } catch (e) {
    console.log('[explain] translate fallback failed', e.message);
  }
  return out;
}
