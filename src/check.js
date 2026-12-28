// Feature 3: check answers. Photo of the child's written answers ->
// Sarvam Vision reads the handwriting -> Sarvam 105B lines up each question with the child's answer and works out the
// expected answer from the worksheet -> Sarvam Prism decides right / wrong / unreadable with probabilities ->
// below the confidence line the parent is asked to check it themselves -> 105B writes what went wrong and one
// guiding question for the parent to ask. Sarvam 105B has no image input, so Vision does all the reading.
import * as sarvam from './sarvam.js';
import { LANGS, pageLanguage } from './explain.js';

export const UNSURE_BELOW = 0.75; // Prism confidence under this -> "please check this one yourself"

export const PAIRS_SCHEMA = {
  name: 'answer_pairs',
  schema: {
    type: 'object', additionalProperties: false, required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false,
          required: ['n', 'question', 'child_answer', 'expected', 'legible', 'concept'],
          properties: {
            n: { type: 'string' },
            concept: { type: 'string' },
            question: { type: 'string' },
            child_answer: { type: 'string' },
            expected: { type: 'string' },
            legible: { type: 'boolean' },
          },
        },
      },
    },
  },
};

export const FEEDBACK_SCHEMA = {
  name: 'feedback',
  schema: {
    type: 'object', additionalProperties: false, required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['n', 'what_went_wrong', 'ask'],
          properties: { n: { type: 'string' }, what_went_wrong: { type: 'string' }, ask: { type: 'string' } },
        },
      },
    },
  },
};

export const FEEDBACK_SYSTEM = `You help a parent help their child fix homework mistakes. Write plain, simple English (it is translated for the parent).
Return one item per wrong answer, with n copied exactly from the input. right_answer_for_you_only is for you, so the hint leads the child TOWARD it; never write it.
what_went_wrong: one short sentence on why the child's answer does not fit, without giving the right answer. Name a cause ONLY when the child's answer clearly shows it; never invent working the child did not write.
ask: ONE guiding question that leads the child to find the mistake. For small-number maths, use real things at home (rotis, coins, cups). For big numbers use place value (hundreds, tens). For English or language questions use a short example sentence instead of objects. It needs thinking, not yes/no, and it must not contain the right answer, not even as one of two choices.
Never state, hint at, or confirm the correct answer anywhere. For questions that choose between options ("which is bigger, A or B?"), never say which option is right, bigger or smaller; ask the child to compare them with real things instead.`;

export function pairsPrompt(answersText, worksheetText) {
  return [
    {
      role: 'system',
      content: `You line up a child's handwritten homework answers with the questions.
Rules:
- One item per question on the worksheet (or, with no worksheet, per answer on the page). n is that question's own number or letter, copied from the page.
- child_answer: exactly what the child wrote, copied from the OCR text, even if it is wrong. Do not fix it. Empty string if nothing was written.
- legible: false when the OCR text for that answer is garbled, cut off or could be read two ways.
- expected: the correct answer, worked out from the question (and the worksheet when given). Keep it short ("1", "3", "1/3").
- concept: the skill the question tests, as a short lowercase English label shared by similar questions ("half of a number", "comparing fractions", "adding fractions", "parts of a fraction").
- If a question asks the child to draw or shade, expected is "drawing" and child_answer is "drawing".`,
    },
    { role: 'user', content: `${worksheetText ? `Worksheet the child was answering:\n"""\n${worksheetText.slice(0, 6000)}\n"""\n\n` : ''}OCR of the child's answer page:\n"""\n${answersText.slice(0, 8000)}\n"""` },
  ];
}

// Prism judges each answer. The probabilities are what make "unsure" honest.
export async function judge(items) {
  const questions = {};
  items.forEach((it, i) => {
    questions[`q${i}`] = {
      type: 'choice',
      instructions: `Question: ${it.question}\nExpected answer: ${it.expected}\nChild's answer (read from handwriting by OCR${it.legible ? '' : ', the OCR flagged it as hard to read'}): ${it.child_answer || '(blank)'}\nIs the child's answer correct? Treat equivalent forms as correct (0.5 = 1/2, "one" = 1, "Rs 36" = 36). If the question has more than one correct answer (e.g. "name one source of water"), the expected answer is just one example: any correct answer counts. Ignore spelling slips that do not change the meaning.`,
      criteria: {
        right: 'The child\'s answer means the same as the expected answer.',
        wrong: 'The child gave an answer and it does not match the expected answer.',
        unreadable: 'The child\'s answer is blank, garbled or cannot be read with confidence.',
      },
    };
  });
  const r = await sarvam.decide({ state: 'Checking a primary-school child\'s homework answers so the parent can help.', questions });
  return items.map((it, i) => {
    const a = r.answers?.[`q${i}`] || {};
    return { ...it, verdict: a.choice || 'unreadable', confidence: typeof a.confidence === 'number' ? a.confidence : 0, probabilities: a.probabilities || {} };
  });
}

// Real rows: most answers are non-empty and appear in the OCR text, and expected answers are filled in.
export function pairsLookReal(items, ocr) {
  if (!items.length) return !ocr.trim();
  const norm = (x) => String(x).toLowerCase().replace(/\s+/g, '');
  const text = norm(ocr);
  const grounded = items.filter((i) => i.child_answer && (i.child_answer === 'drawing' || text.includes(norm(i.child_answer).slice(0, 12))));
  const withExpected = items.filter((i) => i.expected);
  return grounded.length >= Math.ceil(items.length * 0.6) && withExpected.length === items.length;
}

// Sarvam Prism, yes/no question: does this hint give the child the answer?
export const LEAK_ABOVE = 0.35;
export async function givesAway(rows) {
  if (!rows.length) return [];
  const questions = {};
  rows.forEach((r, i) => { questions[`h${i}`] = { type: 'noul', instructions: `Homework question: ${r.question}\nCorrect answer: ${r.expected}\nHint written for the child: "${r.hint}"\nDoes the hint state or directly give away the correct answer?` }; });
  const out = await sarvam.decide({ state: 'Checking that homework hints guide the child without giving the answer.', questions });
  return rows.map((r, i) => (out.answers?.[`h${i}`]?.noul ?? 1) > LEAK_ABOVE || namesTheAnswer(r));
}

// Sarvam Prism: would doing what the hint asks lead the child to the RIGHT answer? (Seen live: "3 cups or 5 cups,
// which holds more?" for "which is bigger, 1/3 or 1/5": that leads to the wrong answer.)
export const LEADS_ABOVE = 0.6;
export async function leadsRight(rows) {
  if (!rows.length) return [];
  const questions = {};
  rows.forEach((r, i) => { questions[`l${i}`] = { type: 'noul', instructions: `Homework question: ${r.question}\nCorrect answer: ${r.expected}\nThe child wrote: ${r.child_answer}\nHint for the child: "${r.hint}"\nIf the child follows this hint carefully, will it lead them to the correct answer (not to their wrong answer or another wrong one), and is the hint on topic?` }; });
  const out = await sarvam.decide({ state: 'Checking that homework hints lead a child to the right answer.', questions }).catch(() => null);
  return rows.map((r, i) => (out ? (out.answers?.[`l${i}`]?.noul ?? 0) > LEADS_ABOVE : true));
}

// Plain-text backstop for choice questions: "1/3 is larger than 1/5" names the answer even if Prism lets it through.
export function namesTheAnswer({ question, expected, hint }) {
  const e = String(expected || '').trim().toLowerCase();
  if (!e || e.length > 30) return false;
  const h = String(hint || '').toLowerCase();
  const esc = e.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const choice = /\b(which|bigger|smaller|greater|larger|more|less)\b/i.test(question);
  if (choice && new RegExp(`${esc}\\s+(is|are)\\s+(the\\s+)?(bigger|larger|greater|smaller|less|more|right|correct)`).test(h)) return true;
  if (choice && new RegExp(`(bigger|larger|greater|smaller|correct)\\s+(one\\s+)?(is|was)\\s+${esc}\\b`).test(h)) return true;
  // a word answer that is not in the question but appears in the hint, e.g. "would you say childs or children?"
  if (/[a-z]{3,}/.test(e) && !/^\d/.test(e) && !new RegExp(`\\b${esc}\\b`).test(question.toLowerCase()) && new RegExp(`\\b${esc}\\b`).test(h)) return true;
  // a number answer that is not in the question and appears in the hint, e.g. "half of 6 is 3"
  if (/^\d+(\.\d+)?$/.test(e) && !new RegExp(`\\b${esc}\\b`).test(question.toLowerCase()) && new RegExp(`\\b${esc}\\b`).test(h)) return true;
  return false;
}

// Answer keys come from 105B, which can slip ("half of 8 = 5"). A second, independent 105B pass with more reasoning
// solves every question again; where the two disagree, the key is not trusted.
export const SOLVE_SCHEMA = {
  name: 'solutions',
  schema: { type: 'object', additionalProperties: false, required: ['answers'], properties: { answers: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 'answer'], properties: { i: { type: 'integer' }, answer: { type: 'string' } } } } } },
};
export const sameAnswer = (a, b) => {
  // lower-case, no spaces, no trailing dot, no thousands commas (2,305 = 2305), no "rs"/₹ prefix
  const n = (x) => String(x ?? '').toLowerCase().replace(/[\s.]+$/g, '').replace(/\s+/g, '').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/^(rs\.?|₹)/, '').replace(/^0+(\d)/, '$1');
  if (n(a) === n(b)) return true;
  const num = (x) => { const m = /^(-?\d+)\/(\d+)$/.exec(n(x)); return m ? m[1] / m[2] : /^-?\d+(\.\d+)?$/.test(n(x)) ? Number(n(x)) : NaN; };
  return !Number.isNaN(num(a)) && Math.abs(num(a) - num(b)) < 1e-9;
};
export async function verifyKeys(items) {
  const todo = items.map((it, i) => ({ i, question: it.question })).filter((_, i) => items[i].expected && items[i].expected !== 'drawing');
  if (!todo.length) return items.map(() => true);
  // The solver sometimes renumbers its rows (starting at 1, or 0..n-1 of the subset); match by i when the ids line up,
  // otherwise by order. One retry if nothing comes back.
  let got = {};
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data } = await sarvam.chat({ schema: SOLVE_SCHEMA, maxTokens: 3000, temperature: 0, reasoning: attempt ? 'low' : 'medium', messages: [
      { role: 'system', content: 'Solve each primary-school question. Reply with only the short final answer for each ("3", "1/3"). Copy each i exactly as given, one answer per question.' },
      { role: 'user', content: JSON.stringify(todo) },
    ] });
    const rows = data.answers || [];
    const ids = new Set(todo.map((t) => t.i));
    const distinct = new Set(rows.map((r) => r.i)).size === rows.length;
    // by id when the ids are ours and unique; by order when the count matches; otherwise keep what lines up by id
    const pairs = rows.every((r) => ids.has(r.i)) && distinct ? rows.map((r) => [r.i, r.answer])
      : rows.length === todo.length ? todo.map((t, k) => [t.i, rows[k].answer])
      : rows.filter((r) => ids.has(r.i)).map((r) => [r.i, r.answer]);
    for (const [i, a] of pairs) if (got[i] === undefined && String(a).trim()) got[i] = a;
    if (todo.every((t) => got[t.i] !== undefined)) break;
  }
  // No second answer for a question = unknown, not a disagreement: only a real mismatch makes an item "unsure".
  const ok = items.map((it, i) => (it.expected === 'drawing' || !it.expected || got[i] === undefined ? true : sameAnswer(got[i], it.expected)));
  // Same answer, different wording ("5, 8" vs "numerator 5, denominator 8"): Sarvam Prism decides.
  const unsure = ok.map((v, i) => (!v && got[i] !== undefined ? i : -1)).filter((i) => i >= 0);
  if (unsure.length) {
    const questions = Object.fromEntries(unsure.map((i) => [`k${i}`, { type: 'noul', instructions: `Question: ${items[i].question}\nAnswer A: ${items[i].expected}\nAnswer B: ${got[i]}\nDo A and B give the same final answer to the question?` }]));
    const out = await sarvam.decide({ state: 'Comparing two answer keys for a primary-school question.', questions }).catch(() => null);
    unsure.forEach((i) => { if ((out?.answers?.[`k${i}`]?.noul ?? 0) > 0.7) ok[i] = true; });
  }
  return ok;
}

export function finalStatus(it) {
  if (it.expected === 'drawing') return 'look';
  if (it.keyOk === false) return 'unsure';
  if (it.verdict === 'unreadable' || it.confidence < UNSURE_BELOW) return 'unsure';
  return it.verdict; // right | wrong
}

// Which explained page is this answer sheet for? The app sends its recent pages; the one that shares the most
// distinctive words or numbers with the answer sheet wins, and none at all is used if nothing matches (a parent
// checking a science sheet must never be checked against the fractions worksheet explained earlier).
const STOPW = new Set(['the', 'and', 'what', 'which', 'with', 'this', 'that', 'from', 'your', 'name', 'class', 'date', 'answer', 'answers', 'write', 'page', 'question', 'questions']);
function tokens(t) {
  const s = String(t).toLowerCase();
  const words = (s.match(/[a-z]{4,}/g) || []).filter((w) => !STOPW.has(w));
  const nums = s.match(/\d+\/\d+|\d+\.\d+/g) || []; // fractions and labels like 4.2
  return new Set([...words, ...nums]);
}
export function matchWorksheet(answersText, pages) {
  const a = tokens(answersText);
  let best = null;
  for (const p of pages) {
    const w = tokens(p.page);
    const shared = [...a].filter((x) => w.has(x)).length;
    if (!best || shared > best.shared) best = { ...p, shared };
  }
  if (best && best.shared >= 2) return best;
  // An answer sheet with almost no words (only "1) 3, 2) 1/4") can't be told apart: the page explained most
  // recently is the likely one, as before. One with its own words that match no page gets no worksheet.
  const ownWords = [...a].filter((x) => /[a-z]/.test(x)).length;
  return ownWords < 4 && pages.length ? { ...pages[0], shared: 0, guessed: true } : null;
}

export async function checkAnswers(image, { mime = 'image/jpeg', lang = 'kn-IN', worksheet = '', worksheets = [], stage = () => {} } = {}) {
  const t0 = Date.now();
  const timings = {};
  const mark = (k) => { timings[k] = Date.now() - t0; };
  const L = LANGS[lang] || 'Kannada';

  stage('reading');
  let parsed = await sarvam.visionParse(image, { mime, filename: mime.includes('png') ? 'answers.png' : 'answers.jpg', contentType: 'handwritten' });
  const pageLang = pageLanguage(parsed.markdown, lang); // answers written in Kannada/Hindi: read again in that language
  if (pageLang !== 'en-IN') parsed = await sarvam.visionParse(image, { mime, filename: mime.includes('png') ? 'answers.png' : 'answers.jpg', contentType: 'handwritten', language: pageLang });
  mark('vision');
  if (worksheets.length) worksheet = matchWorksheet(parsed.markdown, worksheets)?.page || '';

  stage('matching');
  // 105B now and then returns empty or invented rows; check the rows against the page and retry once.
  let items = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data } = await sarvam.chat({ messages: pairsPrompt(parsed.markdown, worksheet), schema: PAIRS_SCHEMA, maxTokens: 3000, temperature: 0 });
    items = (data.items || []).slice(0, 20);
    if (pairsLookReal(items, parsed.markdown)) break;
  }
  mark('match');

  stage('judging');
  const [judged, keys] = items.length ? await Promise.all([judge(items), verifyKeys(items).catch(() => items.map(() => true))]) : [[], []];
  judged.forEach((it, i) => { it.keyOk = keys[i]; });
  const results = judged.map((it) => ({ ...it, status: finalStatus(it) }));
  mark('judge');

  stage('explaining');
  const wrong = results.filter((r) => r.status === 'wrong');
  const fbFor = new Map();
  if (wrong.length) {
    // The writer sees the right answer (so the hint can lead there) but must never say it; the checks below enforce that.
    const input = wrong.map(({ question, child_answer, expected }, i) => ({ n: `w${i}`, question, child_answer, right_answer_for_you_only: expected }));
    let todo = wrong.map((r, i) => i);
    for (let attempt = 0; attempt < 2 && todo.length; attempt++) {
      const fb = await sarvam.chat({ schema: FEEDBACK_SCHEMA, maxTokens: 3000, temperature: attempt ? 0.4 : 0, messages: [
        { role: 'system', content: FEEDBACK_SYSTEM },
        { role: 'user', content: JSON.stringify(todo.map((i) => input[i])) },
      ] });
      const rows = fb.data.items || [];
      const got = todo.map((i, k) => [i, rows.find((f) => f.n === `w${i}`) || rows[k]]).filter(([, f]) => f);
      // Prism checks each hint for a give-away; leaky hints are retried once, then dropped.
      const leaks = await givesAway(got.map(([i, f]) => ({ ...wrong[i], hint: `${f.what_went_wrong || ''} ${f.ask || ''}` })));
      const leads = await leadsRight(got.map(([i, f]) => ({ ...wrong[i], hint: `${f.what_went_wrong || ''} ${f.ask || ''}` })));
      got.forEach(([i, f], k) => { if (!leaks[k] && leads[k] && f.ask?.trim() && f.what_went_wrong?.trim()) fbFor.set(wrong[i], f); });
      todo = todo.filter((i) => !fbFor.has(wrong[i]));
    }
    // A wrong answer whose hints were all rejected still gets a safe, generic prompt for the parent.
    const GENERIC = { what_went_wrong: 'This answer does not look right.', ask: 'Ask your child: how did you get this answer? Can you show me, step by step?' };
    for (const r of wrong) if (!fbFor.has(r)) fbFor.set(r, { ...GENERIC, generic: true });
    // Into the parent's language with Sarvam Translate.
    await Promise.all([...fbFor.entries()].map(async ([r, f]) => {
      const [w, q] = lang.startsWith('en') ? [f.what_went_wrong, f.ask] : await Promise.all([sarvam.translate(f.what_went_wrong, lang), sarvam.translate(f.ask, lang)]);
      fbFor.set(r, { what_went_wrong_en: f.what_went_wrong, ask_en: f.ask, what_went_wrong_local: w, ask_local: q, generic: Boolean(f.generic) });
    }));
  }
  mark('feedback');

  const final = results.map((r, i) => ({ ...r, n: /^[\w.()-]{1,6}$/.test(String(r.n).trim()) ? String(r.n).trim() : String(i + 1), feedback: fbFor.get(r) || null }));
  const right = final.filter((r) => r.status === 'right').length;
  const written = final.filter((r) => r.child_answer && r.child_answer.trim() && r.child_answer !== 'drawing').length;
  return { kind: 'answer_sheet', lang, page: parsed.markdown, items: written ? final : [], right, of: written ? final.length : 0, noAnswers: !written, unsureBelow: UNSURE_BELOW, timings };
}
