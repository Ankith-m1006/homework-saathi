// Feature 4: ask by voice. The parent holds the mic and asks in mixed language ->
// Saaras v4 (codemix, the page's words as keyterms) -> Sarvam 105B Conversations answers, grounded on the photographed
// page -> Bulbul speaks the answer. Roman-typed questions are turned into script by Sarvam transliteration.
import * as sarvam from './sarvam.js';
import { LANGS } from './explain.js';

const STT_LANGS = new Set(['kn-IN', 'hi-IN', 'ta-IN', 'te-IN', 'ml-IN', 'mr-IN', 'bn-IN', 'gu-IN', 'pa-IN', 'od-IN', 'en-IN']);

export function askSystem(lesson, lang) {
  const L = LANGS[lang] || 'Kannada';
  // No page: the parent asked from home about any schoolwork (no page is guessed for them).
  if (lesson.general) return `You are Homework Saathi, talking with a parent who is more at home in ${L} than English.${lesson.grade ? ` Their child is in Class ${lesson.grade}.` : ''}
Answer the parent's schoolwork question in short spoken ${L} (2 to 4 sentences, no lists, no symbols). Keep English school words in English where parents usually hear them that way.
Help the PARENT guide the child: explain the idea simply and suggest how to show it with things at home. Never just give the answer to a homework question; explain how to work it out.
If you would need to see the page to answer well, say so and suggest taking a photo of it. If the question is not about schoolwork, say kindly that you can only help with homework.`;
  return `You are Homework Saathi, talking with a parent whose child has this homework page. The parent is more at home in ${L} than English.
Answer the parent's question about THIS page only, in short spoken ${L} (2 to 4 sentences, no lists, no symbols). Keep English school words in English where parents usually hear them that way.
Help the PARENT guide the child: explain the idea, suggest how to show it with things at home. Do not just give the answers to the homework questions; if asked for an answer, explain how to work it out instead.
If the question is not about the page or schoolwork, say kindly that you can only help with this homework.
Page (read by Sarvam Vision):
"""
${(lesson.page || '').slice(0, 8000)}
"""
Topic: ${lesson.topic_en || ''}`;
}

export function keytermsFor(lesson) {
  const words = (lesson.terms || []).map((t) => t.en);
  if (lesson.topic_en) words.push(lesson.topic_en);
  return words;
}

// Transliteration sometimes garbles English words inside Roman-typed Indic text (seen: "numerator" -> a hashtag of
// spelled-out letters). Show the script version only when it looks like ordinary text.
export function looksClean(src, out) {
  if (!out || /[#@]|(\S\.){3,}/.test(out)) return false;
  const words = (x) => x.trim().split(/\s+/).length;
  return Math.abs(words(out) - words(src)) <= 1 && out.length < src.length * 2.5;
}

export const REVEAL_ABOVE = 0.5;
export async function revealsAnswer(lesson, question, reply) {
  const out = await sarvam.decide({
    state: `Homework page:\n${(lesson.page || '').slice(0, 4000)}`,
    questions: { r: { type: 'noul', instructions: `A parent asked: "${question}"\nThe assistant replied: "${reply}"\nDoes the reply state the final answer to one of the exercise questions on the page (for example "the answer is 3")? Explaining the method without the final result is fine.` } },
  }).catch(() => null);
  return (out?.answers?.r?.noul ?? 0) > REVEAL_ABOVE;
}

// history: [{role:'user'|'assistant', content}] from earlier turns on this page (kept short).
export async function askQuestion({ audio, mime, text, lesson, lang = 'kn-IN', history = [], stage = () => {} }) {
  const t0 = Date.now();
  const timings = {};
  let heard = text, heardLang = lang, script = null;
  if (audio) {
    stage('listening');
    const stt = await sarvam.listen(audio, { mime, keyterms: keytermsFor(lesson) });
    heard = (stt.transcript || '').trim();
    heardLang = stt.language_code || lang;
    timings.stt = Date.now() - t0;
  } else if (text) {
    // Sarvam language ID on typed text: which language, and which script. Roman-typed Kannada ("idu yaake?")
    // is shown in Kannada script with Sarvam transliteration.
    const lid = await sarvam.detectLanguage(text).catch(() => null);
    timings.lid = Date.now() - t0;
    if (lid && STT_LANGS.has(lid.language_code)) {
      heardLang = lid.language_code;
      if (lid.script_code === 'Latn' && heardLang !== 'en-IN') {
        const t = await sarvam.transliterate(text, heardLang, heardLang).catch(() => null);
        script = looksClean(text, t) ? t : null;
      }
    }
  }
  if (!heard) return { heard: '', reply: null, timings };
  // Answer in the language the parent spoke, when we can speak it; otherwise in their chosen language.
  const replyLang = STT_LANGS.has(heardLang) && heardLang !== 'en-IN' ? heardLang : lang;
  stage('thinking');
  // The model reads the parent's own words; the script version is only for showing back to them.
  const msgs = [{ role: 'system', content: askSystem(lesson, replyLang) }, ...history.slice(-6), { role: 'user', content: heard }];
  let { text: reply } = await sarvam.chat({ model: sarvam.MODELS.talk, messages: msgs, maxTokens: 600, temperature: 0.3 });
  // Sarvam Prism checks the reply does not hand over a homework answer; if it does, 105B rewrites it once.
  let guarded = false;
  if (!lesson.general && await revealsAnswer(lesson, heard, reply)) {
    guarded = true;
    const again = await sarvam.chat({ model: sarvam.MODELS.talk, temperature: 0.3, maxTokens: 600, messages: [...msgs, { role: 'assistant', content: reply },
      { role: 'user', content: 'That gave the child\'s homework answer away. Say it again WITHOUT the final answer: explain the idea and how the child can work it out with things at home, then stop.' }] });
    reply = again.text;
  }
  timings.think = Date.now() - t0;
  stage('speaking');
  const voice = await sarvam.speak(reply, { language: replyLang });
  timings.voice = Date.now() - t0;
  return { heard, script, heardLang, replyLang, reply, guarded, audio: voice.audio.toString('base64'), audioType: voice.type, timings };
}
