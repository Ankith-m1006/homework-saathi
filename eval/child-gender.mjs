// One-off: does Sarvam Translate pick a gender for "your child"? Same hint lines into every language.
import * as s from '../src/sarvam.js';
s.loadEnv();
const lines = ['Ask your child: how did you get this answer?', 'Ask your child to count the coins again.'];
for (const l of ['ta-IN', 'te-IN', 'ml-IN', 'mr-IN', 'bn-IN', 'gu-IN', 'pa-IN', 'od-IN']) console.log(l, (await Promise.all(lines.map((x) => s.translate(x, l)))).join(' || '));
