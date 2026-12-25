// Feature 1: snap and understand. Photo -> Sarvam Vision (classify + parse) -> Sarvam 105B explains the idea
// TO THE PARENT in their language -> transliteration for school words -> Bulbul reads it aloud.
import * as sarvam from './sarvam.js';

export const LANGS = {
  'kn-IN': 'Kannada', 'hi-IN': 'Hindi', 'ta-IN': 'Tamil', 'te-IN': 'Telugu', 'ml-IN': 'Malayalam', 'mr-IN': 'Marathi',
  'bn-IN': 'Bengali', 'gu-IN': 'Gujarati', 'pa-IN': 'Punjabi', 'od-IN': 'Odia', 'en-IN': 'English',
};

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

export function explainPrompt(pageText, kind, lang) {
  const L = LANGS[lang] || 'Kannada';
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
- topic_local: the topic name in ${L}. topic_en: the topic in English.`,
    },
    { role: 'user', content: `This photo was sorted as: ${kind}.\n\nPage text (read by OCR):\n"""\n${pageText.slice(0, 12000)}\n"""` },
  ];
}

// stage(name) lets the caller show progress: reading, sorting, explaining, voicing.
export async function explainPage(image, { mime = 'image/jpeg', lang = 'kn-IN', stage = () => {} } = {}) {
  const t0 = Date.now();
  const timings = {};
  const mark = (k) => { timings[k] = Date.now() - t0; };

  stage('reading');
  const [parsed, sorted] = await Promise.all([
    sarvam.visionParse(image, { mime, filename: mime.includes('png') ? 'page.png' : 'page.jpg', contentType: 'mixed' }),
    sarvam.visionClassify(image, { mime, filename: mime.includes('png') ? 'page.png' : 'page.jpg' }).catch((e) => ({ error: e.message })),
  ]);
  mark('vision');
  const kind = pickKind(sorted.raw) || 'worksheet';
  const sortedBy = sorted.raw?.result ? { type: sorted.raw.result.type, confidence: sorted.raw.result.confidence, reasoning: sorted.raw.result.reasoning } : null;

  stage('explaining');
  // Grounding check: the school words must come from the page. A live run on an EVS page once came back as
  // "Maths, Fractions" (the model anchored on an example); if no word is on the page, generate again.
  let data, usage;
  for (let attempt = 0; attempt < 2; attempt++) {
    ({ data, usage } = await sarvam.chat({ messages: explainPrompt(parsed.markdown, kind, lang), schema: EXPLAIN_SCHEMA, maxTokens: 4000, temperature: attempt ? 0 : 0.2 }));
    if (grounded(data, parsed.markdown)) break;
    console.log(`[explain] not grounded (${data.subject} / ${data.topic_en}), retrying`);
  }
  mark('explain');

  stage('voicing');
  const [voice, terms] = await Promise.all([
    sarvam.speak(data.spoken, { language: lang }),
    dedupeTerms(data.terms),
  ]);
  mark('voice');

  return { kind, classify: sortedBy, page: parsed.markdown, lang, ...data, terms, audio: voice.audio.toString('base64'), audioType: voice.type, usage, timings };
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
