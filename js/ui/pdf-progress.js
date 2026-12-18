// Modal progress for PDF import, with a cancel button.
import { el } from "../dom.js";

let onCancel = null;
let showTimer = null;

export function openPdfProgress(fileName, cancel) {
  const dlg = el("pdf-progress");
  onCancel = cancel;
  el("pdf-progress-file").textContent = fileName;
  setPdfProgress({ phase: "load" });
  el("pdf-progress-cancel").disabled = false;
  // Quick imports finish before the dialog would just flash.
  clearTimeout(showTimer);
  showTimer = setTimeout(() => {
    if (!dlg.open) dlg.showModal();
  }, 250);
}

export function setPdfProgress({ phase, page, total, step, steps } = {}) {
  const bar = el("pdf-progress-bar");
  const text = el("pdf-progress-text");
  // Text extraction is ~40% of the work, rendering images the rest.
  let frac = 0;
  if (phase === "load") {
    text.textContent = "正在載入 PDF 解析元件…";
  } else if (phase === "text") {
    frac = 0.05 + 0.35 * (page / total);
    text.textContent = `擷取文字：第 ${page} / ${total} 頁`;
  } else if (phase === "images") {
    frac = 0.4 + 0.55 * (step / steps);
    text.textContent = `擷取圖片：第 ${page} 頁（${step} / ${steps}）`;
  } else if (phase === "assets") {
    frac = 0.97;
    text.textContent = "加入資源…";
  }
  bar.style.width = `${Math.round(frac * 100)}%`;
}

export function closePdfProgress() {
  clearTimeout(showTimer);
  const dlg = el("pdf-progress");
  if (dlg.open) dlg.close();
  onCancel = null;
}

export function initPdfProgress() {
  const dlg = el("pdf-progress");
  const cancel = () => {
    if (!onCancel) return;
    onCancel();
    el("pdf-progress-cancel").disabled = true;
    el("pdf-progress-text").textContent = "正在取消…";
  };
  el("pdf-progress-cancel").addEventListener("click", cancel);
  dlg.addEventListener("cancel", (e) => {
    e.preventDefault(); // Esc cancels the import instead of just hiding the dialog
    cancel();
  });
}
