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

export function initInsertMenu() {
  insertMenu.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-insert]");
    if (!btn) return;
    const template = INSERT_TEMPLATES[btn.dataset.insert];
    if (!template) return;

    if (state.insertAfterIdx === INSERT_AT_START) {
      const first = state.tokens.findIndex((t) => t.type !== "space");
      const at = first === -1 ? state.tokens.length : first;
      state.tokens.splice(at, 0, { type: "paragraph", raw: template + "\n" });
    } else if (state.insertAfterIdx === -1 || state.insertAfterIdx === null || !state.tokens[state.insertAfterIdx]) {
      const prefix = mdInput.value.endsWith("\n\n") ? "" : mdInput.value.endsWith("\n") ? "\n" : "\n\n";
      state.tokens.push({ type: "space", raw: prefix }, { type: "paragraph", raw: template });
    } else {
      const needsGap = !state.tokens[state.insertAfterIdx].raw.endsWith("\n\n");
      const gap = needsGap ? "\n" : "";
      state.tokens.splice(state.insertAfterIdx + 1, 0, { type: "space", raw: gap }, { type: "paragraph", raw: template + "\n" });
    }
    commitTokensToMarkdown(true);
  });

  // Close insert menu on outside click
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#insert-menu") && !e.target.closest(".bottom-add-btn") && !e.target.closest("#block-bar") && !e.target.closest("#gap-insert")) {
      insertMenu.classList.remove("visible");
    }
  });
}
