// (1.1.10) websing: copied from Cantora src/synth/diffsinger/ort-worker.js
// onnxruntime-web worker for the main-thread DiffSinger frontend (module worker, no DOM; started by ort-remote.js):
// the duration models (linguistic encoder + duration predictor, 10-40 MB each) are created and run here, so
// neither loading a model (seconds of WASM work on the calling thread, measured as 1.9-2.4 s long frames on the
// page) nor a duration run blocks the UI.
//
//   main -> worker: { id, op: 'load', numThreads? }                      start ORT
//                   { id, op: 'session', url, numThreads? }               -> { sid, inputNames, outputNames, info }
//                   { id, op: 'run', sid, feeds: { name: { type, data, dims } } }   -> { outputs: { name: tensor } }
//                   { id, op: 'release', prefix? }                         release sessions (all / url prefix)
//                   { id, op: 'status' }                                   -> ortStatus()
//   worker -> main: { type: 'ready' } once, then { id, ok: true, out } | { id, ok: false, message, timeout, transient }
import { loadOrt, getSession, runSession, releaseSessions, inputInfo, sessionOrt, ortStatus } from './ort.js';
import { isTransientError } from './dsfs.js';

/** sid -> { session, url } */
const bySid = new Map();
/** session -> sid */
const sidOf = new WeakMap();
let nextSid = 0;

function plainTensor(t) {
  let data = t?.data;
  // never hand out a view of shared (WASM) memory: it could change after the reply
  if (data && typeof SharedArrayBuffer !== 'undefined' && data.buffer instanceof SharedArrayBuffer) data = data.slice();
  return { type: t?.type, data, dims: Array.from(t?.dims || []) };
}

async function handle(op, a) {
  switch (op) {
    case 'load':
      await loadOrt({ numThreads: a.numThreads });
      return { transfer: [], out: true };
    case 'session': {
      const s = await getSession(a.url, { numThreads: a.numThreads });
      let sid = sidOf.get(s);
      if (!sid) {
        sid = ++nextSid;
        sidOf.set(s, sid);
        bySid.set(sid, { session: s, url: String(a.url) });
      }
      return { transfer: [], out: { sid, inputNames: [...(s.inputNames || [])], outputNames: [...(s.outputNames || [])], info: [...inputInfo(s)] } };
    }
    case 'run': {
      const e = bySid.get(a.sid);
      if (!e) {
        const err = new Error('This AI model was released; it is loaded again for the next phrase.');
        err.code = 'ORT_SESSION_GONE';
        throw err;
      }
      const ort = sessionOrt(e.session) || (await loadOrt({ numThreads: a.numThreads }));
      const feeds = {};
      for (const [name, t] of Object.entries(a.feeds || {})) feeds[name] = new ort.Tensor(t.type, t.data, t.dims);
      const res = await runSession(e.session, feeds);
      const outputs = {};
      const transfer = [];
      for (const [name, t] of Object.entries(res || {})) {
        outputs[name] = plainTensor(t);
        const buf = t?.data?.buffer;
        if (buf instanceof ArrayBuffer && !transfer.includes(buf)) transfer.push(buf);
      }
      return { transfer, out: { outputs } };
    }
    case 'release': {
      const prefix = a.prefix ? String(a.prefix) : '';
      await releaseSessions(prefix || undefined);
      for (const [sid, e] of [...bySid]) if (!prefix || e.url.startsWith(prefix)) bySid.delete(sid);
      return { transfer: [], out: true };
    }
    case 'status':
      return { transfer: [], out: ortStatus() };
    default:
      throw new Error(`Unknown request "${op}"`);
  }
}

self.addEventListener('message', async (e) => {
  const { id, op, ...a } = e.data || {};
  if (id == null) return;
  try {
    const { out, transfer } = await handle(op, a);
    try {
      self.postMessage({ id, ok: true, out }, transfer);
    } catch {
      self.postMessage({ id, ok: true, out }); // a buffer that cannot be transferred is copied
    }
  } catch (err) {
    self.postMessage({
      id, ok: false, message: String(err?.message || err), code: err?.code || '', timeout: err?.timeout === true, transient: isTransientError(err),
    });
  }
});

self.postMessage({ type: 'ready' });
