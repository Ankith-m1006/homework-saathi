// Features 8 and 9: weak spots and the parent's word bank.
// - Weak spots: mistakes from answer checks are grouped by concept (the label comes from 105B with each hint).
//   One tap makes 3 fresh questions at the same level (105B); the child's answers are judged by Sarvam Prism.
// - Word bank: the English school words the parent met this week; a quiz asks what a word means and Prism
//   decides whether the parent's own-language answer matches the meaning.
import * as sarvam from './sarvam.js';
import { LANGS } from './explain.js';
import { judge, finalStatus, verifyKeys } from './check.js';

export const PRACTICE_SCHEMA = {
  name: 'practice',
  schema: {
    type: 'object', additionalProperties: false, required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['question', 'question_local', 'expected'],
          properties: { question: { type: 'string' }, question_local: { type: 'string' }, expected: { type: 'string' } },
        },
      },
    },
  },
};

export async function makePractice({ concept, examples = [], lang = 'kn-IN' }) {
  const L = LANGS[lang] || 'Kannada';
  const { data } = await sarvam.chat({
    schema: PRACTICE_SCHEMA, maxTokens: 1500, temperature: 0.6,
    messages: [
      { role: 'system', content: `You write practice questions for a primary-school child, for the parent to ask out loud at home.
Make exactly 4 NEW questions on the concept given, at the same level as the examples (same kind of numbers), each different from the examples.
If the concept is a revision of several topics, spread the questions across ALL the topics named, at least one per topic.
question: short English, as on a worksheet. question_local: the same question in simple spoken ${L}, using things at home (rotis, coins, marbles). expected: the short correct answer ("3", "1/3").` },
      { role: 'user', content: JSON.stringify({ concept, examples: examples.slice(0, 4) }) },
    ],
  });
  // Only questions whose answer a second, independent pass agrees with are kept.
  const tidy = (q) => String(q).replace(/^\s*(examples?:\s*)?(q?\d+[.)]\s*)?/i, '').replace(/\s*_{2,}\s*/g, ' ').trim();
  const key = (q) => tidy(q).toLowerCase().replace(/\W+/g, '');
  const seen = new Set(examples.map(key));
  const items = (data.items || []).map((q) => ({ ...q, question: tidy(q.question), question_local: tidy(q.question_local) }))
    .filter((q) => { const k = key(q.question); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4);
  const ok = await verifyKeys(items);
  const n = /^revision of/i.test(concept) ? 4 : 3;
  return { concept, items: items.filter((_, i) => ok[i]).slice(0, n), dropped: ok.filter((x) => !x).length };
}

// items: [{question, expected, child_answer}] -> Prism verdicts with the same "unsure" rule as answer checks.
export async function checkPractice(items) {
  const clean = items.slice(0, 5).map((i) => ({ question: String(i.question || '').slice(0, 300), expected: String(i.expected || '').slice(0, 60), child_answer: String(i.child_answer || '').slice(0, 120), legible: true }));
  const judged = await judge(clean);
  return judged.map((it) => ({ ...it, status: finalStatus(it) }));
}

// Word quiz: does the parent's answer (any language, typed or spoken) mean the same as the meaning we showed?
export async function checkWord({ word, meaning, answer }) {
  const out = await sarvam.decide({
    state: 'A parent is learning English school words used in their child\'s homework.',
    questions: {
      w: {
        type: 'choice',
        instructions: `English school word: "${word}"\nMeaning taught: "${meaning}"\nThe parent said it means: "${answer}"\nThe parent may answer in any Indian language, in any script, or mix languages. Judge only the idea, not the wording.`,
        criteria: {
          right: 'The answer gives the same idea as the meaning taught, even in other words or another language.',
          wrong: 'The answer describes something else (for example the meaning of a different school word, like bottom number instead of top number), is only partly right, or says they do not know.',
        },
      },
    },
  });
  const a = out.answers?.w || {};
  // Low confidence is shown as "almost": the parent gets the meaning again instead of a hard "wrong".
  const verdict = a.choice === 'right' && (a.confidence ?? 0) >= 0.6 ? 'right' : a.choice === 'right' ? 'almost' : 'wrong';
  return { verdict, confidence: a.confidence ?? 0 };
}
