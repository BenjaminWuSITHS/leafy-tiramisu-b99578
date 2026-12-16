// (1.1.10) websing: where websing/ is, for the module flavor of the loader (websing.js imports this first, then index.js,
// which reads window.MAPWebSingBase: a module has no document.currentScript).
if (typeof window !== 'undefined' && !window.MAPWebSingBase) window.MAPWebSingBase = new URL('./', import.meta.url).href;
