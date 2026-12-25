import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzip } from '../src/sarvam.js';
import { pickKind, explainPrompt, EXPLAIN_SCHEMA } from '../src/explain.js';

test('unzip reads stored and deflated entries', () => {
  const d = mkdtempSync(join(tmpdir(), 'hs-'));
  writeFileSync(join(d, 'page.md'), '# Fractions\n'.repeat(50));
  writeFileSync(join(d, 'a.txt'), 'x');
  execFileSync('zip', ['-q', '-X', join(d, 'out.zip'), 'page.md'], { cwd: d });
  execFileSync('zip', ['-q', '-X', '-0', join(d, 'out.zip'), 'a.txt'], { cwd: d });
  const files = unzip(readFileSync(join(d, 'out.zip')));
  assert.equal(files['page.md'].toString(), '# Fractions\n'.repeat(50));
  assert.equal(files['a.txt'].toString(), 'x');
});

test('pickKind accepts common classify shapes', () => {
  assert.equal(pickKind({ label: 'Worksheet' }), 'worksheet');
  assert.equal(pickKind([{ type: 'textbook' }]), 'textbook');
  assert.equal(pickKind({ pages: [{ label: 'answer_sheet' }] }), 'answer_sheet');
  assert.equal(pickKind({ type: 'classify', result: { type: 'textbook', confidence: 0.97 } }), 'textbook');
  assert.equal(pickKind(null), null);
});

test('prompt names the parent language and keeps the page', () => {
  const m = explainPrompt('What is half of 6?', 'worksheet', 'hi-IN');
  assert.match(m[0].content, /Hindi/);
  assert.match(m[0].content, /never just hand over the answers/);
  assert.match(m[1].content, /half of 6/);
});

test('schema is strict: every property required, no extras', () => {
  const walk = (s) => {
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
      Object.values(s.properties).forEach(walk);
    }
    if (s.type === 'array') walk(s.items);
  };
  walk(EXPLAIN_SCHEMA.schema);
});
