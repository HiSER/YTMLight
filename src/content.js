/** Apply cached flags at document_start, then reconcile with extension storage. */
(() => {
  "use strict";

  const { DEFAULTS, normalize, create } = globalThis.YTMLightSettings;
  const store = create();
  const CACHE_KEY = "ytmlight:settings:v1";
  let current = DEFAULTS;
  let revision = 0;

  try {
    current = normalize(JSON.parse(window.localStorage.getItem(CACHE_KEY)));
  } catch {
    // Site storage can be blocked or contain an invalid cache.
  }

  function apply(settings) {
    current = settings;
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute("data-ytmlight", settings.enabled ? "on" : "off");
    root.setAttribute("data-ytmlight-preset", settings.preset);
  }

  function reconcile() {
    const requested = ++revision;
    store.load((state) => {
      if (requested !== revision || !state) return;
      apply(state.settings);
      try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify(current));
      } catch {
        // The theme also works without the synchronous first-frame cache.
      }
    });
  }

  apply(current);
  // Do not permanently abandon settings when document_start precedes <html>.
  if (!document.documentElement) {
    document.addEventListener("DOMContentLoaded", () => apply(current), { once: true });
  }
  store.subscribe(reconcile);
  reconcile();
})();
