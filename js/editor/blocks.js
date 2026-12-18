import { INSERT_TEMPLATES } from "../config.js";
import { insertMenu, mdInput } from "../dom.js";
import { commitTokensToMarkdown } from "./sync.js";
import { state } from "../state.js";

// ===== Block Reorder / Duplicate / Delete / Insert =====
// Insert positions are "after token index N"; -1 appends at the end of the document.
export const INSERT_AT_START = -2;

export function getNonSpaceIndices() {
  const list = [];
  state.tokens.forEach((t, i) => {
    if (t.type !== "space") list.push(i);
  });
  return list;
}

export function moveBlock(idx, delta) {
  const nonSpace = getNonSpaceIndices();
  const pos = nonSpace.indexOf(idx);
  const swapPos = pos + delta;
  if (pos < 0 || swapPos < 0 || swapPos >= nonSpace.length) return;
  const otherIdx = nonSpace[swapPos];
  if (state.pinnedBlockIdx === idx) state.pinnedBlockIdx = otherIdx; // the bar follows the moved block
  const tmp = state.tokens[idx].raw;
  state.tokens[idx].raw = state.tokens[otherIdx].raw;
  state.tokens[otherIdx].raw = tmp;
  commitTokensToMarkdown(true);
}

export function duplicateBlock(idx) {
  if (!state.tokens[idx]) return;
  const cloneRaw = state.tokens[idx].raw.trimEnd() + "\n";
  state.tokens.splice(idx + 1, 0, { type: "space", raw: "\n" }, { type: state.tokens[idx].type, raw: cloneRaw });
  commitTokensToMarkdown(true);
}

export function deleteBlock(idx) {
  if (!state.tokens[idx]) return;
  state.pinnedBlockIdx = null;
  state.tokens.splice(idx, 1);
  if (state.tokens[idx] && state.tokens[idx].type === "space") {
    state.tokens.splice(idx, 1);
  }
  commitTokensToMarkdown(true);
}

export function openInsertMenu(afterIdx, anchorRect) {
  state.insertAfterIdx = afterIdx;
  insertMenu.classList.add("visible");
  const menuRect = insertMenu.getBoundingClientRect();
  const top = Math.min(window.innerHeight - menuRect.height - 12, Math.max(54, anchorRect.bottom + 6));
  const left = Math.min(window.innerWidth - menuRect.width - 12, Math.max(12, anchorRect.left));
  insertMenu.style.top = `${top}px`;
  insertMenu.style.left = `${left}px`;
}

/**
 * Insert a new Markdown block (text ending in "\n") after token `afterIdx`;
 * INSERT_AT_START puts it before the first block; -1, null or an invalid
 * index appends at the end of the document.
 */
export function insertMarkdownAfter(afterIdx, template) {
  state.pinnedBlockIdx = null; // indexes shift
  if (afterIdx === INSERT_AT_START) {
    const first = state.tokens.findIndex((t) => t.type !== "space");
    const at = first === -1 ? state.tokens.length : first;
    state.tokens.splice(at, 0, { type: "paragraph", raw: template + "\n" });
  } else if (afterIdx === -1 || afterIdx === null || afterIdx === undefined || !state.tokens[afterIdx]) {
    const prefix = mdInput.value.endsWith("\n\n") ? "" : mdInput.value.endsWith("\n") ? "\n" : "\n\n";
    state.tokens.push({ type: "space", raw: prefix }, { type: "paragraph", raw: template });
  } else {
    // marked leaves paragraph newlines to the following space token, so a block's raw may end
    // with no newline at all; pad to a blank line or the new block merges into the previous one.
    const prevRaw = state.tokens[afterIdx].raw;
    const gap = prevRaw.endsWith("\n\n") ? "" : prevRaw.endsWith("\n") ? "\n" : "\n\n";
    state.tokens.splice(afterIdx + 1, 0, { type: "space", raw: gap }, { type: "paragraph", raw: template + "\n" });
  }
  commitTokensToMarkdown(true);
}

export function initInsertMenu() {
  insertMenu.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-insert]");
    if (!btn) return;
    const template = INSERT_TEMPLATES[btn.dataset.insert];
    if (!template) return;
    insertMarkdownAfter(state.insertAfterIdx, template);
  });

  // Close insert menu on outside click
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#insert-menu") && !e.target.closest(".bottom-add-btn") && !e.target.closest("#block-bar") && !e.target.closest("#gap-insert")) {
      insertMenu.classList.remove("visible");
    }
  });
}
