import { CODE_LANGS } from "../config.js";
import { blockBar, inlineBar, insertMenu, pagesStage } from "../dom.js";
import { deleteBlock, duplicateBlock, moveBlock, openInsertMenu } from "./blocks.js";
import { openCodeBlockEditor } from "./code-block.js";
import { hideGapInsert } from "./gap-insert.js";
import {
  currentImageAlign,
  currentImageWidth,
  IMAGE_ALIGNS,
  IMAGE_SIZE_PRESETS,
  isImageBlock,
  isImageOnlyBlock,
  setImageAlign,
  setImageSize,
} from "./image-align.js";
import { normalizeSize } from "./image-block.js";
import { hideImageResize } from "./image-resize.js";
import { commitTokensToMarkdown, flushActiveEdit } from "./sync.js";
import { modifyTable } from "./table.js";
import { state } from "../state.js";

// ===== Floating Block Action Bar =====
export function showBlockBarFor(blockEl) {
  // Typing in the bar (e.g. the image width box): keep it for the block it belongs to.
  if (blockBar.contains(document.activeElement)) return;
  const idx = Number(blockEl.dataset.blockIdx);
  const type = blockEl.dataset.blockType;
  const tag = blockEl.tagName;
  state.activeBlockIdx = idx;

  let html = "";

  // Heading level pills
  if (/^H[1-6]$/.test(tag)) {
    const curLvl = Number(tag[1]);
    for (const lvl of [1, 2, 3]) {
      html += `<button type="button" data-act="heading" data-lvl="${lvl}" class="${curLvl === lvl ? "active-pill" : ""}">H${lvl}</button>`;
    }
    html += `<button type="button" data-act="to-p">P</button><span class="sep"></span>`;
  }

  // Table controls
  if (tag === "TABLE" && type !== "html") {
    html += `
      <button type="button" data-act="tbl-add-row" title="新增一列">＋列</button>
      <button type="button" data-act="tbl-add-col" title="新增一欄">＋欄</button>
      <button type="button" data-act="tbl-del-row" title="刪除目前列">－列</button>
      <button type="button" data-act="tbl-del-col" title="刪除目前欄">－欄</button>
      <span class="sep"></span>
      <button type="button" data-act="tbl-align" data-align="left" title="左對齊">左</button>
      <button type="button" data-act="tbl-align" data-align="center" title="置中">中</button>
      <button type="button" data-act="tbl-align" data-align="right" title="右對齊">右</button>
      <span class="sep"></span>
    `;
  }

  // Image alignment (paragraphs containing an image)
  if (isImageBlock(blockEl)) {
    const cur = currentImageAlign(blockEl);
    for (const a of IMAGE_ALIGNS) {
      html += `<button type="button" data-act="img-align" data-align="${a.value}" title="${a.title}" class="${cur === a.value ? "active-pill" : ""}">${a.label}</button>`;
    }
    html += `<span class="sep"></span>`;
  }

  // Image display size (paragraphs that contain only images)
  if (isImageOnlyBlock(blockEl)) {
    const curW = currentImageWidth(blockEl);
    for (const s of IMAGE_SIZE_PRESETS) {
      const active = curW === s.value ? "active-pill" : "";
      html += `<button type="button" data-act="img-size" data-size="${s.value}" title="${s.title || `寬度 ${s.label}`}" class="${active}">${s.label}</button>`;
    }
    const inputVal = curW && curW !== "custom" ? curW : "";
    html += `<input type="text" class="img-width-input" data-act="img-width" value="${inputVal}" placeholder="寬度" title="自訂寬度：例如 320（px）或 60%，按 Enter 套用；也可拖曳圖片右下角調整">`;
    html += `<span class="sep"></span>`;
  }

  // Code block language selector & edit button
  if (type === "code" && tag === "PRE") {
    const curLang = blockEl.dataset.codeLang || "plaintext";
    const opts = CODE_LANGS.map(
      (l) => `<option value="${l}" ${l === curLang ? "selected" : ""}>${l}</option>`
    ).join("");
    html += `
      <select data-act="code-lang" title="切換程式語言">${opts}</select>
      <button type="button" data-act="code-edit">編輯</button>
      <span class="sep"></span>
    `;
  }

  // Universal block actions. With a mouse, inserting is done from the line between
  // blocks (gap-insert.js); touch devices have no hover, so keep "＋" here for them.
  if (!window.matchMedia("(hover: hover)").matches) {
    html += `<button type="button" data-act="insert-below" title="在下方新增區塊">＋</button>`;
  }
  html += `
    <button type="button" data-act="move-up" title="上移">↑</button>
    <button type="button" data-act="move-down" title="下移">↓</button>
    <button type="button" data-act="duplicate" title="複製區塊">⧉</button>
    <button type="button" data-act="delete" class="danger" title="刪除區塊">🗑</button>
  `;

  blockBar.innerHTML = html;
  blockBar.dataset.forIdx = String(idx);
  blockBar.classList.add("visible");

  const rect = blockEl.getBoundingClientRect();
  const barRect = blockBar.getBoundingClientRect();
  // Sit right on the block's top edge: a gap would be hovered on the way up.
  const top = Math.max(54, rect.top - barRect.height + 2);
  const left = Math.min(window.innerWidth - barRect.width - 12, Math.max(12, rect.right - barRect.width));
  blockBar.style.top = `${top}px`;
  blockBar.style.left = `${left}px`;
}

// The bar floats above its block, so on the way up to it the pointer crosses the block
// above, and switching at once made the bar jump away before it could be reached. While a
// bar is showing, another block takes it over only after the pointer rests there briefly.
const SWITCH_DELAY = 250;
let pendingSwitch = null; // { blockEl, timer }

function cancelPendingSwitch() {
  if (pendingSwitch) clearTimeout(pendingSwitch.timer);
  pendingSwitch = null;
}

// ===== Pinning =====
// Clicking a block pins the bar to it: hovering other blocks no longer moves the bar,
// it survives re-renders (e.g. after changing alignment), and it follows scrolling.
// Clicking outside the preview blocks, or Esc, unpins.

function pinnedBlockEl() {
  if (state.pinnedBlockIdx === null) return null;
  const active = document.activeElement?.closest?.(`#pages-stage [data-block-idx="${state.pinnedBlockIdx}"]`);
  return active || pagesStage.querySelector(`[data-block-idx="${state.pinnedBlockIdx}"]`);
}

function markPinned() {
  pagesStage.querySelectorAll(".block-pinned").forEach((b) => b.classList.remove("block-pinned"));
  if (state.pinnedBlockIdx === null) return;
  pagesStage
    .querySelectorAll(`[data-block-idx="${state.pinnedBlockIdx}"]`)
    .forEach((b) => b.classList.add("block-pinned"));
}

export function pinBlockBar(blockEl) {
  state.pinnedBlockIdx = Number(blockEl.dataset.blockIdx);
  cancelPendingSwitch();
  clearTimeout(state.hideBarTimer);
  markPinned();
  showBlockBarFor(blockEl);
}

export function unpinBlockBar() {
  state.pinnedBlockIdx = null;
  markPinned();
}

/** After a re-render or scroll: put the bar back on the pinned block (if it still exists). */
export function restorePinnedBlockBar() {
  if (state.pinnedBlockIdx === null) return;
  const el = state.editMode ? pinnedBlockEl() : null;
  if (!el) {
    unpinBlockBar();
    return;
  }
  markPinned();
  showBlockBarFor(el);
}

/** Pointer entered a block: show its bar now, or after a short delay if another block's bar is up. */
export function hoverBlockBar(blockEl) {
  clearTimeout(state.hideBarTimer);
  cancelPendingSwitch();
  if (state.pinnedBlockIdx !== null) {
    // Pinned: other blocks never take the bar over.
    if (Number(blockEl.dataset.blockIdx) === state.pinnedBlockIdx && !blockBar.classList.contains("visible")) {
      showBlockBarFor(blockEl);
    }
    return;
  }
  const showing = blockBar.classList.contains("visible");
  if (!showing || blockBar.dataset.forIdx === blockEl.dataset.blockIdx) {
    showBlockBarFor(blockEl);
    return;
  }
  pendingSwitch = {
    blockEl,
    timer: setTimeout(() => {
      pendingSwitch = null;
      if (blockEl.isConnected && blockEl.matches(":hover") && !blockBar.matches(":hover")) showBlockBarFor(blockEl);
    }, SWITCH_DELAY),
  };
}

/** Pointer left a block. */
export function leaveBlockBarTarget(blockEl) {
  if (pendingSwitch && pendingSwitch.blockEl === blockEl) cancelPendingSwitch();
  scheduleHideBlockBar();
}

export function scheduleHideBlockBar() {
  clearTimeout(state.hideBarTimer);
  if (state.pinnedBlockIdx !== null) return;
  state.hideBarTimer = setTimeout(() => {
    if (!blockBar.matches(":hover") && !blockBar.contains(document.activeElement)) {
      blockBar.classList.remove("visible");
    }
  }, 240);
}

export function hideFloatingBars() {
  cancelPendingSwitch();
  blockBar.classList.remove("visible");
  inlineBar.classList.remove("visible");
  insertMenu.classList.remove("visible");
  hideGapInsert();
  hideImageResize();
}

export function initBlockBar() {
  // Click a block to pin the bar to it; click elsewhere (or Esc) to release it.
  pagesStage.addEventListener("mousedown", (e) => {
    if (!state.editMode) return;
    const blockEl = e.target.closest("[data-block-idx]");
    if (blockEl) pinBlockBar(blockEl);
  });
  document.addEventListener("mousedown", (e) => {
    if (state.pinnedBlockIdx === null) return;
    const t = e.target;
    if (!t.closest) return;
    if (t.closest("#pages-stage [data-block-idx], #block-bar, #inline-bar, #insert-menu, #img-resize-handle")) return;
    unpinBlockBar();
    blockBar.classList.remove("visible");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.pinnedBlockIdx !== null) {
      unpinBlockBar();
      blockBar.classList.remove("visible");
    }
  });

  blockBar.addEventListener("mouseenter", () => {
    clearTimeout(state.hideBarTimer);
    cancelPendingSwitch(); // reached the bar: keep it for its current block
  });
  blockBar.addEventListener("mouseleave", scheduleHideBlockBar);

  const applyWidthInput = (input) => {
    if (state.activeBlockIdx === null) return;
    const raw = input.value.trim();
    const size = normalizeSize(raw);
    if (raw && !size) {
      input.classList.add("invalid");
      return;
    }
    setImageSize(state.activeBlockIdx, { width: size });
  };
  blockBar.addEventListener("keydown", (e) => {
    const input = e.target.closest('input[data-act="img-width"]');
    if (!input) return;
    input.classList.remove("invalid");
    if (e.key === "Enter") {
      e.preventDefault();
      applyWidthInput(input);
    } else if (e.key === "Escape") {
      input.blur();
    }
  });

  blockBar.addEventListener("change", (e) => {
    const widthInput = e.target.closest('input[data-act="img-width"]');
    if (widthInput) {
      applyWidthInput(widthInput);
      return;
    }
    const sel = e.target.closest('select[data-act="code-lang"]');
    if (!sel || state.activeBlockIdx === null) return;
    const tok = state.tokens[state.activeBlockIdx];
    if (!tok || tok.type !== "code") return;
    const newLang = sel.value === "plaintext" ? "" : sel.value;
    const fence = tok.text.includes("```") ? "````" : "```";
    const trailingNl = tok.raw.match(/\n+$/)?.[0] || "\n";
    tok.raw = `${fence}${newLang}\n${tok.text}\n${fence}${trailingNl}`;
    commitTokensToMarkdown(true);
  });

  blockBar.addEventListener("mousedown", (e) => {
    // Save what is being typed first: the action below re-renders the preview.
    flushActiveEdit();
    // Keep focus on active table cell when clicking toolbar buttons
    if (e.target.tagName !== "SELECT" && e.target.tagName !== "INPUT") {
      e.preventDefault();
    }
  });

  blockBar.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn || state.activeBlockIdx === null) return;
    const act = btn.dataset.act;
    const idx = state.activeBlockIdx;

    if (act === "heading") {
      const lvl = Number(btn.dataset.lvl);
      const tok = state.tokens[idx];
      if (!tok) return;
      const body = tok.raw.replace(/^#{1,6}\s+/, "").trim();
      const trailingNl = tok.raw.match(/\n+$/)?.[0] || "\n";
      tok.raw = `${"#".repeat(lvl)} ${body}${trailingNl}`;
      commitTokensToMarkdown(true);
    } else if (act === "to-p") {
      const tok = state.tokens[idx];
      if (!tok) return;
      const body = tok.raw.replace(/^#{1,6}\s+/, "").trim();
      const trailingNl = tok.raw.match(/\n+$/)?.[0] || "\n";
      tok.raw = `${body}${trailingNl}`;
      commitTokensToMarkdown(true);
    } else if (act === "tbl-add-row") {
      modifyTable(idx, "addRow");
    } else if (act === "tbl-add-col") {
      modifyTable(idx, "addCol");
    } else if (act === "tbl-del-row") {
      modifyTable(idx, "delRow");
    } else if (act === "tbl-del-col") {
      modifyTable(idx, "delCol");
    } else if (act === "tbl-align") {
      modifyTable(idx, "align", btn.dataset.align);
    } else if (act === "img-align") {
      setImageAlign(idx, btn.dataset.align);
    } else if (act === "img-size") {
      setImageSize(idx, { width: btn.dataset.size });
    } else if (act === "code-edit") {
      const pre = pagesStage.querySelector(`pre[data-block-idx="${idx}"]`);
      if (pre) openCodeBlockEditor(pre);
    } else if (act === "insert-below") {
      openInsertMenu(idx, btn.getBoundingClientRect());
    } else if (act === "move-up") {
      moveBlock(idx, -1);
    } else if (act === "move-down") {
      moveBlock(idx, 1);
    } else if (act === "duplicate") {
      duplicateBlock(idx);
    } else if (act === "delete") {
      deleteBlock(idx);
    }
  });
}
