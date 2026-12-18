import { addImageFile, assetDisplayName, imageMarkdown, isImageFile } from "../assets.js";
import { el, insertMenu, mdInput, pagesStage } from "../dom.js";
import { state } from "../state.js";
import { insertMarkdownAfter } from "./blocks.js";

/** Store the images and return one Markdown line per image. */
async function filesToMarkdown(files) {
  const lines = [];
  for (const file of files) {
    if (!isImageFile(file)) continue;
    try {
      const path = await addImageFile(file);
      lines.push(imageMarkdown(path, file.name));
    } catch (err) {
      console.warn(err);
      alert(err.message || String(err));
    }
  }
  return lines;
}

/** Insert images as new block(s) after token `afterIdx` (-1 = end of document). */
export async function insertImagesAfter(files, afterIdx) {
  const lines = await filesToMarkdown(files);
  if (lines.length === 0) return false;
  insertMarkdownAfter(afterIdx, lines.join("\n\n") + "\n");
  return true;
}

/** Insert Markdown block text at the caret of the source editor, padded with blank lines. */
export function insertMarkdownAtCaret(markdown) {
  const { selectionStart: s, selectionEnd: e, value } = mdInput;
  const before = value.slice(0, s);
  const lead = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  mdInput.setRangeText(`${lead}${markdown}\n\n`, s, e, "end");
  mdInput.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Insert images at the caret of the Markdown source editor. */
export async function insertImagesAtCaret(files) {
  const lines = await filesToMarkdown(files);
  if (lines.length === 0) return false;
  insertMarkdownAtCaret(lines.join("\n\n"));
  return true;
}

// Drag payload type used by the asset panel thumbnails.
export const ASSET_DRAG_TYPE = "application/x-md2pdf2md-asset";

/** Insert an image that already exists in the asset store, routed by drop target. */
export function insertExistingAsset(path, target) {
  const md = imageMarkdown(path, assetDisplayName(path));
  if (target === mdInput || (target && target.closest && target.closest("#md-input"))) {
    insertMarkdownAtCaret(md);
  } else {
    insertMarkdownAfter(blockIdxOf(target), md + "\n");
  }
}

function blockIdxOf(node) {
  const blockEl = node && node.closest ? node.closest("#pages-stage [data-block-idx]") : null;
  if (!blockEl) return -1;
  const idx = Number(blockEl.dataset.blockIdx);
  return Number.isNaN(idx) ? -1 : idx;
}

/** Route dropped image files by where they were dropped. */
export function insertDroppedImages(files, target) {
  if (target === mdInput || (target && target.closest && target.closest("#md-input"))) {
    return insertImagesAtCaret(files);
  }
  return insertImagesAfter(files, blockIdxOf(target));
}

function clipboardImages(e) {
  const items = Array.from(e.clipboardData?.items || []);
  return items
    .filter((it) => it.kind === "file")
    .map((it) => it.getAsFile())
    .filter(isImageFile);
}

export function initImageInsert() {
  const picker = el("image-picker");

  // "圖片" entry in the insert menu
  insertMenu.addEventListener("click", (e) => {
    const btn = e.target.closest('button[data-insert="image"]');
    if (!btn) return;
    picker.dataset.afterIdx = String(state.insertAfterIdx ?? -1);
    insertMenu.classList.remove("visible");
    picker.value = "";
    picker.click();
  });

  picker.addEventListener("change", () => {
    const files = Array.from(picker.files || []);
    const afterIdx = Number(picker.dataset.afterIdx ?? -1);
    if (files.length) insertImagesAfter(files, Number.isNaN(afterIdx) ? -1 : afterIdx);
  });

  // Paste screenshots / copied images
  mdInput.addEventListener("paste", (e) => {
    const files = clipboardImages(e);
    if (files.length === 0) return;
    e.preventDefault();
    insertImagesAtCaret(files);
  });

  pagesStage.addEventListener("paste", (e) => {
    const files = clipboardImages(e);
    if (files.length === 0) return;
    e.preventDefault();
    const idx = blockIdxOf(document.activeElement) >= 0 ? blockIdxOf(document.activeElement) : blockIdxOf(e.target);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    insertImagesAfter(files, idx);
  });
}
