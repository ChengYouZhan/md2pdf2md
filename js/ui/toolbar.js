import { blockBar, btnEditMode, btnRedo, btnUndo, el, inlineBar, mdInput, previewPane, workspace } from "../dom.js";
import { hideFloatingBars, restorePinnedBlockBar, unpinBlockBar } from "../editor/block-bar.js";
import { doRedo, doUndo, pushHistory } from "../history.js";
import { fitPreviewZoom, paginateAndRender } from "../render/paginate.js";
import { state } from "../state.js";

let renderTimer = null;

export function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => {
    pushHistory(mdInput.value);
    paginateAndRender();
  }, 100);
}

export function initToolbar() {
  // Global Undo / Redo shortcut when focused in preview
  document.addEventListener("keydown", (e) => {
    if (document.activeElement === mdInput) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      doUndo();
    } else if (mod && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
      e.preventDefault();
      doRedo();
    }
  });

  // Edit mode toggle
  btnEditMode.addEventListener("click", () => {
    state.editMode = !state.editMode;
    unpinBlockBar();
    btnEditMode.textContent = state.editMode ? "✏️ 互動編輯：開" : "👁 唯讀預覽";
    btnEditMode.className = state.editMode ? "btn btn-edit-on" : "btn btn-secondary";
    previewPane.classList.toggle("edit-enabled", state.editMode);
    hideFloatingBars();
    paginateAndRender();
  });

  btnUndo.addEventListener("click", doUndo);
  btnRedo.addEventListener("click", doRedo);

  // View mode switcher
  el("view-switch").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-mode]");
    if (!btn) return;
    el("view-switch").querySelectorAll("button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    workspace.className = `workspace mode-${btn.dataset.mode}`;
    hideFloatingBars();
    setTimeout(fitPreviewZoom, 30);
  });

  // Editor & file loading
  mdInput.addEventListener("input", scheduleRender);

  el("btn-export").addEventListener("click", () => {
    hideFloatingBars();
    window.print();
  });
  window.addEventListener("resize", () => {
    hideFloatingBars();
    fitPreviewZoom();
    restorePinnedBlockBar();
  });
  previewPane.addEventListener("scroll", () => {
    inlineBar.classList.remove("visible");
    // A pinned bar follows its block; an unpinned (hover) bar just goes away.
    if (state.pinnedBlockIdx !== null) restorePinnedBlockBar();
    else blockBar.classList.remove("visible");
  });
}
