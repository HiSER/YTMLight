/** Shared settings store for the popup and isolated content scripts. */
(() => {
  "use strict";

  const DEFAULTS = Object.freeze({ enabled: true, preset: "paper" });
  const PRESETS = new Set(["paper", "soft", "warm"]);
  const PENDING_KEY = "ytmlightPendingSyncV1";

  function patch(value) {
    const result = {};
    if (value && typeof value === "object") {
      if (typeof value.enabled === "boolean") result.enabled = value.enabled;
      if (PRESETS.has(value.preset)) result.preset = value.preset;
    }
    return result;
  }

  function normalize(value) {
    return { ...DEFAULTS, ...patch(value) };
  }

  function create(api = globalThis.chrome) {
    const storage = api && api.storage;

    function read(area, done) {
      if (!area) return done(null);
      try {
        area.get({ ...DEFAULTS, [PENDING_KEY]: null }, (value) => {
          done(api.runtime.lastError ? null : value);
        });
      } catch {
        done(null);
      }
    }

    function write(area, value, done) {
      if (!area) return done(false);
      try {
        area.set(value, () => done(!api.runtime.lastError));
      } catch {
        done(false);
      }
    }

    // A pending local patch survives readable-but-unwritable sync (e.g. quota).
    // A later remote change to a field wins over its old pending local value.
    function load(done) {
      read(storage && storage.sync, (synced) => {
        read(storage && storage.local, (local) => {
          if (!synced && !local) return done(null);
          const record = local && local[PENDING_KEY];
          const pending = patch(record && record.patch);
          const base = normalize(record && record.base);
          const settings = normalize(synced || local);
          for (const key of Object.keys(pending)) {
            if (!synced || settings[key] === base[key]) {
              settings[key] = pending[key];
            } else {
              delete pending[key];
            }
          }
          done({ settings, pending, base: synced ? normalize(synced) : base });
        });
      });
    }

    function save(value, previous, done) {
      load((state) => {
        const settings = normalize({ ...(state ? state.settings : previous), ...patch(value) });
        const pending = { ...(state ? state.pending : {}), ...patch(value) };
        write(storage && storage.sync, pending, (ok) => {
          if (ok) {
            // Mirror the untouched field too, for a later sync read failure.
            write(storage && storage.local, { ...settings, [PENDING_KEY]: null }, () => {
              done({ ok: true, source: "sync", settings });
            });
            return;
          }
          const record = { patch: pending, base: state ? state.base : DEFAULTS };
          write(storage && storage.local, { ...settings, [PENDING_KEY]: record }, (localOk) => {
            done({ ok: localOk, source: "local", settings });
          });
        });
      });
    }

    function subscribe(listener) {
      if (!storage || !storage.onChanged) return;
      storage.onChanged.addListener((changes, area) => {
        if (area !== "sync" && area !== "local") return;
        if (["enabled", "preset", PENDING_KEY].some((key) => key in changes)) listener();
      });
    }

    return { load, save, subscribe };
  }

  globalThis.YTMLightSettings = Object.freeze({ DEFAULTS, normalize, create });
})();
