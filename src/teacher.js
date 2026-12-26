// "Write to the teacher": many parents read the English school diary but find it hard to write back in English.
// The parent says the message in their own language (mixed with English is fine):
//   Saaras v4 (codemix) hears it ->
//   Sarvam 105B writes a short, polite English note for the diary ->
//   Sarvam Translate (Mayura) turns the English back into the parent's language ->
//   Sarvam Prism checks the English note against what the parent said ("does it add anything not said?") ->
//   Bulbul reads that back, so the parent knows exactly what the note says before they send it.
// The note only says what the parent said: no invented reasons, dates or promises.
import * as sarvam from './sarvam.js';
import { LANGS } from './explain.js';

export const NOTE_SCHEMA = {
  name: 'teacher_note',
  schema: {
    type: 'object', additionalProperties: false, required: ['english'],
    properties: { english: { type: 'string' } },
  },
};
export const ADDS_ABOVE = 0.5;
const oneLine = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
// The greeting and sign-off are fixed text, so they are always right; the model writes only the message.
export function frame(body, child = '') {
  return `Dear Teacher,\n\n${body}\n\nThank you,\n${child ? `Parent of ${child}` : 'Parent'}`;
}

// in case the model adds its own greeting or sign-off anyway
export const stripFrame = (t) => String(t).replace(/^(dear|respected)\b[^,]{0,40},\s*/i, '').replace(/\s*(thank\s*you|thanks|regards|yours)\b[\s\S]{0,60}$/i, '').trim().replace(/[,;:]$/, '.');

export async function writeNote(said, { lang = 'kn-IN', child = '' } = {}) {
  const L = LANGS[lang] || 'Kannada';
  const { data } = await sarvam.chat({
    schema: NOTE_SCHEMA, maxTokens: 1500, temperature: 0.2, reasoning: 'low',
    messages: [
      { role: 'system', content: `A parent in India wants to write a short note to their child's class teacher in the school diary. They told you the message in their own words (spoken, may mix ${L} and English).
english: ONLY the message part of the note (no "Dear Teacher", no "Thank you", no sign-off), in simple, polite Indian-school English, 1 to 4 short sentences. Say ONLY what the parent said: never add a reason, a date, an illness, a promise or an apology they did not say.` },
      { role: 'user', content: `Child's name: ${child || '(not given; say "my child")'}\nWhat the parent said: "${said}"` },
    ],
  });
  const body = stripFrame(oneLine(data.english, 700));
  // What the English really says, translated back by Sarvam Translate (not the model's own retelling),
  // so the parent hears exactly what the teacher will read.
  let local = '';
  if (lang !== 'en-IN') { try { local = oneLine(await sarvam.translate(body, lang, 'en-IN'), 1000); } catch (e) { console.log('[teacher] translate', e.message); } }
  return { english: frame(body, child), body, local };
}

// Prism: one yes/no question. A note that adds facts the parent did not say is flagged, not sent silently.
export async function checkNote(said, english) {
  const out = await sarvam.decide({
    state: 'A parent dictated a message for their child\'s teacher; an assistant wrote it as an English note. Judge faithfulness only.',
    questions: { adds: { type: 'noul', instructions: `What the parent said (spoken, may mix languages): "${said}"\n\nThe English note:\n"""${english}"""\n\nDoes the note state any fact, reason, date or request that the parent did NOT say? Greetings, "Thank you" and the sign-off do not count.` } },
  });
  const p = out.answers?.adds?.noul ?? 0;
  return { addsP: +p.toFixed(2), adds: p > ADDS_ABOVE };
}

export async function noteForTeacher({ audio, mime, text, lang = 'kn-IN', child = '' }) {
  const t0 = Date.now();
  let said = String(text || '').trim();
  if (audio) said = String((await sarvam.listen(audio, { mime })).transcript || '').trim();
  if (said.split(/\s+/).filter(Boolean).length < 3) return { said, tooShort: true };
  const note = await writeNote(said, { lang, child });
  const [check, voice] = await Promise.all([
    checkNote(said, note.english),
    note.local ? sarvam.speak(note.local.slice(0, 1400), { language: lang }) : null,
  ]);
  return { said, ...note, ...check, audio: voice?.audio.toString('base64'), audioType: voice?.type, ms: Date.now() - t0 };
}
