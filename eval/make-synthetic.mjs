// Builds a SYNTHETIC eval set: printed worksheets with known answers, and answer sheets written in handwriting
// FONTS (not real handwriting) with planted mistakes. Real NCERT pages and real handwritten sheets come later.
// Run: node eval/make-synthetic.mjs   -> eval/synthetic/{ws-*.png, ans-*.png, truth.json}
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const OUT = new URL('./synthetic/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Each worksheet: title, subject, 5 questions with the right answer and a plausible wrong answer a child might write.
const SHEETS = [
  { id: 'fractions', subject: 'Maths', title: 'Fractions · Worksheet 4.2', qs: [['What is half of 10?', '5', '20'], ['1/4 + 1/4 = ?', '1/2', '2/8'], ['What is 1/3 of 9?', '3', '12'], ['Which is bigger, 1/2 or 1/6?', '1/2', '1/6'], ['Write the denominator of 3/7.', '7', '3']] },
  { id: 'multiply', subject: 'Maths', title: 'Multiplication · Exercise 3', qs: [['6 x 7 = ?', '42', '48'], ['9 x 4 = ?', '36', '32'], ['8 x 8 = ?', '64', '56'], ['12 x 3 = ?', '36', '35'], ['5 x 11 = ?', '55', '51']] },
  { id: 'placevalue', subject: 'Maths', title: 'Place value · Worksheet 2', qs: [['What is the place value of 4 in 3,482?', '400', '4'], ['Write 2,000 + 300 + 5 as a number.', '2305', '2350'], ['Which is greater, 4,099 or 4,190?', '4190', '4099'], ['Round 67 to the nearest ten.', '70', '60'], ['How many tens are in 250?', '25', '5']] },
  { id: 'money', subject: 'Maths', title: 'Money · Exercise 5', qs: [['Rs 45 + Rs 30 = ?', 'Rs 75', 'Rs 65'], ['A pen costs Rs 12. What do 3 pens cost?', 'Rs 36', 'Rs 15'], ['You pay Rs 50 for a Rs 35 book. What change do you get?', 'Rs 15', 'Rs 25'], ['How many 5-rupee coins make Rs 40?', '8', '10'], ['Rs 100 - Rs 64 = ?', 'Rs 36', 'Rs 46']] },
  { id: 'time', subject: 'Maths', title: 'Time · Worksheet 6', qs: [['How many minutes are in 1 hour?', '60', '100'], ['How many days are in a week?', '7', '5'], ['It is 3:00. What time will it be in 2 hours?', '5:00', '1:00'], ['How many hours are in a day?', '24', '12'], ['Which month comes after March?', 'April', 'May']] },
  { id: 'water', subject: 'EVS', title: 'Our water · EVS Chapter 3', qs: [['Name one source of water.', 'river', 'tree'], ['Water turns into ice when it is very ___.', 'cold', 'hot'], ['Should we leave the tap running while brushing? (yes/no)', 'no', 'yes'], ['What do we call water falling from clouds?', 'rain', 'snowman'], ['Do plants need water? (yes/no)', 'yes', 'no']] },
  { id: 'nouns', subject: 'English', title: 'Nouns · Grammar Worksheet', qs: [['Write the plural of "child".', 'children', 'childs'], ['Is "Bengaluru" a common noun or a proper noun?', 'proper noun', 'common noun'], ['Write the plural of "box".', 'boxes', 'boxs'], ['Pick the noun: run, happy, table', 'table', 'happy'], ['Write the opposite of "big".', 'small', 'tall']] },
  { id: 'opposites', subject: 'English', title: 'Opposites · Exercise 4', qs: [['Opposite of "hot"', 'cold', 'warm'], ['Opposite of "day"', 'night', 'sun'], ['Opposite of "open"', 'close', 'door'], ['Opposite of "up"', 'down', 'top'], ['Opposite of "happy"', 'sad', 'glad']] },
];
const FONTS = [['Caveat', 46], ['Indie Flower', 38], ['Patrick Hand', 40], ['Kalam', 36]];

// Plan: for each sheet, which answers are wrong (0-2 per sheet) and which are messy (scribbled over, unreadable).
const PLAN = [[[3], []], [[0], [4]], [[1, 2], []], [[], [3]], [[4], []], [[1], []], [[0, 3], []], [[], []]];

const page = (body, w) => `<!doctype html><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=${FONTS.map((f) => f[0].replace(/ /g, '+')).join('&family=')}&display=swap" rel="stylesheet"><style>*{box-sizing:border-box}body{margin:0;width:${w}px}${body.css}</style>${body.html}`;
function shoot(html, file, w, h) {
  const tmp = `${OUT}/_tmp.html`;
  writeFileSync(tmp, html);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=${w},${h}`, '--virtual-time-budget=4000', `--screenshot=${file}`, `file://${tmp}`], { stdio: 'ignore' });
}

const truth = [];
SHEETS.forEach((s, k) => {
  const ws = { css: 'body{padding:60px 80px;font:28px/1.5 Georgia,serif;background:#fbfaf6;color:#111}h1{font-size:40px;margin:0 0 6px}ol li{margin:14px 0}.b{display:inline-block;border-bottom:2px solid #111;width:140px}',
    html: `<h1>${s.title}</h1><div>Class 4 · ${s.subject}</div><h3>Exercise</h3><ol>${s.qs.map((q) => `<li>${q[0]} <span class="b"></span></li>`).join('')}</ol>` };
  shoot(page(ws, 1240), `${OUT}/ws-${s.id}.png`, 1240, 900);
  const [wrong, messy] = PLAN[k];
  const [font, size] = FONTS[k % FONTS.length];
  const tilt = (k % 3) - 1;
  const lines = s.qs.map((q, i) => {
    if (messy.includes(i)) return `<div>${i + 1}) <span class="x">${q[1]}</span></div>`;
    return `<div>${i + 1}) ${wrong.includes(i) ? q[2] : q[1]}</div>`;
  });
  const ans = { css: `body{padding:60px 80px;background:#fdfdf7 repeating-linear-gradient(#fdfdf7 0 ${size + 16}px,#9db7e0 ${size + 16}px ${size + 18}px);font:${size}px/${size + 18}px '${font}',cursive;color:#1b2a6b;transform:rotate(${tilt * 0.8}deg)}.x{position:relative;filter:blur(1.2px)}.x::after{content:"";position:absolute;left:-6px;right:-6px;top:45%;height:5px;background:#1b2a6b;transform:rotate(-8deg)}`,
    html: `<div>Name: Riya · ${s.title.split(' · ')[0]}</div>${lines.join('')}` };
  shoot(page(ans, 1000), `${OUT}/ans-${s.id}.png`, 1000, 560);
  truth.push({ id: s.id, subject: s.subject, font, worksheet: `${s.title}\nClass 4 · ${s.subject}\n\nExercise\n${s.qs.map((q, i) => `${i + 1}. ${q[0]} ____`).join('\n')}`,
    items: s.qs.map((q, i) => ({ n: String(i + 1), question: q[0], expected: q[1], written: messy.includes(i) ? '(scribbled over)' : wrong.includes(i) ? q[2] : q[1], truth: messy.includes(i) ? 'unreadable' : wrong.includes(i) ? 'wrong' : 'right' })) });
});
writeFileSync(`${OUT}/truth.json`, JSON.stringify(truth, null, 1));
console.log(`${truth.length} worksheets + ${truth.length} answer sheets in ${OUT}`);
console.log('planted:', truth.flatMap((t) => t.items).reduce((a, i) => ({ ...a, [i.truth]: (a[i.truth] || 0) + 1 }), {}));
