import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { attachLive, acceptKey, encodeFrame, parseFrames, MAX_AUDIO_BYTES } from '../src/live.js';

test('live: handshake key matches RFC 6455 example', () => {
  assert.equal(acceptKey('dGhlIHNhbXBsZSBub25jZQ=='), 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
});

test('live: frames round-trip (short, 16-bit and masked lengths)', () => {
  for (const n of [5, 300, 70000]) {
    const { frames, rest } = parseFrames(encodeFrame('x'.repeat(n)));
    assert.equal(frames.length, 1); assert.equal(frames[0].op, 1); assert.equal(frames[0].data.length, n); assert.equal(rest.length, 0);
  }
  const mask = [1, 2, 3, 4], payload = Buffer.from('end');
  const masked = Buffer.concat([Buffer.from([0x81, 0x80 | 3, ...mask]), Buffer.from(payload.map((b, i) => b ^ mask[i & 3]))]);
  assert.equal(parseFrames(masked).frames[0].data.toString(), 'end');
  assert.equal(parseFrames(masked.subarray(0, 5)).frames.length, 0); // incomplete frame waits
});

// A stand-in for Sarvam's realtime endpoint: echoes one partial per audio chunk, a final on end.
class FakeSarvam {
  static last = null;
  constructor(url, protocols) { this.url = url; this.protocols = protocols; this.readyState = 0; this.got = []; FakeSarvam.last = this; setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 20); }
  send(s) {
    const e = JSON.parse(s); this.got.push(e);
    if (e.event === 'audio_input') this.onmessage?.({ data: JSON.stringify({ event: 'transcript.partial', utterance_idx: 0, text: `chunk ${this.got.length}` }) });
    if (e.event === 'end') {
      this.onmessage?.({ data: JSON.stringify({ event: 'transcript.final', utterance_idx: 0, text: 'ಈ fraction ಅಂದ್ರೆ ಏನು?', language: 'kn-IN' }) });
      this.onmessage?.({ data: JSON.stringify({ event: 'session.end' }) });
    }
  }
  close() { this.readyState = 3; }
}

function serve(opts) {
  const server = http.createServer((q, r) => r.end());
  attachLive(server, { key: () => 'k-test', Upstream: FakeSarvam, ...opts });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

test('live: relays audio and returns partial then final; key stays on the server', async () => {
  const server = await serve();
  const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/live?lang=od-IN`);
  const got = [];
  await new Promise((done) => {
    ws.onopen = () => { ws.send(new Int16Array(1600).buffer); ws.send(new Int16Array(1600).buffer); ws.send('end'); };
    ws.onmessage = (m) => got.push(JSON.parse(m.data));
    ws.onclose = done;
  });
  server.close();
  assert.deepEqual(got.map((g) => g.type), ['partial', 'partial', 'final']);
  assert.equal(got.at(-1).text, 'ಈ fraction ಅಂದ್ರೆ ಏನು?');
  assert.ok(FakeSarvam.last.url.endsWith('language_code=or-IN')); // Odia code differs on this endpoint
  assert.deepEqual(FakeSarvam.last.protocols, ['api-subscription-key.k-test']);
  assert.equal(FakeSarvam.last.got[0].audio.length, Buffer.alloc(3200).toString('base64').length);
  assert.ok(!JSON.stringify(got).includes('k-test'));
});

test('live: spend cap says off and opens no upstream; audio over 30 s is not forwarded', async () => {
  FakeSarvam.last = null;
  let server = await serve({ gate: () => 'cap' });
  let ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/live`);
  const msgs = [];
  await new Promise((done) => { ws.onmessage = (m) => msgs.push(JSON.parse(m.data)); ws.onclose = done; });
  server.close();
  assert.deepEqual(msgs, [{ type: 'off', why: 'cap' }]);
  assert.equal(FakeSarvam.last, null);

  server = await serve();
  ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/live`);
  await new Promise((done) => {
    ws.onopen = () => { const big = new Uint8Array(32000); for (let s = 0; s <= MAX_AUDIO_BYTES; s += big.length) ws.send(big); };
    ws.onclose = done;
  });
  server.close();
  const audio = FakeSarvam.last.got.filter((e) => e.event === 'audio_input').length;
  assert.equal(audio, MAX_AUDIO_BYTES / 32000);
  assert.equal(FakeSarvam.last.got.at(-1).event, 'end');
});
