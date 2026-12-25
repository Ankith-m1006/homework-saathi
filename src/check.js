// Feature 3: check answers. Photo of the child's written answers ->
// Sarvam Vision reads the handwriting -> Sarvam 105B lines up each question with the child's answer and works out the
// expected answer from the worksheet -> Sarvam Prism decides right / wrong / unreadable with probabilities ->
// below the confidence line the parent is asked to check it themselves -> 105B writes what went wrong and one
// guiding question for the parent to ask. Sarvam 105B has no image input, so Vision does all the reading.
import * as sarvam from './sarvam.js';
import { LANGS } from './explain.js';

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
Return one item per wrong answer, with n copied exactly from the input.
what_went_wrong: one short sentence on why the child's answer does not fit, without giving the right answer. Name a cause ONLY when the child's answer clearly shows it; never invent working the child did not write.
ask: ONE guiding question that leads the child to find the mistake, using things at home (rotis, coins, cups). It needs thinking or counting, not yes/no, and it must not contain the right answer.
Never state, hint at, or confirm the correct answer anywhere.`;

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
      instructions: `Question: ${it.question}\nExpected answer: ${it.expected}\nChild's answer (read from handwriting by OCR${it.legible ? '' : ', the OCR flagged it as hard to read'}): ${it.child_answer || '(blank)'}\nIs the child's answer correct? Treat equivalent forms as correct (0.5 = 1/2, "one" = 1).`,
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
export const LEAK_ABOVE = 0.5;
export async function givesAway(rows) {
  if (!rows.length) return [];
  const questions = {};
  rows.forEach((r, i) => { questions[`h${i}`] = { type: 'noul', instructions: `Homework question: ${r.question}\nCorrect answer: ${r.expected}\nHint written for the child: "${r.hint}"\nDoes the hint state or directly give away the correct answer?` }; });
  const out = await sarvam.decide({ state: 'Checking that homework hints guide the child without giving the answer.', questions });
  return rows.map((r, i) => (out.answers?.[`h${i}`]?.noul ?? 1) > LEAK_ABOVE);
}

export function finalStatus(it) {
  if (it.expected === 'drawing') return 'look';
  if (it.verdict === 'unreadable' || it.confidence < UNSURE_BELOW) return 'unsure';
  return it.verdict; // right | wrong
}

export async function checkAnswers(image, { mime = 'image/jpeg', lang = 'kn-IN', worksheet = '', stage = () => {} } = {}) {
  const t0 = Date.now();
  const timings = {};
  const mark = (k) => { timings[k] = Date.now() - t0; };
  const L = LANGS[lang] || 'Kannada';

  stage('reading');
  const parsed = await sarvam.visionParse(image, { mime, filename: mime.includes('png') ? 'answers.png' : 'answers.jpg', contentType: 'handwritten' });
  mark('vision');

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
  const judged = items.length ? await judge(items) : [];
  const results = judged.map((it) => ({ ...it, status: finalStatus(it) }));
  mark('judge');

  stage('explaining');
  const wrong = results.filter((r) => r.status === 'wrong');
  const fbFor = new Map();
  if (wrong.length) {
    const input = wrong.map(({ question, child_answer }, i) => ({ n: `w${i}`, question, child_answer }));
    let todo = wrong.map((r, i) => i);
    for (let attempt = 0; attempt < 2 && todo.length; attempt++) {
      const fb = await sarvam.chat({ schema: FEEDBACK_SCHEMA, maxTokens: 2000, temperature: attempt ? 0.4 : 0, messages: [
        { role: 'system', content: FEEDBACK_SYSTEM },
        { role: 'user', content: JSON.stringify(todo.map((i) => input[i])) },
      ] });
      const rows = fb.data.items || [];
      const got = todo.map((i, k) => [i, rows.find((f) => f.n === `w${i}`) || rows[k]]).filter(([, f]) => f);
      // Prism checks each hint for a give-away; leaky hints are retried once, then dropped.
      const leaks = await givesAway(got.map(([i, f]) => ({ ...wrong[i], hint: `${f.what_went_wrong} ${f.ask}` })));
      got.forEach(([i, f], k) => { if (!leaks[k]) fbFor.set(wrong[i], f); });
      todo = todo.filter((i) => !fbFor.has(wrong[i]));
    }
    // Into the parent's language with Sarvam Translate.
    await Promise.all([...fbFor.entries()].map(async ([r, f]) => {
      const [w, q] = lang.startsWith('en') ? [f.what_went_wrong, f.ask] : await Promise.all([sarvam.translate(f.what_went_wrong, lang), sarvam.translate(f.ask, lang)]);
      fbFor.set(r, { what_went_wrong_en: f.what_went_wrong, ask_en: f.ask, what_went_wrong_local: w, ask_local: q });
    }));
  }
  mark('feedback');

  const final = results.map((r, i) => ({ ...r, n: /^[\w.()-]{1,6}$/.test(String(r.n).trim()) ? String(r.n).trim() : String(i + 1), feedback: fbFor.get(r) || null }));
  const right = final.filter((r) => r.status === 'right').length;
  const written = final.filter((r) => r.child_answer && r.child_answer.trim() && r.child_answer !== 'drawing').length;
  return { kind: 'answer_sheet', lang, page: parsed.markdown, items: written ? final : [], right, of: written ? final.length : 0, noAnswers: !written, unsureBelow: UNSURE_BELOW, timings };
}
