// Dialog shown after importing a PDF: what was recovered, dropped or uncertain.
import { el } from "../dom.js";

const COUNT_LABELS = [
  ["headings", "標題"],
  ["paragraphs", "段落"],
  ["listItems", "清單項目"],
  ["quotes", "引用"],
  ["tables", "表格"],
  ["codeBlocks", "程式碼區塊"],
  ["links", "超連結"],
];

function li(text) {
  const n = document.createElement("li");
  n.textContent = text;
  return n;
}

/**
 * @param {object} opts
 * @param {string} opts.fileName
 * @param {object} [opts.report]   report from importPdf
 * @param {string} [opts.error]    error message instead of a report
 * @param {Function} [opts.onApplySettings] shown as a button when given
 */
export function showImportReport({ fileName, report, error, onApplySettings }) {
  const dlg = el("import-report");
  const title = el("import-report-title");
  const summary = el("import-report-summary");
  const counts = el("import-report-counts");
  const notes = el("import-report-notes");
  const applyBtn = el("import-report-apply");

  counts.innerHTML = "";
  notes.innerHTML = "";
  applyBtn.hidden = true;
  applyBtn.textContent = "套用 PDF 內的版面設定";
  dlg.classList.remove("is-error", "is-lossless");

  if (error) {
    title.textContent = "無法匯入 PDF";
    summary.textContent = `${fileName}：${error}`;
    dlg.classList.add("is-error");
  } else if (report.mode === "lossless") {
    title.textContent = "已完整還原 Markdown";
    summary.textContent = `${fileName} 是由本工具匯出的 PDF，內含原始碼，已一字不差還原（共 ${report.pages} 頁）。`;
    dlg.classList.add("is-lossless");
    if (onApplySettings) {
      applyBtn.hidden = false;
      applyBtn.onclick = () => {
        onApplySettings();
        applyBtn.hidden = true;
        notes.appendChild(li("已套用 PDF 內的主題、浮水印與頁首頁尾設定。"));
      };
      notes.appendChild(li("這份 PDF 也記錄了當時的主題、浮水印與頁首頁尾設定，可以一併套用。"));
    }
    for (const note of report.notes || []) notes.appendChild(li(note));
  } else {
    title.textContent = "已從 PDF 推測出 Markdown";
    summary.textContent =
      `${fileName}（共 ${report.pages} 頁）不含原始碼，以下內容是依字級、粗細、縮排與對齊推測的結構，請檢查後再使用。`;
    for (const [key, label] of COUNT_LABELS) {
      const v = report.counts[key];
      if (!v) continue;
      const n = document.createElement("span");
      n.className = "count-chip";
      n.textContent = `${label} ${v}`;
      counts.appendChild(n);
    }
    for (const note of report.notes) notes.appendChild(li(note));
    if (onApplySettings) {
      applyBtn.textContent = "改成橫向版面";
      applyBtn.hidden = false;
      applyBtn.onclick = () => {
        onApplySettings();
        applyBtn.hidden = true;
        notes.appendChild(li("已改成橫向版面，可在「設定」改回直向。"));
      };
      notes.appendChild(li("這份 PDF 是橫向簡報，每張投影片各占一頁；改成橫向版面會比較接近原本的樣子。"));
    }
  }

  if (!dlg.open) dlg.showModal();
}

export function initImportReport() {
  const dlg = el("import-report");
  el("import-report-close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close(); // click on backdrop
  });
}
