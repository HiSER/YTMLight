/**
 * YTMLight popup controller.
 *
 * Storage strategy matches content.js: chrome.storage.sync is the source of
 * truth, chrome.storage.local is the fallback. Everything is callback-based so
 * the popup works on older Chromium builds too.
 */

(() => {
  "use strict";

  const DEFAULTS = Object.freeze({ enabled: true, preset: "paper" });
  const PRESETS = new Set(["paper", "soft", "warm"]);
  const STATUS_DEFAULT = "Changes apply instantly";
  const STATUS_SAVED = "Applied to open tabs";

  const storage = globalThis.chrome && chrome.storage;
  const elements = {
    enabled: document.getElementById("enabled"),
    presets: Array.from(document.querySelectorAll('input[name="preset"]')),
    status: document.getElementById("status"),
    version: document.getElementById("version"),
  };

  let statusTimer = 0;

  function normalize(value) {
    const source = value && typeof value === "object" ? value : {};
    return {
      enabled:
        typeof source.enabled === "boolean" ? source.enabled : DEFAULTS.enabled,
      preset: PRESETS.has(source.preset) ? source.preset : DEFAULTS.preset,
    };
  }

  function readArea(area, done) {
    if (!area) {
      done(null);
      return;
    }
    area.get(DEFAULTS, (value) => {
      const error = chrome.runtime.lastError;
      done(error ? null : normalize(value));
    });
  }

  function loadSettings(done) {
    if (!storage) {
      done(DEFAULTS);
      return;
    }
    readArea(storage.sync, (synced) => {
      if (synced) {
        done(synced);
        return;
      }
      readArea(storage.local, (local) => done(local || DEFAULTS));
    });
  }

  function writeArea(area, value, done) {
    if (!area) {
      done(false);
      return;
    }
    area.set(value, () => {
      done(!chrome.runtime.lastError);
    });
  }

  function saveSettings(patch) {
    writeArea(storage && storage.sync, patch, (ok) => {
      if (ok) {
        setStatus(STATUS_SAVED);
        return;
      }
      writeArea(storage && storage.local, patch, (localOk) => {
        setStatus(
          localOk ? "Saved locally for this browser" : "Could not save settings"
        );
      });
    });
  }

  function setStatus(text) {
    if (!elements.status) return;
    elements.status.textContent = text;
    window.clearTimeout(statusTimer);
    if (text === STATUS_DEFAULT) return;
    statusTimer = window.setTimeout(() => {
      elements.status.textContent = STATUS_DEFAULT;
    }, 1600);
  }

  function render(settings) {
    if (elements.enabled) elements.enabled.checked = settings.enabled;
    document.body.dataset.enabled = String(settings.enabled);

    for (const input of elements.presets) {
      input.checked = input.value === settings.preset;
    }
  }

  function currentPatch() {
    const selected = elements.presets.find((input) => input.checked);
    return {
      enabled: elements.enabled ? elements.enabled.checked : DEFAULTS.enabled,
      preset: selected ? selected.value : DEFAULTS.preset,
    };
  }

  // Initial render.
  loadSettings((settings) => render(settings));

  if (elements.enabled) {
    elements.enabled.addEventListener("change", () => {
      const patch = { enabled: elements.enabled.checked };
      document.body.dataset.enabled = String(patch.enabled);
      saveSettings(patch);
    });
  }

  for (const input of elements.presets) {
    input.addEventListener("change", () => {
      if (!input.checked) return;

      // Picking a palette is a clear signal that the user wants the theme on.
      if (elements.enabled && !elements.enabled.checked) {
        elements.enabled.checked = true;
        document.body.dataset.enabled = "true";
      }
      saveSettings(currentPatch());
    });
  }

  try {
    if (elements.version && globalThis.chrome && chrome.runtime) {
      elements.version.textContent = "v" + chrome.runtime.getManifest().version;
    }
  } catch {
    /* Preview outside the extension: no manifest available. */
  }

  // Keep multiple popup windows in sync.
  if (storage && storage.onChanged) {
    storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "sync" && areaName !== "local") return;
      if (!("enabled" in changes) && !("preset" in changes)) return;
      loadSettings((settings) => render(settings));
    });
  }
})();
