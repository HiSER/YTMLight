/**
 * Browser-only storage fixture for the real popup UI.
 * No extension APIs or account data; state lives only in this page session.
 */
(() => {
  "use strict";
  const key = "ytmlight:browser-test-storage";
  let data;
  try { data = JSON.parse(sessionStorage.getItem(key)); } catch {}
  data ||= { sync: {}, local: {} };
  const listeners = new Set();
  const api = { runtime: { lastError: null, getManifest: () => ({ version: "1.1.0" }) }, storage: {} };
  for (const area of ["sync", "local"]) {
    api.storage[area] = {
      get(defaults, done) {
        queueMicrotask(() => done({ ...defaults, ...data[area] }));
      },
      set(value, done) {
        const changes = {};
        for (const [name, next] of Object.entries(value)) {
          if (JSON.stringify(data[area][name]) !== JSON.stringify(next)) {
            changes[name] = { oldValue: data[area][name], newValue: next };
          }
        }
        Object.assign(data[area], value);
        sessionStorage.setItem(key, JSON.stringify(data));
        queueMicrotask(() => {
          if (Object.keys(changes).length) for (const listener of listeners) listener(changes, area);
          done();
        });
      },
    };
  }
  api.storage.onChanged = { addListener: (listener) => listeners.add(listener) };
  Object.defineProperty(globalThis, "chrome", { value: api, configurable: true });
})();
