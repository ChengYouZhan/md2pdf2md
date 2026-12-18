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

export function syncBlockWithoutRerender(blockEl) {
  const idx = Number(blockEl.dataset.blockIdx);
  if (Number.isNaN(idx) || !state.tokens[idx]) return;
  state.tokens[idx].raw = serializeBlockElement(blockEl);
  const nextMd = state.tokens.map((t) => t.raw).join("");
  mdInput.value = nextMd;
  wordCount.textContent = `${nextMd.replace(/\s+/g, "").length} 字`;
}

export function finalizeBlockEditOnBlur(blockEl) {
  clearTimeout(state.syncTimer);
  const idx = Number(blockEl.dataset.blockIdx);
  if (Number.isNaN(idx) || !state.tokens[idx]) return;

  const updated = serializeBlockElement(blockEl);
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
