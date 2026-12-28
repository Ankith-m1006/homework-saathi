// One-off: how Sarvam Vision reads a Kannada-medium page with language en-IN vs kn-IN.
import { readFileSync } from 'node:fs';
import * as s from '../src/sarvam.js';
s.loadEnv();
const img = readFileSync(process.argv[2]);
for (const language of ['en-IN', 'kn-IN']) { const t = Date.now(); const r = await s.visionParse(img, { mime: 'image/png', filename: 'p.png', language, contentType: 'mixed' }); console.log(language, Date.now() - t, 'ms\n' + r.markdown.slice(0, 260) + '\n---'); }
