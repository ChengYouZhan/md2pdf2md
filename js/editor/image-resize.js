import { pagesStage } from "../dom.js";
import { state } from "../state.js";
import { setImageSize } from "./image-align.js";
import { imageBlockFromElement } from "./image-block.js";

// ===== Drag-to-resize handle for images =====
// One floating handle follows the hovered image (it is never part of the page, so it
// cannot disturb pagination). Dragging sets the width in CSS px, keeping the aspect
// ratio; holding Shift also sets the height. Releasing writes the size to Markdown.

const MIN_SIZE = 24;
let handle = null;
let label = null;
let target = null; // { img, blockEl }
let drag = null;
let hideTimer = null;

function blockOf(img) {
  const blockEl = img.closest("#pages-stage p[data-block-idx]");
  return blockEl && imageBlockFromElement(blockEl) ? blockEl : null;
}

function place() {
  if (!target || !target.img.isConnected) return hide();
  const r = target.img.getBoundingClientRect();
  handle.style.left = `${r.right - 8}px`;
  handle.style.top = `${r.bottom - 8}px`;
  handle.classList.add("visible");
}

function hide() {
  if (drag) return;
  handle.classList.remove("visible");
  target?.img.classList.remove("img-resize-target");
  target = null;
}

function showFor(img) {
  const blockEl = blockOf(img);
  if (!blockEl) return;
  clearTimeout(hideTimer);
  if (target?.img !== img) {
    target?.img.classList.remove("img-resize-target");
    target = { img, blockEl };
    img.classList.add("img-resize-target");
  }
  place();
}

function scheduleHide() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (!handle.matches(":hover")) hide();
  }, 200);
}

function onPointerDown(e) {
  if (!target || e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const { img, blockEl } = target;
  const rect = img.getBoundingClientRect();
  // The preview may be zoomed out; convert screen px back to page CSS px.
  const scale = img.offsetWidth ? rect.width / img.offsetWidth : 1;
  const body = img.closest(".page-body");
  drag = {
    img,
    blockEl,
    startX: e.clientX,
    startY: e.clientY,
    startW: rect.width / scale,
    startH: rect.height / scale,
    scale,
    maxW: body ? body.clientWidth : Infinity,
    prev: { width: img.style.width, height: img.style.height },
    width: 0,
    height: 0,
  };
  handle.setPointerCapture(e.pointerId);
  document.body.classList.add("img-resizing");
}

function onPointerMove(e) {
  if (!drag) return;
  const w = Math.round(Math.min(drag.maxW, Math.max(MIN_SIZE, drag.startW + (e.clientX - drag.startX) / drag.scale)));
  drag.width = w;
  drag.img.style.width = `${w}px`;
  if (e.shiftKey) {
    drag.height = Math.round(Math.max(MIN_SIZE, drag.startH + (e.clientY - drag.startY) / drag.scale));
    drag.img.style.height = `${drag.height}px`;
  } else {
    drag.height = 0;
    drag.img.style.height = "";
  }
  label.textContent = drag.height ? `${w} × ${drag.height} px` : `寬 ${w} px`;
  label.style.left = `${e.clientX + 14}px`;
  label.style.top = `${e.clientY + 14}px`;
  label.classList.add("visible");
  place();
}

function onPointerUp() {
  if (!drag) return;
  const d = drag;
  drag = null;
  label.classList.remove("visible");
  document.body.classList.remove("img-resizing");
  if (!d.width) {
    // A click without movement: nothing to change.
    d.img.style.width = d.prev.width;
    d.img.style.height = d.prev.height;
    return;
  }
  const idx = Number(d.blockEl.dataset.blockIdx);
  const imgs = Array.from(d.blockEl.querySelectorAll("img"));
  const imageIndex = imgs.length > 1 ? imgs.indexOf(d.img) : null;
  hide();
  setImageSize(idx, { width: String(d.width), height: d.height ? String(d.height) : "" }, imageIndex);
}

export function hideImageResize() {
  if (handle) hide();
}

export function initImageResize() {
  handle = document.createElement("div");
  handle.className = "img-resize-handle";
  handle.id = "img-resize-handle";
  handle.title = "拖曳調整圖片大小（按住 Shift 可自由調整長寬）";
  label = document.createElement("div");
  label.className = "img-resize-label";
  document.body.append(handle, label);

  pagesStage.addEventListener("mouseover", (e) => {
    if (!state.editMode || drag) return;
    const img = e.target.closest && e.target.closest("img");
    if (img && pagesStage.contains(img)) showFor(img);
  });
  pagesStage.addEventListener("mouseout", (e) => {
    if (e.target.closest && e.target.closest("img")) scheduleHide();
  });
  handle.addEventListener("mouseenter", () => clearTimeout(hideTimer));
  handle.addEventListener("mouseleave", scheduleHide);
  handle.addEventListener("pointerdown", onPointerDown);
  handle.addEventListener("pointermove", onPointerMove);
  handle.addEventListener("pointerup", onPointerUp);
  handle.addEventListener("pointercancel", onPointerUp);
  document.getElementById("preview-pane").addEventListener("scroll", () => (drag ? place() : hide()), { passive: true });
  window.addEventListener("resize", () => hide());
}
