// "Teacher's note": the parent says what the school diary or the teacher said, in any language.
//   Sarvam Dictate (/v2/dictate) hears it, cleans it up, and with output_rules returns the note as JSON:
//   tests, things to bring, homework, each with a date. Saathi keeps them on the phone and reminds the parent.
// Dates are only what the parent said; nothing here guesses an exam date.
import * as sarvam from './sarvam.js';
import { LANGS } from './explain.js';

export const KINDS = ['test', 'bring', 'homework', 'other'];
const iso = (d) => d.toISOString().slice(0, 10);

export function rulesFor(lang, today = new Date()) {
  const L = LANGS[lang] || 'Kannada';
  const tmr = new Date(today); tmr.setDate(tmr.getDate() + 1);
  return `Return JSON only, no other text: {"items":[{"kind":"test|bring|homework|other","subject":"school subject in English, or empty","what":"short English description","what_local":"the same in simple ${L}","date":"YYYY-MM-DD, or empty if no day was said"}],"say":"one short warm sentence in ${L} that repeats what was noted, with the days"}.
Today is ${iso(today)}; "tomorrow" is ${iso(tmr)}. A weekday means the next such day. Only list things the speaker said. Never invent a date.`;
}

export function parseItems(raw) {
  let j; try { j = JSON.parse(String(raw || '').replace(/^```(json)?|```$/g, '').trim()); } catch { return { items: [], say: '' }; }
  const items = (Array.isArray(j.items) ? j.items : []).map((x) => ({
    kind: KINDS.includes(x.kind) ? x.kind : 'other',
    subject: String(x.subject || '').slice(0, 40),
    what: String(x.what || '').slice(0, 120),
    what_local: String(x.what_local || '').slice(0, 160),
    date: /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? x.date : '',
  })).filter((x) => x.what).slice(0, 6);
  return { items, say: String(j.say || '').slice(0, 300) };
}

export async function noteFromVoice({ audio, mime, lang = 'kn-IN', today = new Date() }) {
  const t0 = Date.now();
  const r = await sarvam.dictate(audio, { mime, outputRules: rulesFor(lang, today) });
  const heard = (r.text || '').trim();
  if (!heard) return { heard: '', items: [], tooShort: true };
  const { items, say } = parseItems(r.output?.text);
  const voice = say ? await sarvam.speak(say, { language: lang }) : null;
  return { heard, items, say, degraded: r.degraded || r.output?.degraded || null, audio: voice?.audio.toString('base64'), audioType: voice?.type, ms: Date.now() - t0 };
}

// Which diary pages a noted test is about, with Token Factory embeddings (embeddinggemma-2, documented task prefixes).
// Measured 25 Dec on 5 notes x 8 page topics: the right page always scored highest. Topics this coarse (Fractions vs
// Plants) separate well; question-level meaning (numerator vs denominator, 0.93) does not, so it is used only here.
export const MATCH_MIN = 0.7, MATCH_NEAR = 0.05;
const cosine = (a, b) => { let s = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return s / Math.sqrt(x * y || 1); };
export function pickTopics(topics, scores) {
  const best = Math.max(...scores);
  if (!(best >= MATCH_MIN)) return [];
  return topics.map((t, i) => ({ t, s: scores[i] })).filter((x) => x.s >= MATCH_MIN && x.s >= best - MATCH_NEAR).sort((a, b) => b.s - a.s).map((x) => x.t);
}
export async function matchTopics(note, topics) {
  const list = [...new Set(topics.map((t) => String(t).slice(0, 80)).filter(Boolean))].slice(0, 30);
  if (!note || !list.length) return { topics: [], scores: [] };
  const [q, ...docs] = await sarvam.embed([`task: search result | query: ${String(note).slice(0, 160)}`, ...list.map((t) => `title: none | text: ${t}`)]);
  const scores = docs.map((d) => cosine(q, d));
  return { topics: pickTopics(list, scores), scores: scores.map((s) => +s.toFixed(3)) };
}
