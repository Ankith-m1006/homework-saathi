// Feature 10: the weekly voice summary. Built only from the diary facts the app sends (days, topics, scores,
// weak spots, words learned). Sarvam 105B writes it in the parent's language; any number in the text that is not
// in the facts makes us retry, then fall back to a plain template. Bulbul reads it aloud.
import * as sarvam from './sarvam.js';
import { LANGS } from './explain.js';

export function cleanFacts(f = {}) {
  const n = (x, max = 1000) => Math.max(0, Math.min(max, Math.round(Number(x) || 0)));
  const str = (x, len = 60) => String(x ?? '').slice(0, len);
  const checks = (f.checks || []).slice(0, 12).map((c) => ({ right: n(c.right, 50), of: n(c.of, 50) }));
  return {
    totals: { pages: (f.pages || []).slice(0, 12).length, answers_right: checks.reduce((a, c) => a + c.right, 0), answers_checked: checks.reduce((a, c) => a + c.of, 0) },
    child: str(f.child || '', 30),
    days_done: n(f.days_done, 7),
    pages: (f.pages || []).slice(0, 12).map((p) => ({ subject: str(p.subject, 20), topic: str(p.topic) })),
    checks,
    weak: (f.weak || []).slice(0, 5).map((w) => ({ concept: str(w.concept), missed: n(w.missed, 50) })),
    practice: (f.practice || []).slice(0, 10).map((p) => ({ concept: str(p.concept), right: n(p.right, 10), of: n(p.of, 10) })),
    words_met: n(f.words_met, 200),
    words_right_in_quiz: n(f.words_right_in_quiz ?? f.words_known, 200),
    teach_backs: (f.teach_backs || []).slice(0, 10).map((x) => ({ topic: str(x.topic), covered: n(x.covered, 10), of: n(x.of, 10) })),
    hard_subjects: (f.hard_subjects || []).slice(0, 6).map((x) => str(x, 20)),
  };
}

const numbersIn = (t) => (String(t).match(/\d+/g) || []).map(Number);
export function onlyKnownNumbers(text, facts) {
  const allowed = new Set([0, 1, 2, 7, ...numbersIn(JSON.stringify(facts))]);
  return numbersIn(text).every((x) => allowed.has(x));
}

export function template(f, L) {
  // English fallback, translated afterwards: always true to the facts.
  const right = f.checks.reduce((a, c) => a + c.right, 0), of = f.checks.reduce((a, c) => a + c.of, 0);
  const parts = [`This week you did homework together on ${f.days_done} day${f.days_done === 1 ? '' : 's'}.`];
  if (f.pages.length) parts.push(`You went through ${f.pages.length} page${f.pages.length === 1 ? '' : 's'}, including ${f.pages.slice(0, 2).map((p) => p.topic).join(' and ')}.`);
  if (of) parts.push(`In the answers we checked, ${right} of ${of} were right.`);
  if (f.weak.length) parts.push(`Next week, practise ${f.weak[0].concept}.`);
  if (f.words_met) parts.push(`You met ${f.words_met} new school word${f.words_met === 1 ? '' : 's'}.`);
  return parts.join(' ');
}

// "Two things to ask your child this week" (idea from trying Saath's after-call memory in Checkpoint 4).
// Built from the same facts: weak spots first, then topics. Each question must name a topic or concept from the
// facts, carry no number that isn't in them, and be a real question; otherwise a fixed template is used.
export const ASK_SCHEMA = {
  name: 'ask_child',
  schema: {
    type: 'object', additionalProperties: false, required: ['questions'],
    properties: { questions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['en', 'local', 'about'],
      properties: { en: { type: 'string' }, local: { type: 'string' }, about: { type: 'string' } } } } },
  },
};

const words = (t) => new Set(String(t).toLowerCase().match(/[a-z]{4,}/g) || []);
export function groundedAsk(q, f) {
  const allowed = [...f.weak.map((w) => w.concept), ...f.pages.map((p) => p.topic)].join(' ');
  const have = words(allowed);
  const hits = [...words(`${q.en} ${q.about}`)].filter((w) => have.has(w));
  return hits.length > 0 && /\?\s*$/.test(q.en.trim()) && onlyKnownNumbers(`${q.en} ${q.local}`, f) && q.local.trim().length > 5;
}

export function askTemplate(f) {
  const out = [];
  if (f.weak[0]) out.push({ en: `Can you show me how you do ${f.weak[0].concept}, step by step?`, about: f.weak[0].concept });
  for (const p of f.pages) {
    if (out.length >= 2) break;
    const repeats = out.some((o) => [...words(p.topic)].some((w) => words(o.about).has(w) || words(o.about).has(w.replace(/s$/, '')) || [...words(o.about)].some((x) => x.startsWith(w.slice(0, 6)))));
    if (p.topic && !repeats) out.push({ en: `What did you learn about ${p.topic} this week? Can you explain it to me?`, about: p.topic });
  }
  return out.slice(0, 2);
}

export async function askThisWeek(f, lang = 'kn-IN') {
  if (!f.weak.length && !f.pages.length) return [];
  const L = LANGS[lang] || 'Kannada';
  try {
    const { data } = await sarvam.chat({
      maxTokens: 1200, reasoning: 'none', temperature: 0.4, schema: ASK_SCHEMA,
      messages: [
        { role: 'system', content: `From this week's homework facts, write exactly 2 short open questions a parent can ask their child at home, in simple spoken ${L} (local) and English (en).
Ask about a weak spot first if there is one, then a topic (prefer a page from a subject the parent says is hard). "about" = the concept or topic it is about, copied from the facts. The child should have to explain or show, not answer yes/no. Never state an answer. No numbers that are not in the facts.` },
        { role: 'user', content: JSON.stringify({ weak: f.weak, pages: f.pages, child: f.child, subjects_the_parent_says_are_hard: f.hard_subjects }) },
      ],
    });
    const good = (data.questions || []).filter((q) => groundedAsk(q, f)).slice(0, 2);
    if (good.length === 2) return good.map(({ en, local, about }) => ({ en, local, about }));
  } catch (e) { console.log('[ask] model failed', e.message); }
  const t = askTemplate(f);
  return Promise.all(t.map(async (q) => ({ ...q, local: lang.startsWith('en') ? q.en : await sarvam.translate(q.en, lang) })));
}

export async function weeklySummary(rawFacts, { lang = 'kn-IN' } = {}) {
  const f = cleanFacts(rawFacts);
  const L = LANGS[lang] || 'Kannada';
  let text = null, source = 'model';
  for (let attempt = 0; attempt < 2 && !text; attempt++) {
    const { text: t } = await sarvam.chat({
      maxTokens: 1500, reasoning: 'none', temperature: attempt ? 0.2 : 0.5,
      messages: [
        { role: 'system', content: `Write a warm 1-minute spoken summary (about 120 words) for a parent, in simple spoken ${L}, about their child's homework week.
Use ONLY the facts given. Do not add any number, topic or event that is not in the facts. Write every number in digits (4, not four).
Speak TO the parent as "you". If parent_called is given (what the child calls them, e.g. Amma), start by greeting them with it; never greet them as "you" alone. The child did the homework; the parent learned the school words ("you met 6 new words") and practised teaching (teach_backs: how many key points the parent explained). Order: days done, what went well, what to practise next week (from weak), the parent's own new school words. End with one line of encouragement for the parent. No lists, no headings, no symbols.` },
        { role: 'user', content: JSON.stringify(f) },
      ],
    });
    if (t && onlyKnownNumbers(t, f)) text = t.trim(); else console.log("[summary] rejected:", (t || "").replace(/\s+/g, " ").slice(0, 200));
  }
  if (!text) { source = 'template'; text = lang.startsWith('en') ? template(f, L) : await sarvam.translate(template(f, L), lang); }
  const [voice, ask] = await Promise.all([sarvam.speak(text, { language: lang }), askThisWeek(f, lang)]);
  return { text, source, ask, audio: voice.audio.toString('base64'), audioType: voice.type };
}
