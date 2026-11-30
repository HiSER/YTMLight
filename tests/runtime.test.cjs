/** Regression tests use only Node's standard library; no browser account data. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const src = (name) => fs.readFileSync(path.join(__dirname, "../src", name), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));
const flush = async () => { for (let n = 0; n < 4; n++) await new Promise(setImmediate); };

function environment(options = {}) {
  const listeners = new Set();
  const data = { sync: { ...options.sync }, local: { ...options.local } };
  const failures = { ...options.failures };
  const api = { runtime: { lastError: null, getManifest: () => ({ version: "1.1.0" }) }, storage: {} };
  const held = [];
  let hold = false;
  for (const area of ["sync", "local"]) {
    api.storage[area] = {
      get(defaults, done) {
        const snapshot = { ...defaults, ...plain(data[area]) };
        const complete = () => {
          api.runtime.lastError = failures[area + "Read"] ? { message: "read failed" } : null;
          done(api.runtime.lastError ? undefined : snapshot);
          api.runtime.lastError = null;
        };
        if (hold && area === "sync") { hold = false; held.push(complete); }
        else queueMicrotask(complete);
      },
      set(value, done) {
        queueMicrotask(() => {
          api.runtime.lastError = failures[area + "Write"] ? { message: "write failed" } : null;
          if (!api.runtime.lastError) {
            const changes = {};
            for (const [key, newValue] of Object.entries(plain(value))) {
              if (JSON.stringify(data[area][key]) !== JSON.stringify(newValue)) {
                changes[key] = { oldValue: data[area][key], newValue };
                data[area][key] = newValue;
              }
            }
            if (Object.keys(changes).length) for (const listener of listeners) listener(changes, area);
          }
          done();
          api.runtime.lastError = null;
        });
      },
    };
  }
  api.storage.onChanged = { addListener: (listener) => listeners.add(listener) };
  function context(extra = {}) {
    const result = vm.createContext({ chrome: api, ...extra });
    vm.runInContext(src("settings.js"), result);
    return result;
  }
  const store = context().YTMLightSettings.create();
  return {
    api, data, failures, context, store,
    holdRead() { hold = true; },
    releaseRead() { held.shift()(); },
    load: () => new Promise((done) => store.load((state) => done(state && plain(state)))),
    save: (patch, previous) => new Promise((done) => store.save(patch, previous, (result) => done(plain(result)))),
    async external(area, changes) {
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined) delete data[area][key];
        else data[area][key] = value;
      }
      const event = Object.fromEntries(Object.entries(changes).map(([key, newValue]) => [key, { newValue }]));
      for (const listener of listeners) listener(event, area);
      await flush();
    },
    content(cache, blocked = false, missingRoot = false) {
      const attrs = {};
      const cacheData = new Map(cache ? [["ytmlight:settings:v1", cache]] : []);
      const root = { setAttribute: (key, value) => { attrs[key] = value; } };
      const domListeners = {};
      const document = {
        documentElement: missingRoot ? null : root,
        addEventListener: (type, callback) => { domListeners[type] = callback; },
      };
      const localStorage = {
        getItem(key) { if (blocked) throw Error("blocked"); return cacheData.get(key) || null; },
        setItem(key, value) { if (blocked) throw Error("blocked"); cacheData.set(key, value); },
      };
      const ctx = context({ document, window: { localStorage } });
      vm.runInContext(src("content.js"), ctx);
      return { attrs, cacheData, attachRoot() { document.documentElement = root; domListeners.DOMContentLoaded(); } };
    },
    popup() {
      function element(value) {
        return { value, checked: false, disabled: false, dataset: {}, textContent: "",
          events: {}, addEventListener(type, callback) { this.events[type] = callback; } };
      }
      const enabled = element(""), presets = ["paper", "soft", "warm"].map(element);
      const status = element(""), version = element("");
      const timers = new Map();
      let timerId = 0;
      const body = { dataset: {}, setAttribute() {} };
      const document = {
        body,
        getElementById: (key) => ({ enabled, status, version })[key],
        querySelectorAll: () => presets,
      };
      const ctx = context({ document, window: {
        setTimeout: (callback) => { timers.set(++timerId, callback); return timerId; },
        clearTimeout: (id) => timers.delete(id),
      } });
      vm.runInContext(src("popup.js"), ctx);
      return {
        enabled, presets, status, body, version, timers,
        toggle(value) { enabled.checked = value; enabled.events.change(); },
        palette(value) {
          for (const input of presets) input.checked = input.value === value;
          presets.find((input) => input.checked).events.change();
        },
      };
    },
  };
}

test("fresh install defaults to enabled Paper", async () => {
  assert.deepEqual((await environment().load()).settings, { enabled: true, preset: "paper" });
});
test("invalid persisted values are normalized", async () => {
  assert.deepEqual((await environment({ sync: { enabled: "false", preset: "unknown" } }).load()).settings,
    { enabled: true, preset: "paper" });
});
test("sync wins over an unmarked stale local snapshot", async () => {
  const env = environment({ sync: { preset: "soft" }, local: { preset: "warm", enabled: false } });
  assert.deepEqual((await env.load()).settings, { enabled: true, preset: "soft" });
});
test("sync read failure falls back to complete local settings", async () => {
  const env = environment({ local: { preset: "warm", enabled: false }, failures: { syncRead: true } });
  assert.deepEqual((await env.load()).settings, { enabled: false, preset: "warm" });
});
test("both failed reads report unavailable instead of overwriting the cache", async () => {
  assert.equal(await environment({ failures: { syncRead: true, localRead: true } }).load(), null);
});
test("a successful save mirrors both settings locally", async () => {
  const env = environment({ sync: { preset: "warm", enabled: true } });
  assert.equal((await env.save({ enabled: false })).source, "sync");
  assert.equal(env.data.local.preset, "warm");
  assert.equal(env.data.local.enabled, false);
});
test("readable but unwritable sync retains local changes after reopening", async () => {
  const env = environment({ sync: { preset: "warm" }, failures: { syncWrite: true } });
  const result = await env.save({ enabled: false });
  assert.equal(result.ok, true);
  assert.equal(result.source, "local");
  assert.deepEqual((await env.load()).settings, { enabled: false, preset: "warm" });
});
test("multiple local patches preserve untouched fields", async () => {
  const env = environment({ failures: { syncWrite: true } });
  await env.save({ preset: "soft" });
  await env.save({ enabled: false });
  assert.deepEqual((await env.load()).settings, { enabled: false, preset: "soft" });
});
test("next successful save flushes pending changes to sync", async () => {
  const env = environment({ failures: { syncWrite: true } });
  await env.save({ preset: "soft" });
  env.failures.syncWrite = false;
  await env.save({ enabled: false });
  assert.equal(env.data.sync.preset, "soft");
  assert.equal(env.data.sync.enabled, false);
  assert.deepEqual((await env.load()).pending, {});
});
test("remote change supersedes a pending field based on an older value", async () => {
  const env = environment({ failures: { syncWrite: true } });
  await env.save({ preset: "soft" });
  await env.external("sync", { preset: "warm" });
  assert.equal((await env.load()).settings.preset, "warm");
});
test("both failed writes report failure", async () => {
  const env = environment({ failures: { syncWrite: true, localWrite: true } });
  assert.equal((await env.save({ enabled: false })).ok, false);
});
test("content applies its cache synchronously then reconciles", async () => {
  const env = environment({ sync: { preset: "soft" } });
  const content = env.content('{"enabled":false,"preset":"warm"}');
  assert.equal(content.attrs["data-ytmlight"], "off");
  assert.equal(content.attrs["data-ytmlight-preset"], "warm");
  await flush();
  assert.equal(content.attrs["data-ytmlight"], "on");
  assert.equal(content.attrs["data-ytmlight-preset"], "soft");
});
test("blocked localStorage does not break live updates", async () => {
  const env = environment();
  const content = env.content(null, true);
  await flush();
  await env.external("sync", { enabled: false, preset: "warm" });
  assert.equal(content.attrs["data-ytmlight"], "off");
  assert.equal(content.attrs["data-ytmlight-preset"], "warm");
});
test("invalid site cache is harmless", async () => {
  const env = environment();
  const content = env.content("{broken");
  await flush();
  assert.equal(content.attrs["data-ytmlight-preset"], "paper");
});
test("failed reads retain the cached disabled theme", async () => {
  const env = environment({ failures: { syncRead: true, localRead: true } });
  const content = env.content('{"enabled":false,"preset":"soft"}');
  await flush();
  assert.equal(content.attrs["data-ytmlight"], "off");
});
test("a missing root at document_start is retried", async () => {
  const env = environment({ sync: { preset: "warm" } });
  const content = env.content(null, false, true);
  await flush();
  content.attachRoot();
  assert.equal(content.attrs["data-ytmlight-preset"], "warm");
});
test("two content tabs receive a local fallback and retain it on reload", async () => {
  const env = environment({ failures: { syncWrite: true } });
  const first = env.content(), second = env.content();
  await flush();
  await env.save({ enabled: false, preset: "warm" });
  await flush();
  const reloaded = env.content();
  await flush();
  for (const tab of [first, second, reloaded]) {
    assert.equal(tab.attrs["data-ytmlight"], "off");
    assert.equal(tab.attrs["data-ytmlight-preset"], "warm");
  }
});
test("clearing sync resets ordinary settings to defaults", async () => {
  const env = environment({ sync: { enabled: false, preset: "soft" } });
  const content = env.content();
  await flush();
  await env.external("sync", { enabled: undefined, preset: undefined });
  assert.equal(content.attrs["data-ytmlight"], "on");
  assert.equal(content.attrs["data-ytmlight-preset"], "paper");
});
test("stale startup read cannot overwrite a newer change", async () => {
  const env = environment();
  env.holdRead();
  const content = env.content();
  await env.external("sync", { enabled: false, preset: "soft" });
  env.releaseRead();
  await flush();
  assert.equal(content.attrs["data-ytmlight"], "off");
  assert.equal(content.attrs["data-ytmlight-preset"], "soft");
});
test("popup disables input until its initial settings arrive", async () => {
  const env = environment({ sync: { enabled: false, preset: "warm" } });
  const popup = env.popup();
  assert.equal(popup.enabled.disabled, true);
  await flush();
  assert.equal(popup.enabled.disabled, false);
  assert.equal(popup.enabled.checked, false);
  assert.equal(popup.presets.find((p) => p.checked).value, "warm");
});
test("popup restores its last saved state when saving fails", async () => {
  const env = environment({ failures: { syncWrite: true, localWrite: true } });
  const popup = env.popup();
  await flush();
  popup.toggle(false);
  await flush();
  assert.equal(popup.enabled.checked, true);
  assert.equal(popup.status.dataset.error, "true");
  assert.equal(popup.timers.size, 0);
});
test("choosing a palette enables a disabled theme", async () => {
  const env = environment({ sync: { enabled: false } });
  const popup = env.popup();
  await flush();
  popup.palette("warm");
  await flush();
  assert.equal(popup.enabled.checked, true);
  assert.equal(env.data.sync.preset, "warm");
  assert.equal(env.data.sync.enabled, true);
});
test("popup and content agree after a quota fallback", async () => {
  const env = environment({ failures: { syncWrite: true } });
  const popup = env.popup(), content = env.content();
  await flush();
  popup.palette("soft");
  await flush();
  assert.equal(popup.presets.find((p) => p.checked).value, "soft");
  assert.equal(content.attrs["data-ytmlight-preset"], "soft");
  const reopened = env.popup();
  await flush();
  assert.equal(reopened.presets.find((p) => p.checked).value, "soft");
});
test("unknown storage areas and unrelated keys do not affect the theme", async () => {
  const env = environment({ sync: { preset: "warm" } });
  const content = env.content();
  await flush();
  await env.external("local", { unrelated: true });
  assert.equal(content.attrs["data-ytmlight-preset"], "warm");
});
test("preview without Chrome APIs loads and reports failed saves", async () => {
  const env = environment();
  // A standalone settings store must also work without extension APIs.
  const context = vm.createContext({});
  vm.runInContext(src("settings.js"), context);
  const store = context.YTMLightSettings.create();
  const result = await new Promise((done) => store.save({ enabled: false }, { enabled: true, preset: "paper" }, done));
  assert.equal(result.ok, false);
});
