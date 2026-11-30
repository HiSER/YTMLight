/** Popup controller; shared storage policy lives in settings.js. */
(() => {
  "use strict";

  const { DEFAULTS, create } = globalThis.YTMLightSettings;
  const store = create();
  const enabled = document.getElementById("enabled");
  const presets = Array.from(document.querySelectorAll('input[name="preset"]'));
  const status = document.getElementById("status");
  const controls = [enabled, ...presets];
  let current = DEFAULTS;
  let busy = true;
  let revision = 0;
  let statusTimer = 0;

  function setBusy(value) {
    busy = value;
    for (const control of controls) control.disabled = value;
    document.body.setAttribute("aria-busy", String(value));
  }

  function render(settings) {
    current = settings;
    enabled.checked = settings.enabled;
    document.body.dataset.enabled = String(settings.enabled);
    document.body.dataset.preset = settings.preset;
    for (const input of presets) input.checked = input.value === settings.preset;
  }

  function setStatus(text, error = false) {
    window.clearTimeout(statusTimer);
    status.textContent = text;
    status.dataset.error = String(error);
    if (!error) {
      statusTimer = window.setTimeout(() => {
        status.textContent = "Changes apply instantly";
      }, 2400);
    }
  }

  function refresh() {
    const requested = ++revision;
    store.load((state) => {
      if (requested !== revision || busy) return;
      if (state) render(state.settings);
    });
  }

  function save(patch) {
    if (busy) return;
    ++revision;
    setBusy(true);
    store.save(patch, current, (result) => {
      render(result.ok ? result.settings : current);
      setBusy(false);
      setStatus(
        result.ok
          ? result.source === "sync" ? "Settings saved" : "Saved locally · sync pending"
          : "Could not save. Please try again.",
        !result.ok
      );
      refresh();
    });
  }

  setBusy(true);
  store.subscribe(() => { if (!busy) refresh(); });
  store.load((state) => {
    render(state ? state.settings : DEFAULTS);
    setBusy(false);
    if (!state) setStatus("Storage unavailable. Please try again.", true);
  });

  enabled.addEventListener("change", () => save({ enabled: enabled.checked }));
  for (const input of presets) {
    input.addEventListener("change", () => {
      if (input.checked) save({ enabled: true, preset: input.value });
    });
  }

  const version = document.getElementById("version");
  if (globalThis.chrome && chrome.runtime && chrome.runtime.getManifest) {
    version.textContent = "v" + chrome.runtime.getManifest().version;
  }
})();
