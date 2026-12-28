// Feature 2: the whole page in my language. Sarvam Vision's reading of the page (markdown, so headings,
// lists and blanks keep their place) goes through Sarvam document translation.
import * as sarvam from './sarvam.js';
import { LANGS } from './explain.js';

export const guidelines = (lang) => `This is a primary-school homework page, translated so a parent who reads ${LANGS[lang] || 'their language'} can follow it.
Keep every number, fraction, blank (____) and question number exactly as written.
After each English school term (numerator, denominator, fraction, noun, verb, photosynthesis...), keep the English word in brackets once, e.g. ಅಂಶ (numerator).
Plain, simple words. Keep markdown headings and lists.`;

export async function translatePage(pageMd, { lang = 'kn-IN', source = 'en-IN', stage = () => {} } = {}) {
  stage('translating');
  if (!pageMd.trim()) throw new Error('empty page');
  // Already in the parent's language (a Kannada-medium page for a Kannada parent): nothing to translate.
  if (source === lang) return { lang, translated: pageMd, same: true, timings: { translate: 0 } };
  const out = await sarvam.translateDocument(pageMd, { target: lang, source: sarvam.docLang(source), guidelines: guidelines(lang) });
  return { lang, translated: out.text, timings: { translate: out.ms } };
}
