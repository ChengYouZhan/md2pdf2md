import { editorBackdrop, mdInput, pagesStage, workspace } from "../dom.js";
import { state } from "../state.js";
import { escapeXml } from "../utils.js";

// ===== Jump & Highlighter Flash in Markdown Editor =====
let flashClearTimer = null;

export function jumpAndFlashMarkdown(blockIdx) {
  if (Number.isNaN(blockIdx) || !state.tokens[blockIdx]) return;
  if (workspace.classList.contains("mode-preview")) return;

  let start = 0;
  for (let i = 0; i < blockIdx; i++) {
    start += state.tokens[i].raw.length;
  }
  const rawTrimmed = state.tokens[blockIdx].raw.replace(/\n+$/, "");
  const end = start + rawTrimmed.length;
  const fullText = mdInput.value;
  if (start > fullText.length) return;

  const before = fullText.slice(0, start);
  const target = fullText.slice(start, Math.min(end, fullText.length));
  const after = fullText.slice(Math.min(end, fullText.length));

  editorBackdrop.style.width = `${mdInput.clientWidth}px`;
  editorBackdrop.innerHTML =
    `${escapeXml(before)}<mark class="md-flash-highlight">${escapeXml(target)}</mark>${escapeXml(after)}\n`;

  const markEl = editorBackdrop.querySelector("mark.md-flash-highlight");
  if (markEl) {
    const targetScrollTop = Math.max(0, markEl.offsetTop - mdInput.clientHeight * 0.28);
    mdInput.scrollTo({ top: targetScrollTop, behavior: "smooth" });
    editorBackdrop.scrollTop = mdInput.scrollTop;
  }

  clearTimeout(flashClearTimer);
  flashClearTimer = setTimeout(() => {
    editorBackdrop.innerHTML = "";
  }, 1600);
}

export function initJumpFlash() {
  mdInput.addEventListener("scroll", () => {
    editorBackdrop.scrollTop = mdInput.scrollTop;
    editorBackdrop.scrollLeft = mdInput.scrollLeft;
  });

  // Clicking any rendered block in the preview jumps & flashes its Markdown source
  pagesStage.addEventListener("mousedown", (e) => {
    const blockEl = e.target.closest("[data-block-idx]");
    if (!blockEl) return;
    const idx = Number(blockEl.dataset.blockIdx);
    jumpAndFlashMarkdown(idx);
  });
}
