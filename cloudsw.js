/* =====================================================================
   (1.1.10, cf) The website's part of "make the projects streamed" (the user, 2026-12-16), for its service worker:
   the site's sw.js takes it in first of all — importScripts('cloudsw.js') — and from then on the player's requests for
   ./cloud-stream/<content id>[/<name>] are answered here: a Range request (bytes=a-b, a-, -n; none: from 0) gets 206
   with the bytes the page that asked has of that file — at most 1 MiB at a time (the player asks again for the rest,
   as players do) — as soon as the page has them: the page's account engine (cloudsync.js stream) fetches the pieces
   under the playhead first, decrypts and checks them, and keeps them in its memory. The page is asked by a message
   ({ t: 'cloud:read', id, cid, a, b }) and answers with the bytes ({ t: 'cloud:bytes', id, bytes, size, type });
   nothing here keeps a byte or sees the account's key. A page asks whether this is here ({ t: 'cloud:hello' } →
   { t: 'cloud:here' }) before it gives a file such an address. Same origin: no CORS question, and the Web Audio graph
   hears it. Everything else goes on to sw.js's own handler as before (this one stops only its own requests).
   ((1.1.11, video) A page this worker doesn't control yet (the first visit before it took over, a reload that skipped
   it) asks with { claim: true }: the worker takes the site's pages first (clients.claim), then answers. A request the
   player gives up (a seek elsewhere) is told to the page ({ t: 'cloud:cancel', id, cid }): it stops waiting for those
   bytes, and what it asked of the account for them no longer holds the line.)
   ===================================================================== */
(function (self) {
  'use strict';
  const PATH = /\/cloud-stream\/([A-Za-z0-9_-]{43})(?:\/[^?#]*)?$/;
  const CHUNK = 1048576;
  const WAIT_MS = 120000; // (a page that never answers: the player is told the file isn't there)
  let seq = 0;
  const waits = new Map();
  self.addEventListener('message', e => {
    const m = e && e.data;
    if (!m || typeof m !== 'object') return;
    if (m.t === 'cloud:hello' && e.source && typeof e.source.postMessage === 'function') {
      // ((1.1.11, video) a page this worker doesn't control yet — a first visit before it took over, a reload that skipped
      // it — asks it to (claim: true): it takes every page of the site, and then says it is here; the page gives its
      // video this worker's address once it is that page's controller (index.html acctSwHello / acctSwWait))
      if (m.claim && self.clients && typeof self.clients.claim === 'function') {
        const go = self.clients.claim().catch(() => {}).then(() => { try { e.source.postMessage({ t: 'cloud:here' }); } catch (x) {} });
        if (typeof e.waitUntil === 'function') e.waitUntil(go);
        return;
      }
      e.source.postMessage({ t: 'cloud:here' });
      return;
    }
    if (m.t === 'cloud:bytes' && waits.has(m.id)) { const w = waits.get(m.id); waits.delete(m.id); w(m); }
  });
  self.addEventListener('fetch', e => {
    const r = e.request;
    if (!r || r.method !== 'GET') return;
    let u;
    try { u = new URL(r.url); } catch (x) { return; }
    if (u.origin !== self.location.origin) return;
    const m = PATH.exec(u.pathname);
    if (!m) return;
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation(); // (sw.js's own handler doesn't see it)
    e.respondWith(answer(e, m[1], r));
  });
  const no = (status, more) => new Response(null, { status, headers: Object.assign({ 'Cache-Control': 'no-store' }, more || {}) });
  async function answer(e, cid, r) {
    let client = null;
    try { client = e.clientId ? await self.clients.get(e.clientId) : null; } catch (x) { client = null; }
    if (!client) return no(404);
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(r.headers.get('Range') || '').trim());
    let a = 0, b = Infinity, suffix = 0;
    if (range && (range[1] !== '' || range[2] !== '')) {
      if (range[1] === '') suffix = Number(range[2]);
      else { a = Number(range[1]); if (range[2] !== '') b = Number(range[2]) + 1; }
    }
    const sig = r.signal && typeof r.signal.addEventListener === 'function' ? r.signal : null;
    const ask = async (x, y) => {
      const id = ++seq;
      const got = new Promise(res => {
        const tm = setTimeout(() => { if (waits.get(id) === done) { waits.delete(id); res(null); } }, WAIT_MS);
        const done = v => { clearTimeout(tm); if (sig) sig.removeEventListener('abort', gone); res(v); };
        // ((1.1.11, video) the player gave this request up (a seek elsewhere): the page stops waiting for those bytes —
        // what it asked of the account for them no longer holds the line
        const gone = () => { if (waits.get(id) !== done) return; waits.delete(id); clearTimeout(tm); try { client.postMessage({ t: 'cloud:cancel', id, cid }); } catch (x2) {} res(null); };
        waits.set(id, done);
        if (sig) { if (sig.aborted) { Promise.resolve().then(gone); } else sig.addEventListener('abort', gone); }
      });
      client.postMessage({ t: 'cloud:read', id, cid, a: x, b: y });
      return got;
    };
    let ans;
    if (suffix) { // (the last n bytes: the size first)
      const head = await ask(0, 0);
      if (!head || !(head.size > 0)) return no(404);
      a = Math.max(0, head.size - suffix);
    }
    ans = await ask(a, Math.min(b, a + CHUNK));
    if (!ans || !(ans.size >= 0)) return no(404);
    const size = ans.size;
    if (a >= size) return no(416, { 'Content-Range': 'bytes */' + size });
    const bytes = ans.bytes instanceof Uint8Array ? ans.bytes : ans.bytes instanceof ArrayBuffer ? new Uint8Array(ans.bytes) : null;
    if (!bytes || !bytes.length) return no(503);
    return new Response(bytes, { status: 206, headers: {
      'Content-Type': ans.type || 'application/octet-stream', 'Content-Length': String(bytes.length), 'Accept-Ranges': 'bytes',
      'Content-Range': 'bytes ' + a + '-' + (a + bytes.length - 1) + '/' + size, 'Cache-Control': 'no-store',
    } });
  }
})(self);
