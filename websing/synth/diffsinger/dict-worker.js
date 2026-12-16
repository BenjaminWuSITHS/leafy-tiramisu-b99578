// (1.1.10) websing: copied from Cantora src/synth/diffsinger/dict-worker.js
// DiffSinger dictionary worker (module worker, no DOM; started by dictload.js): downloads a dsdict*.yaml, parses
// it and posts it back in DsDictionary's compact form, so the main thread never parses YAML (a bank's dictionaries
// can be tens of MB, e.g. 55 MB for Qixuan's three languages).
//
//   main -> worker: { id, url, lang?, file? }
//   worker -> main: { type: 'ready' } once it runs, then per job
//                   { id, ok: true, dict }  (DsDictionary.toCompact())
//                   { id, ok: false, message, transient, status, code }  (download / parse failure)
import { fetchText, isTransientError } from './dsfs.js';
import { DsDictionary } from './g2p.js';

self.addEventListener('message', async (e) => {
  const { id, url, lang = '', file = '' } = e.data || {};
  if (id == null || !url) return;
  try {
    const text = await fetchText(url);
    const dict = new DsDictionary(text, { lang, file }).toCompact();
    self.postMessage({ id, ok: true, dict });
  } catch (err) {
    self.postMessage({
      id, ok: false, message: String(err?.message || err), transient: isTransientError(err), status: Number(err?.status) || 0, code: err?.code || '',
    });
  }
});

self.postMessage({ type: 'ready' });
