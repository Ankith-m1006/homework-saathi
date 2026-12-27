// Live captions: the parent sees their words while they speak.
// The browser opens a WebSocket to /api/live and sends raw 16 kHz mono 16-bit PCM as binary frames,
// then the text "end". We relay it to Sarvam's realtime Saaras v4 (the key never reaches the browser)
// and send back only {type:'partial'|'final', text, language}. The recording itself still goes to the
// normal REST call when the button is let go, so captions are display only and can fail safely.
// No dependencies: a minimal WebSocket server (RFC 6455) for this one route; Node's global WebSocket upstream.
import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const UPSTREAM = 'wss://api.sarvam.ai/speech-to-text-realtime/ws?model=saaras:v4&mode=codemix&sample_rate=16000&encoding=linear16&language_code=';
export const MAX_AUDIO_BYTES = 16000 * 2 * 30; // 30 s of audio
const MAX_SESSION_MS = 40000;

export const acceptKey = (k) => createHash('sha1').update(k + GUID).digest('base64');

export function encodeFrame(text) {
  const p = Buffer.from(text);
  const head = p.length < 126 ? Buffer.from([0x81, p.length])
    : p.length < 65536 ? Buffer.from([0x81, 126, p.length >> 8, p.length & 255])
    : (() => { const h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(p.length), 2); return h; })();
  return Buffer.concat([head, p]);
}

// Parse as many complete client frames as the buffer holds. Returns { frames:[{op, data}], rest }.
export function parseFrames(buf) {
  const frames = [];
  let off = 0;
  for (;;) {
    if (buf.length - off < 2) break;
    const op = buf[off] & 0x0f, masked = buf[off + 1] & 0x80;
    let len = buf[off + 1] & 0x7f, p = off + 2;
    if (len === 126) { if (buf.length - p < 2) break; len = buf.readUInt16BE(p); p += 2; }
    else if (len === 127) { if (buf.length - p < 8) break; len = Number(buf.readBigUInt64BE(p)); p += 8; }
    const mask = masked ? buf.subarray(p, p + 4) : null;
    if (masked) p += 4;
    if (buf.length - p < len) break;
    const data = Buffer.from(buf.subarray(p, p + len));
    if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
    frames.push({ op, data });
    off = p + len;
  }
  return { frames, rest: buf.subarray(off) };
}

const LANG_OK = /^(auto|unknown|[a-z]{2}-IN)$/;

// Attach to an http.Server. `gate(req)` returns null to allow, or an error string (spend caps).
export function attachLive(server, { key, gate = () => null, Upstream = globalThis.WebSocket, upstreamUrl = UPSTREAM } = {}) {
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/api/live' || !req.headers['sec-websocket-key'] || !Upstream) { socket.destroy(); return; }
    const k = key();
    const blocked = !k ? 'no key' : gate(req);
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${acceptKey(req.headers['sec-websocket-key'])}\r\n\r\n`);
    const say = (o) => { if (!socket.destroyed) socket.write(encodeFrame(JSON.stringify(o))); };
    const close = () => { if (!socket.destroyed) { socket.write(Buffer.from([0x88, 0])); socket.end(); } };
    if (blocked) { say({ type: 'off', why: blocked }); return close(); }

    // Odia is or-IN on this endpoint (od-IN elsewhere).
    let lang = url.searchParams.get('lang') || 'auto';
    if (lang === 'od-IN') lang = 'or-IN';
    if (!LANG_OK.test(lang) || lang === 'unknown') lang = 'auto';

    const up = new Upstream(upstreamUrl + lang, [`api-subscription-key.${k}`]);
    const queue = [];
    let sent = 0, ended = false, buf = Buffer.alloc(0);
    const toUp = (o) => { if (up.readyState === 1) up.send(JSON.stringify(o)); else queue.push(o); };
    const finish = () => { if (!ended) { ended = true; toUp({ event: 'end' }); } };
    const timer = setTimeout(() => { finish(); setTimeout(close, 3000).unref(); }, MAX_SESSION_MS);
    timer.unref?.();

    up.onopen = () => { for (const o of queue.splice(0)) up.send(JSON.stringify(o)); };
    up.onmessage = (m) => {
      let e; try { e = JSON.parse(String(m.data)); } catch { return; }
      if (e.event === 'transcript.partial' || e.event === 'transcript.final') {
        say({ type: e.event === 'transcript.final' ? 'final' : 'partial', i: e.utterance_idx ?? 0, text: String(e.text || ''), language: e.language || '' });
      } else if (e.event === 'session.end') close();
    };
    up.onerror = () => { say({ type: 'off', why: 'upstream' }); close(); };
    up.onclose = () => close();

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const { frames, rest } = parseFrames(buf);
      buf = Buffer.from(rest);
      for (const f of frames) {
        if (f.op === 0x2 && !ended) { // audio
          if (sent + f.data.length > MAX_AUDIO_BYTES) { finish(); continue; }
          sent += f.data.length;
          toUp({ event: 'audio_input', audio: f.data.toString('base64') });
        } else if (f.op === 0x1 && f.data.toString() === 'end') finish();
        else if (f.op === 0x8) { finish(); setTimeout(close, 3000).unref(); }
        else if (f.op === 0x9) socket.write(Buffer.concat([Buffer.from([0x8a, f.data.length]), f.data]));
      }
    });
    const cleanup = () => { clearTimeout(timer); try { if (up.readyState <= 1) up.close(); } catch {} };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });
}
