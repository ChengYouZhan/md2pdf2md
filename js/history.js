import { state } from "./state.js";
import { btnRedo, btnUndo, mdInput } from "./dom.js";
import { paginateAndRender } from "./render/paginate.js";

// Undo / Redo snapshot stack
export const history = { stack: [], index: -1, max: 100 };

export function pushHistory(mdText) {
  if (history.index >= 0 && history.stack[history.index] === mdText) return;
  history.stack = history.stack.slice(0, history.index + 1);
  history.stack.push(mdText);
  if (history.stack.length > history.max) {
    history.stack.shift();
  } else {
    history.index++;
  }
  updateUndoRedoButtons();
}

/** Start over with a new document. */
export function resetHistory(mdText) {
  history.stack = [];
  history.index = -1;
  state.pinnedBlockIdx = null;
  pushHistory(mdText);
}

export function updateUndoRedoButtons() {
  btnUndo.disabled = history.index <= 0;
  btnRedo.disabled = history.index >= history.stack.length - 1;
}

export function doUndo() {
  state.pinnedBlockIdx = null; // blocks may shift
  if (history.index <= 0) return;
  history.index--;
  mdInput.value = history.stack[history.index];
  updateUndoRedoButtons();
  paginateAndRender();
}

export function doRedo() {
  state.pinnedBlockIdx = null; // blocks may shift
  if (history.index >= history.stack.length - 1) return;
  history.index++;
  mdInput.value = history.stack[history.index];
  updateUndoRedoButtons();
  paginateAndRender();
}
