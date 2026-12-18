import { DEFAULTS, STORAGE_KEY } from "./config.js";

export function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return { ...DEFAULTS, ...saved };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
  } catch {}
}

export const state = {
  settings: loadSettings(),
  editMode: true,
  currentFileName: "",
  tokens: [], // Block-indexed token array from marked.lexer
  syncTimer: null,
  isComposing: false,
  activeBlockIdx: null,
  activeTableCell: null, // { blockIdx, rowIndex, colIndex }
  insertAfterIdx: null, // token index to insert after (-1 = append at end)
  hideBarTimer: null,
  pinnedBlockIdx: null, // block the user clicked: the block bar stays on it
  rendering: false, // true while the preview DOM is being replaced
};
