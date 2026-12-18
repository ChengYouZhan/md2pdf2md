import { mdInput, wordCount } from "../dom.js";
import { hideFloatingBars } from "./block-bar.js";
import { serializeBlockElement } from "./serialize.js";
import { pushHistory } from "../history.js";
import { paginateAndRender } from "../render/paginate.js";
import { state } from "../state.js";

export function commitTokensToMarkdown(rerender = true) {
  const nextMd = state.tokens.map((t) => t.raw).join("");
  mdInput.value = nextMd;
  wordCount.textContent = `${nextMd.replace(/\s+/g, "").length} 字`;
  pushHistory(nextMd);
  if (rerender) {
    hideFloatingBars();
    paginateAndRender();
  }
}

// A block element is "live" while it is still in the preview. A re-render replaces every
// block; the browser then fires blur on the removed (focused) one, and writing that stale
// DOM back put old content into whatever token now has its index. Never sync those.
function isLiveBlock(blockEl) {
  return !!blockEl && blockEl.isConnected && !state.rendering;
}

/** Mark a block as edited by the user, so blur writes it back to Markdown. */
export function markBlockDirty(blockEl) {
  if (blockEl) blockEl.dataset.dirty = "1";
}

export function syncBlockWithoutRerender(blockEl) {
  if (!isLiveBlock(blockEl)) return;
  const idx = Number(blockEl.dataset.blockIdx);
  if (Number.isNaN(idx) || !state.tokens[idx]) return;
  markBlockDirty(blockEl);
  state.tokens[idx].raw = serializeBlockElement(blockEl);
  const nextMd = state.tokens.map((t) => t.raw).join("");
  mdInput.value = nextMd;
  wordCount.textContent = `${nextMd.replace(/\s+/g, "").length} 字`;
}

/**
 * Write the block being edited (if any) to the tokens now. Called before a toolbar action
 * that keeps focus in the block (the block bar prevents mousedown focus changes), so the
 * action starts from what the user typed and the later blur has nothing stale to write.
 */
export function flushActiveEdit() {
  const active = document.activeElement;
  const blockEl = active && active.closest ? active.closest("#pages-stage [data-block-idx]") : null;
  if (!blockEl || !blockEl.dataset.dirty) return;
  clearTimeout(state.syncTimer);
  syncBlockWithoutRerender(blockEl);
}

export function finalizeBlockEditOnBlur(blockEl) {
  clearTimeout(state.syncTimer);
  if (!isLiveBlock(blockEl)) return;
  // Untouched blocks keep their source as is; re-serializing the DOM could only lose detail.
  if (!blockEl.dataset.dirty) return;
  const idx = Number(blockEl.dataset.blockIdx);
  if (Number.isNaN(idx) || !state.tokens[idx]) return;

  const updated = serializeBlockElement(blockEl);
  delete blockEl.dataset.dirty;
  state.tokens[idx].raw = updated;
  const nextMd = state.tokens.map((t) => t.raw).join("");
  mdInput.value = nextMd;
  wordCount.textContent = `${nextMd.replace(/\s+/g, "").length} 字`;
  pushHistory(nextMd);

  // Only re-paginate if the page actually overflowed, so clicking another cell/block never resets focus!
  const pageBody = blockEl.closest(".page-body");
  if (pageBody && pageBody.scrollHeight > pageBody.clientHeight + 2) {
    paginateAndRender();
  }
}
