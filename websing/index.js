// (1.1.10) websing: window.MAPWebSing — UTAU / DiffSinger singing in the browser (contract A, vengine-notes/briefs/
// websing.md). A small CLASSIC script (no module, no build step): it defines window.MAPWebSing at once and loads the
// engine (websing/engine.js and Cantora's render core under websing/, ES modules; ONNX Runtime Web from
// websing/vendor/ only when a DiffSinger voice sings) the first time something is asked of it.
//
//   <script src="websing/index.js"></script>        (or made by the page when singing is first needed)
//   <script type="module" src="websing/websing.js"></script>   (the same as a module: websing.js runs this file)
//
//   MAPWebSing.can()                       -> { utau, diffsinger, webgpu, why? }   synchronous, loads nothing
//   MAPWebSing.addBank(packBlob, { id, cid, onProgress })
//                                          -> Promise<{ id, cid, name, type: 'utau'|'diffsinger', langs, defaultLanguage,
//                                              size, files, vocoder?, deps?, warnings, already? }>
//                                             a pack already stored (same cid) is not stored again (already: true)
//                                             (pack: a Blob, or the account's empty Blob with .stored === true and
//                                             .cid for a pack the store already has: then nothing of it is read)
//   MAPWebSing.hasBank(cid) -> Promise<bool>     cheap: one small IndexedDB read, the engine is not loaded for it
//   MAPWebSing.dropBank(cid) -> Promise<bool>
//   MAPWebSing.banks()      -> Promise<[{ id, cid, name, type, langs, size, ... }]>   the stored packs
//   MAPWebSing.render({ ustx, track, banks: { [singer id as in the .ustx]: cid }, rate }, { onProgress(f), signal, float })
//                                          -> Promise<{ wav: Blob, start, rate, channels, duration, peak, singer, bank,
//                                              phrases, warnings: [] }>
//                                             the whole track as ONE sound over the song (start = song second of
//                                             sample 0); rejects with err.code 'NO_BANK' / 'NO_VOCODER', or an
//                                             AbortError when the signal stops it
//   MAPWebSing.ready()     -> Promise      load the engine now (e.g. while a pack downloads)
//   MAPWebSing.base                        the folder the engine loads from (this script's own folder)
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.MAPWebSing) return;
  var script = document.currentScript;
  var base;
  try {
    // (websing.js, the module flavor, says where it is; a classic <script> has currentScript)
    base = window.MAPWebSingBase || new URL('./', script && script.src ? script.src : new URL('websing/', location.href).href).href;
  } catch (e) {
    base = 'websing/';
  }
  var engine = null;
  function load() {
    if (!engine) {
      engine = import(base + 'engine.js').then(function (m) {
        loaded = true;
        return m;
      }, function (err) {
        engine = null;
        throw new Error('The singing engine could not be loaded: ' + (err && err.message ? err.message : err));
      });
    }
    return engine;
  }
  function call(name, args) {
    return load().then(function (m) { return m[name].apply(m, args); });
  }
  // hasBank without the engine: the pack list record of the engine's database (websing/bankstore.js LIST_KEY in
  // websing/core/storage.js's 'map-websing' database, store 'voicebanks'; the same stores made here if it is new)
  var DB = 'map-websing', DB_VERSION = 1, STORES = ['projects', 'voicebanks', 'assets', 'cache'], LIST_KEY = '__websing_packs__';
  var known = {};
  var loaded = false;
  function packList() {
    return new Promise(function (resolve) {
      var req;
      try {
        req = window.indexedDB.open(DB, DB_VERSION);
      } catch (e) {
        resolve(null);
        return;
      }
      req.onupgradeneeded = function () {
        var db = req.result;
        for (var i = 0; i < STORES.length; i++) if (!db.objectStoreNames.contains(STORES[i])) db.createObjectStore(STORES[i]);
      };
      req.onerror = function () { resolve(null); };
      req.onsuccess = function () {
        var db = req.result;
        try {
          var g = db.transaction('voicebanks', 'readonly').objectStore('voicebanks').get(LIST_KEY);
          g.onsuccess = function () { resolve(g.result && typeof g.result === 'object' ? g.result : {}); db.close(); };
          g.onerror = function () { resolve(null); db.close(); };
        } catch (e) {
          resolve(null);
          db.close();
        }
      };
    });
  }
  function hasBank(cid) {
    if (!cid) return Promise.resolve(false);
    if (known[cid]) return Promise.resolve(true);
    if (loaded) return call('hasBank', [cid]);
    return packList().then(function (list) {
      if (list === null) return call('hasBank', [cid]);
      if (list[cid]) known[cid] = true;
      return !!list[cid];
    });
  }
  function can() {
    var g = window;
    var why = [];
    var idb = typeof g.indexedDB !== 'undefined' && g.indexedDB !== null;
    var worker = typeof g.Worker === 'function';
    var wasm = typeof g.WebAssembly === 'object' && !!g.WebAssembly && typeof g.WebAssembly.instantiate === 'function';
    var modules = 'noModule' in document.createElement('script');
    if (!idb) why.push('this browser keeps no voicebanks (IndexedDB is off, e.g. a private window)');
    if (!worker) why.push('this browser has no Web Workers');
    if (!modules) why.push('this browser is too old (no JavaScript modules)');
    if (!wasm) why.push('this browser has no WebAssembly (needed for AI voices)');
    var webgpu = false;
    try { webgpu = !!(g.navigator && g.navigator.gpu); } catch (e) { webgpu = false; }
    var out = { utau: idb && worker && modules, diffsinger: idb && worker && modules && wasm, webgpu: webgpu };
    if (why.length) out.why = why.join('; ');
    return out;
  }
  window.MAPWebSing = {
    version: '1.1.10',
    base: base,
    can: can,
    ready: function () { return load().then(function () { return true; }); },
    addBank: function (pack, opts) {
      return call('addBank', [pack, opts || {}]).then(function (info) {
        if (info && info.cid) known[info.cid] = true;
        return info;
      });
    },
    hasBank: hasBank,
    dropBank: function (cid) {
      delete known[cid];
      return call('dropBank', [cid]);
    },
    banks: function () { return call('banks', []); },
    render: function (job, opts) { return call('render', [job || {}, opts || {}]); },
  };
})();
