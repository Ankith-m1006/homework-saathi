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
          required: ['n', 'question', 'child_answer', 'expected', 'legible'],
          properties: {
            n: { type: 'string' },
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
          type: 'object', additionalProperties: false, required: ['n', 'what_went_wrong_local', 'what_went_wrong_en', 'ask_local', 'ask_en'],
          properties: { n: { type: 'string' }, what_went_wrong_local: { type: 'string' }, what_went_wrong_en: { type: 'string' }, ask_local: { type: 'string' }, ask_en: { type: 'string' } },
        },
      },
    },
  },
};

export function pairsPrompt(answersText, worksheetText) {
  return [
    {
      role: 'system',
      content: `You line up a child's handwritten homework answers with the questions.
Rules:
- One item per question. n is the question number as written ("1", "Q4", "b").
- child_answer: exactly what the child wrote, copied from the OCR text, even if it is wrong. Do not fix it. Empty string if nothing was written.
- legible: false when the OCR text for that answer is garbled, cut off or could be read two ways.
- expected: the correct answer, worked out from the question (and the worksheet when given). Keep it short ("1", "3", "1/3").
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
  const { data } = await sarvam.chat({ messages: pairsPrompt(parsed.markdown, worksheet), schema: PAIRS_SCHEMA, maxTokens: 3000 });
  const items = (data.items || []).slice(0, 20);
  mark('match');

  stage('judging');
  const judged = items.length ? await judge(items) : [];
  const results = judged.map((it) => ({ ...it, status: finalStatus(it) }));
  mark('judge');

  stage('explaining');
  const wrong = results.filter((r) => r.status === 'wrong');
  let feedback = [];
  if (wrong.length) {
    const fb = await sarvam.chat({
      schema: FEEDBACK_SCHEMA, maxTokens: 2500,
      messages: [
        { role: 'system', content: `You help a parent who speaks ${L} help their child fix homework mistakes. For each wrong answer: what_went_wrong in one short ${L} sentence (and in English), guessing the likely slip (added instead of multiplied, swapped numerator and denominator). ask: ONE guiding question in ${L} (and English) that leads the child to find the mistake, using things at home. Never state the correct answer.` },
        { role: 'user', content: JSON.stringify(wrong.map(({ n, question, child_answer, expected }) => ({ n, question, child_answer, expected }))) },
      ],
    });
    feedback = fb.data.items || [];
  }
  mark('feedback');

  const byN = Object.fromEntries(feedback.map((f) => [f.n, f]));
  const final = results.map((r) => ({ ...r, feedback: byN[r.n] || null }));
  const right = final.filter((r) => r.status === 'right').length;
  return { kind: 'answer_sheet', lang, page: parsed.markdown, items: final, right, of: final.length, unsureBelow: UNSURE_BELOW, timings };
}
