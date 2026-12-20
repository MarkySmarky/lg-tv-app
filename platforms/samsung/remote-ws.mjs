// A tiny WebSocket client for the Samsung remote API (wss://<tv>:8002). Node's built-in WebSocket
// connects but the TV never answers it; this plain one (no extensions, masked frames, answers pings)
// is what worked on a 2018 Samsung TV.
import tls from 'node:tls';
import crypto from 'node:crypto';

function frame(op, payload) {
  const p = Buffer.from(payload), mask = crypto.randomBytes(4);
  const head = p.length < 126
    ? Buffer.from([0x80 | op, 0x80 | p.length])
    : Buffer.from([0x80 | op, 0x80 | 126, p.length >> 8, p.length & 255]);
  const body = Buffer.alloc(p.length);
  for (let i = 0; i < p.length; i++) body[i] = p[i] ^ mask[i % 4];
  return Buffer.concat([head, mask, body]);
}

// connect({ host, path, timeout }) → { next(): Promise<object>, send(obj), close() }
export function connect({ host, port = 8002, path, timeout = 30000 }) {
  return new Promise((resolve, reject) => {
    const queue = [], waiting = [];
    let upgraded = false;
    const s = tls.connect({ host, port, rejectUnauthorized: false }, () => s.write(
      `GET ${path} HTTP/1.1\r\nHost: ${host}:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
      `Sec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`));
    const deliver = (msg) => (waiting.length ? waiting.shift()(msg) : queue.push(msg));
    s.on('data', (d) => {
      if (!upgraded) {
        const end = d.indexOf('\r\n\r\n');
        if (end < 0) return;
        upgraded = true;
        resolve(session);
        d = d.subarray(end + 4);
        if (!d.length) return;
      }
      let len = d[1] & 127, off = 2;
      if (len === 126) { len = d.readUInt16BE(2); off = 4; }
      const payload = d.subarray(off, off + len);
      if ((d[0] & 15) === 9) { s.write(frame(0xA, payload)); return; } // ping → pong
      try { deliver(JSON.parse(payload.toString())); } catch (e) { /* not a JSON text frame */ }
    });
    s.on('error', reject);
    s.setTimeout(timeout, () => { s.destroy(); reject(new Error('The TV did not answer on port 8002')); });
    const session = {
      next: () => new Promise((r) => (queue.length ? r(queue.shift()) : waiting.push(r))),
      send: (obj) => s.write(frame(1, JSON.stringify(obj))),
      close: () => s.end(),
    };
  });
}
