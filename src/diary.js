// "Snap the school diary": a photo of the teacher's diary entry or a school notice, usually in English
// and often handwritten. Many parents can't read it easily.
//   Sarvam Vision (Document AI, mixed print + handwriting) reads it ->
//   Sarvam 105B pulls out tests, things to bring and homework with their dates (same shape as the spoken
//   Teacher's note, so they join the same reminder list), plus what the note says in the parent's language ->
//   Bulbul says it aloud.
// Dates are only what is written; nothing is guessed. Fees, uniforms or events are summarised, not turned into tasks.
import * as sarvam from './sarvam.js';
import { LANGS } from './explain.js';
import { KINDS } from './notes.js';

export const DIARY_SCHEMA = {
  name: 'diary_note',
  schema: {
    type: 'object', additionalProperties: false, required: ['is_note', 'items', 'gist_local'],
    properties: {
      is_note: { type: 'boolean' },
      items: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['kind', 'subject', 'what', 'what_local', 'date'],
          properties: { kind: { type: 'string', enum: KINDS }, subject: { type: 'string' }, what: { type: 'string' }, what_local: { type: 'string' }, date: { type: 'string' } },
        },
      },
      gist_local: { type: 'string' },
    },
  },
};

const iso = (d) => d.toISOString().slice(0, 10);
// The next 7 days by name, so "by Friday" or "on Monday" maps to a real date without the model counting.
export function weekAhead(today) {
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(today); d.setUTCDate(d.getUTCDate() + i + 1); return `${d.toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' })} ${iso(d)}`; }).join(', ');
}
// A day and month written without a year means the next one: "5th Jan" written on 26 Dec is next year.
export function nextOccurrence(date, today) {
  if (!date) return '';
  const t = iso(today);
  if (date >= t) return date;
  const d = new Date(date + 'T12:00:00Z');
  while (iso(d) < t) d.setUTCFullYear(d.getUTCFullYear() + 1);
  const gap = (d - new Date(t + 'T12:00:00Z')) / 864e5;
  return gap <= 200 ? iso(d) : ''; // far away = probably a misread; better no date than a wrong one
}
export function diaryPrompt(lang, today) {
  const L = LANGS[lang] || 'Kannada';
  const tmr = new Date(today); tmr.setUTCDate(tmr.getUTCDate() + 1);
  return `You read a photo of a child's school diary entry or a school notice (read by OCR, may have errors). Help a parent who reads ${L} better than English.
is_note: false if this is not a diary entry or school notice (for example a textbook page).
items: each test, thing to bring, or homework task written there. kind: test | bring | homework | other. subject: the school subject in English, or empty. what: short English. what_local: the same in simple ${L}. date: YYYY-MM-DD only if a day is written (for "by Friday", the Friday); today is ${iso(today)} and "tomorrow" is ${iso(tmr)}; the next days are: ${weekAhead(today)}; a day and month with no year means the next such date after today; otherwise empty. Never invent a date or a task.
gist_local: 2 or 3 short spoken sentences in simple ${L}: what the note says, including anything that is not a task (a fee, a holiday, a meeting). School words may stay in English.`;
}

export function cleanItems(items, today = new Date()) {
  return (Array.isArray(items) ? items : []).map((x) => ({
    kind: KINDS.includes(x.kind) ? x.kind : 'other',
    subject: String(x.subject || '').slice(0, 40),
    what: String(x.what || '').slice(0, 120),
    what_local: String(x.what_local || '').slice(0, 160),
    date: /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? nextOccurrence(x.date, today) : '',
  })).filter((x) => x.what).slice(0, 8);
}

export async function diaryFromPhoto(img, { mime = 'image/jpeg', lang = 'kn-IN', today = new Date(), stage = () => {} } = {}) {
  const t0 = Date.now(), timings = {};
  stage('reading');
  const parsed = await sarvam.visionParse(img, { mime, filename: mime === 'image/png' ? 'diary.png' : 'diary.jpg', contentType: 'mixed' });
  const text = String(parsed.markdown || '').trim();
  timings.read = Date.now() - t0;
  if (text.length < 8) return { notNote: true, text, items: [], timings };
  stage('explaining');
  const { data } = await sarvam.chat({
    schema: DIARY_SCHEMA, maxTokens: 2500, temperature: 0, reasoning: 'low',
    messages: [{ role: 'system', content: diaryPrompt(lang, today) }, { role: 'user', content: `"""\n${text.slice(0, 5000)}\n"""` }],
  });
  timings.items = Date.now() - t0;
  if (!data.is_note) return { notNote: true, text, items: [], timings };
  const items = cleanItems(data.items, today);
  const gist = String(data.gist_local || '').trim().slice(0, 900);
  stage('speaking');
  const voice = gist ? await sarvam.speak(gist, { language: lang }) : null;
  timings.voice = Date.now() - t0;
  return { text, items, gist, audio: voice?.audio.toString('base64'), audioType: voice?.type, timings };
}
