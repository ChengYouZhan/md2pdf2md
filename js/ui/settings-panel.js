import { DEFAULTS } from "../config.js";
import { btnSettings, el, settingsDrawer } from "../dom.js";
import { fitPreviewZoom, paginateAndRender } from "../render/paginate.js";
import { applyThemeAndPageVars } from "../render/theme.js";
import { saveSettings, state } from "../state.js";

export function syncInputsFromSettings() {
  el("s-theme").value = state.settings.theme;
  el("quick-theme-select").value = state.settings.theme;
  el("s-font").value = state.settings.font;
  el("s-fontsize").value = state.settings.fontsize;
  el("s-lh").value = state.settings.lh;
  el("s-wm-text").value = state.settings.wmText;
  el("s-wm-style").value = state.settings.wmStyle;
  el("s-wm-color").value = state.settings.wmColor;
  el("s-wm-opacity").value = state.settings.wmOpacity;
  el("s-wm-size").value = state.settings.wmSize;
  el("s-wm-angle").value = state.settings.wmAngle;
  el("s-wm-density").value = state.settings.wmDensity;
  el("s-paper").value = state.settings.paper;
  el("s-orient").value = state.settings.orient;
  el("s-margin").value = state.settings.margin;
  el("s-hdr-show").checked = state.settings.hdrShow;
  el("s-hdr-l").value = state.settings.hdrL;
  el("s-hdr-c").value = state.settings.hdrC;
  el("s-hdr-r").value = state.settings.hdrR;
  el("s-ftr-show").checked = state.settings.ftrShow;
  el("s-ftr-l").value = state.settings.ftrL;
  el("s-ftr-c").value = state.settings.ftrC;
  el("s-ftr-r").value = state.settings.ftrR;
  el("s-hf-line").checked = state.settings.hfLine;
  el("s-toc").checked = state.settings.toc;
  el("s-hljs").checked = state.settings.hljs;
  el("s-embed-source").checked = state.settings.embedSource;
  updateReadouts();
}

export function updateReadouts() {
  el("v-fontsize").textContent = `${Number(state.settings.fontsize).toFixed(1)} pt`;
  el("v-lh").textContent = Number(state.settings.lh).toFixed(2);
  el("v-wm-opacity").textContent = Number(state.settings.wmOpacity).toFixed(2);
  el("v-wm-size").textContent = `${state.settings.wmSize} px`;
  el("v-wm-angle").textContent = `${state.settings.wmAngle}°`;
}

export function applyAll() {
  updateReadouts();
  applyThemeAndPageVars();
  paginateAndRender();
  saveSettings();
}

// Bind setting controls
export function bind(id, key, event = "input", transform = (v) => v) {
  el(id).addEventListener(event, (e) => {
    state.settings[key] = transform(e.target.type === "checkbox" ? e.target.checked : e.target.value);
    if (key === "theme") {
      el("s-theme").value = state.settings.theme;
      el("quick-theme-select").value = state.settings.theme;
    }
    applyAll();
  });
}

// Settings sidebar toggle
export function setDrawerOpen(open) {
  settingsDrawer.classList.toggle("collapsed", !open);
  btnSettings.classList.toggle("active", open);
  setTimeout(fitPreviewZoom, 30);
}

export function initSettingsPanel() {
  bind("s-theme", "theme", "change");
  bind("quick-theme-select", "theme", "change");
  bind("s-font", "font", "change");
  bind("s-fontsize", "fontsize", "input", Number);
  bind("s-lh", "lh", "input", Number);
  bind("s-wm-text", "wmText", "input");
  bind("s-wm-style", "wmStyle", "change");
  bind("s-wm-color", "wmColor", "input");
  bind("s-wm-opacity", "wmOpacity", "input", Number);
  bind("s-wm-size", "wmSize", "input", Number);
  bind("s-wm-angle", "wmAngle", "input", Number);
  bind("s-wm-density", "wmDensity", "change");
  bind("s-paper", "paper", "change");
  bind("s-orient", "orient", "change");
  bind("s-margin", "margin", "change");
  bind("s-hdr-show", "hdrShow", "change");
  bind("s-hdr-l", "hdrL", "input");
  bind("s-hdr-c", "hdrC", "input");
  bind("s-hdr-r", "hdrR", "input");
  bind("s-ftr-show", "ftrShow", "change");
  bind("s-ftr-l", "ftrL", "input");
  bind("s-ftr-c", "ftrC", "input");
  bind("s-ftr-r", "ftrR", "input");
  bind("s-hf-line", "hfLine", "change");
  bind("s-toc", "toc", "change");
  bind("s-hljs", "hljs", "change");
  bind("s-embed-source", "embedSource", "change");

  document.querySelectorAll(".chip[data-wm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.wmText = btn.dataset.wm;
      el("s-wm-text").value = state.settings.wmText;
      if (state.settings.wmStyle === "none") {
        state.settings.wmStyle = "tiled";
        el("s-wm-style").value = "tiled";
      }
      applyAll();
    });
  });

  btnSettings.addEventListener("click", () => {
    setDrawerOpen(settingsDrawer.classList.contains("collapsed"));
  });
  el("btn-close-drawer").addEventListener("click", () => setDrawerOpen(false));
  el("drawer-backdrop").addEventListener("click", () => setDrawerOpen(false));

  // Reset state.settings
  el("btn-reset").addEventListener("click", () => {
    state.settings = { ...DEFAULTS };
    syncInputsFromSettings();
    applyAll();
  });
}
