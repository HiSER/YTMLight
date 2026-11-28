/**
 * YTMLight content script.
 *
 * Runs at document_start, before YouTube Music paints.
 *
 * 1. Apply the theme flags to <html> immediately. The CSS is always injected
 *    and activates unless data-ytmlight="off", so the first paint is already
 *    light (no dark flash).
 * 2. Read chrome.storage (sync, with a local fallback) and reconcile.
 * 3. Cache the last known settings in localStorage for the next cold start,
 *    which keeps the boot path synchronous and flicker-free.
 */

(() => {
  "use strict";

  const DEFAULT_SETTINGS = Object.freeze({ enabled: true, preset: "paper" });
  const PRESETS = new Set(["paper", "soft", "warm"]);
  const CACHE_KEY = "ytmlight:settings:v1";
  const THEME_ATTRIBUTE = "data-ytmlight";
  const PRESET_ATTRIBUTE = "data-ytmlight-preset";

  const root = document.documentElement;
  if (!root) return;

  const storage = globalThis.chrome && chrome.storage;

  /** Last settings this script applied. Used to patch storage change events
   * even when localStorage is unavailable (sandboxed/settings-restricted). */
  let currentSettings = { ...DEFAULT_SETTINGS };

  /**
   * @param {unknown} value
   * @returns {{ enabled: boolean, preset: string }}
   */
  function normalize(value) {
    const source = value && typeof value === "object" ? value : {};
    return {
      enabled:
        typeof source.enabled === "boolean"
          ? source.enabled
          : DEFAULT_SETTINGS.enabled,
      preset: PRESETS.has(source.preset)
        ? source.preset
        : DEFAULT_SETTINGS.preset,
    };
  }

  /** @returns {{ enabled: boolean, preset: string } | null} */
  function readCache() {
    try {
      const raw = window.localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      return normalize(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  /** @param {{ enabled: boolean, preset: string }} settings */
  function writeCache(settings) {
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
    } catch {
      /* localStorage can be disabled; the theme still works. */
    }
  }

  /** @param {{ enabled: boolean, preset: string }} settings */
  function apply(settings) {
    currentSettings = settings;
    root.setAttribute(THEME_ATTRIBUTE, settings.enabled ? "on" : "off");
    root.setAttribute(PRESET_ATTRIBUTE, settings.preset);
  }

  /**
   * Read settings from chrome.storage. Uses sync when available and falls back
   * to local storage if sync is unavailable (managed profiles, quota, etc.).
   * @param {(settings: { enabled: boolean, preset: string }) => void} done
   */
  function loadSettings(done) {
    if (!storage) {
      done(DEFAULT_SETTINGS);
      return;
    }

    const readArea = (area, fallback) => {
      if (!area) {
        if (fallback) {
          readArea(fallback, null);
        } else {
          done(DEFAULT_SETTINGS);
        }
        return;
      }

      area.get(DEFAULT_SETTINGS, (value) => {
        const error = chrome.runtime.lastError;
        if (error) {
          if (fallback) {
            readArea(fallback, null);
          } else {
            done(DEFAULT_SETTINGS);
          }
          return;
        }
        done(normalize(value));
      });
    };

    readArea(storage.sync, storage.local);
  }

  // Synchronous first paint.
  apply(readCache() || DEFAULT_SETTINGS);

  // Reconcile with the real settings store (other devices, fresh install).
  loadSettings((settings) => {
    writeCache(settings);
    apply(settings);
  });

  // Live updates from the popup and from chrome sync. Patch the cached state
  // instead of re-reading storage: if the write came from the local fallback
  // while sync is available but empty, a re-read would silently reset it.
  if (storage && storage.onChanged) {
    storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "sync" && areaName !== "local") return;
      if (!("enabled" in changes) && !("preset" in changes)) return;

      const next = { ...currentSettings };

      if ("enabled" in changes) {
        next.enabled =
          typeof changes.enabled.newValue === "boolean"
            ? changes.enabled.newValue
            : DEFAULT_SETTINGS.enabled;
      }

      if ("preset" in changes) {
        next.preset = PRESETS.has(changes.preset.newValue)
          ? changes.preset.newValue
          : DEFAULT_SETTINGS.preset;
      }

      writeCache(next);
      apply(next);
    });
  }
})();
