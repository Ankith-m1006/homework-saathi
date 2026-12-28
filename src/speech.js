// Text tidy-up just before Bulbul speaks it. Found by playing Bulbul's audio back into Saaras (tts-feedback):
// - Kannada amounts ending in round tens lost the tens: 1250 -> "1200", 2350 -> "2300", 12,450 -> "12,400"
//   (1251, 1240, 1205, 3475 were fine). Writing the hundreds and tens in words came back right.
// - "₹125.50" came back as "125 point 5": rupees and paise are now said as rupees and paise.
// - "pp. 45-47 ... Q. 2(a) to 2(d) by Fri." came back as "P P 4547 ... Q 2A to 2 by free".
// Display text is never changed; only what goes to the voice.

const RUPEE = {
  'kn-IN': ['ರೂಪಾಯಿ', 'ಪೈಸೆ'], 'hi-IN': ['रुपये', 'पैसे'], 'mr-IN': ['रुपये', 'पैसे'], 'ta-IN': ['ரூபாய்', 'பைசா'],
  'te-IN': ['రూపాయలు', 'పైసలు'], 'ml-IN': ['രൂപ', 'പൈസ'], 'bn-IN': ['টাকা', 'পয়সা'], 'gu-IN': ['રૂપિયા', 'પૈસા'],
  'pa-IN': ['ਰੁਪਏ', 'ਪੈਸੇ'], 'od-IN': ['ଟଙ୍କା', 'ପଇସା'], 'en-IN': ['rupees', 'paise'],
};

const DAYS = { mon: 'Monday', tue: 'Tuesday', tues: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

export function expandShortForms(text) {
  let t = String(text);
  t = t.replace(/\bpp\.\s*(\d+)\s*[-–]\s*(\d+)/gi, 'pages $1 to $2');
  t = t.replace(/\bpp\.\s*(\d+)/gi, 'pages $1');
  t = t.replace(/\bp\.\s*(\d+)\s*[-–]\s*(\d+)/gi, 'pages $1 to $2');
  t = t.replace(/\bp\.\s*(\d+)/gi, 'page $1');
  t = t.replace(/\bCh\.\s*(\d+)/g, 'Chapter $1');
  t = t.replace(/\bEx\.\s*(\d+)/g, 'Exercise $1');
  t = t.replace(/\bQ\.\s*(\d+)/g, 'Question $1');
  t = t.replace(/\bQs\.\s*/g, 'Questions ');
  t = t.replace(/\b(\d+)\(([a-z])\)/g, '$1 $2');
  t = t.replace(/\b(Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat|Sun)\.(?=\s|$|[,;:!?])/g, (m, d, at, all) => (DAYS[d.toLowerCase()] || d) + (/^\s*$/.test(all.slice(at + m.length)) ? '.' : ''));
  return t;
}

// ---------- Kannada: hundreds and round tens in words ----------
const KN_HUNDREDS = ['', 'ನೂರ', 'ಇನ್ನೂರ', 'ಮುನ್ನೂರ', 'ನಾನೂರ', 'ಐನೂರ', 'ಆರುನೂರ', 'ಏಳುನೂರ', 'ಎಂಟುನೂರ', 'ಒಂಬೈನೂರ'];
const KN_TENS = ['', 'ಹತ್ತು', 'ಇಪ್ಪತ್ತು', 'ಮೂವತ್ತು', 'ನಲವತ್ತು', 'ಐವತ್ತು', 'ಅರವತ್ತು', 'ಎಪ್ಪತ್ತು', 'ಎಂಬತ್ತು', 'ತೊಂಬತ್ತು'];

// 1250 -> "1 ಸಾವಿರದ ಇನ್ನೂರ ಐವತ್ತು"; 250 -> "ಇನ್ನೂರ ಐವತ್ತು"; numbers that don't end in round tens stay digits.
export function knRoundTens(n) {
  if (!Number.isInteger(n) || n < 100 || n >= 10000000) return null;
  const tens = Math.floor(n / 10) % 10, units = n % 10, hundreds = Math.floor(n / 100) % 10, thousands = Math.floor(n / 1000);
  if (units !== 0 || tens === 0) return null;
  const parts = [];
  if (thousands) parts.push(`${thousands} ಸಾವಿರದ`);
  if (hundreds) parts.push(KN_HUNDREDS[hundreds]);
  parts.push(KN_TENS[tens]);
  return parts.join(' ');
}

export function forSpeech(text, lang = 'kn-IN') {
  let t = expandShortForms(text);
  const [rs, ps] = RUPEE[lang] || RUPEE['en-IN'];
  // ₹1,250.50 / Rs. 1,250.50 -> 1250 rupees 50 paise (in the parent's language)
  t = t.replace(/(?:₹|\bRs\.?\s*|\bINR\s*)(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?/g, (m, whole, dec) => {
    const w = whole.replace(/,/g, '');
    const paise = dec ? String(Number(dec.padEnd(2, '0'))) : '';
    return paise && paise !== '0' ? `${w} ${rs} ${paise} ${ps}` : `${w} ${rs}`;
  });
  // a rupee word already written after the amount: "1250 ರೂಪಾಯಿ ರೂಪಾಯಿ" never
  t = t.replace(new RegExp(`(${rs})\\s+(?:${rs}|rupees?|रुपये|रुपए)`, 'g'), '$1');
  if (lang === 'kn-IN') {
    t = t.replace(/(?<![\d.,/:])(\d{1,3}(?:,\d{2,3})+|\d{3,7})(?![\d.,/:])/g, (m) => knRoundTens(Number(m.replace(/,/g, ''))) || m);
  }
  return t;
}
