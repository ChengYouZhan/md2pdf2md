import { dropOverlay, el, fileLabel, filePicker, mdInput } from "../dom.js";
import { pushHistory } from "../history.js";
import { paginateAndRender } from "../render/paginate.js";
import { state } from "../state.js";
import { DEFAULTS } from "../config.js";
import { describePdfError, importPdf } from "../pdf/import.js";
import { showImportReport } from "./import-report.js";
import { applyAll, syncInputsFromSettings } from "./settings-panel.js";

function isPdf(file) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

function setDocument(md, file, baseName) {
  mdInput.value = md;
  state.currentFileName = baseName;
  document.title = baseName;
  fileLabel.textContent = `目前檔案：${file.name}`;
  pushHistory(mdInput.value);
  paginateAndRender();
}

async function loadPdf(file) {
  const prevLabel = fileLabel.textContent;
  fileLabel.textContent = `正在解析 PDF：${file.name}…`;
  try {
    const result = await importPdf(file, (p, n) => {
      fileLabel.textContent = `正在解析 PDF：${file.name}（${p} / ${n} 頁）…`;
    });
    if (!result.md.trim() && result.report.mode !== "lossless") {
      fileLabel.textContent = prevLabel;
      showImportReport({ fileName: file.name, report: result.report });
      return;
    }
    setDocument(result.md, file, file.name.replace(/\.pdf$/i, ""));
    showImportReport({
      fileName: file.name,
      report: result.report,
      onApplySettings: result.settings
        ? () => {
            state.settings = { ...DEFAULTS, ...result.settings };
            syncInputsFromSettings();
            applyAll();
          }
        : null,
    });
  } catch (err) {
    fileLabel.textContent = prevLabel;
    showImportReport({ fileName: file.name, error: describePdfError(err) });
  }
}

export function loadFile(file) {
  if (!file) return;
  if (isPdf(file)) {
    loadPdf(file);
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    setDocument(e.target.result, file, file.name.replace(/\.(md|markdown|txt)$/i, ""));
  };
  reader.readAsText(file, "utf-8");
}

export function initFileIO() {
  el("btn-open").addEventListener("click", () => filePicker.click());
  filePicker.addEventListener("change", (e) => {
    loadFile(e.target.files[0]);
    filePicker.value = ""; // allow re-opening the same file
  });

  // Drag & Drop
  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.add("active");
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("dragleave", () => {
    dragDepth--;
    if (dragDepth <= 0) {
      dragDepth = 0;
      dropOverlay.classList.remove("active");
    }
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.remove("active");
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      loadFile(e.dataTransfer.files[0]);
    }
  });
}
