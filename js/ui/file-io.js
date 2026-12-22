import { addImageFile, clearAssets, isImageFile, referencedAssetPaths } from "../assets.js";
import { DEFAULTS } from "../config.js";
import { dropOverlay, el, fileLabel, filePicker, mdInput } from "../dom.js";
import { ASSET_DRAG_TYPE, insertDroppedImages, insertExistingAsset } from "../editor/image-insert.js";
import { resetHistory } from "../history.js";
import { pdfImageRef } from "../pdf/heuristics.js";
import { describePdfError, ImportCancelled, importPdf, loadPdfjs } from "../pdf/import.js";
import { buildProject, isProjectFile, openProjectBytes, PROJECT_EXT, saveProjectFile } from "../project/mdproject.js";
import { paginateAndRender } from "../render/paginate.js";
import { state } from "../state.js";
import { showImportReport } from "./import-report.js";
import { closePdfProgress, openPdfProgress, setPdfProgress } from "./pdf-progress.js";
import { applyAll, syncInputsFromSettings } from "./settings-panel.js";

function isPdf(file) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

function setDocument(markdown, displayName, baseName) {
  mdInput.value = markdown;
  state.currentFileName = baseName;
  document.title = baseName || "MD2PDF2MD";
  fileLabel.textContent = `目前檔案：${displayName}`;
  // Undoing into the previous document would mix the two.
  resetHistory(mdInput.value);
}

/** Preload pdf.js as soon as a PDF might be coming (picker opened, PDF dragged in). */
function warmUpPdfjs() {
  loadPdfjs().catch(() => {}); // a failure is reported when the PDF is actually opened
}

let pdfBusy = false;

async function loadPdf(file) {
  if (pdfBusy) return;
  pdfBusy = true;
  const signal = { cancelled: false };
  openPdfProgress(file.name, () => (signal.cancelled = true));
  try {
    const result = await importPdf(
      file,
      (p) => setPdfProgress(p),
      signal
    );
    if (signal.cancelled) throw new ImportCancelled();
    if (!result.md.trim() && result.report.mode !== "lossless") {
      closePdfProgress();
      showImportReport({ fileName: file.name, report: result.report });
      return;
    }
    // Everything is extracted: only now touch the document.
    // An imported PDF starts a new document: images from a previous project no longer apply.
    setPdfProgress({ phase: "assets" });
    clearAssets();
    let md = result.md;
    for (const im of result.images) {
      const ext = im.blob.type === "image/jpeg" ? "jpg" : "png";
      const path = await addImageFile(new File([im.blob], `${im.name}.${ext}`, { type: im.blob.type }));
      const ref = pdfImageRef(im.id);
      md = md.split(`(${ref})`).join(`(${path})`).split(`"${ref}"`).join(`"${path}"`);
    }
    if (result.report.mode === "lossless") {
      const refs = referencedAssetPaths(md).size;
      if (refs) {
        result.report.notes.push(`文件引用了 ${refs} 張圖片，但 PDF 只保存文字原始碼，圖片無法還原；請改開啟當初的 .mdproject 專案檔取回圖片。`);
      }
    }
    closePdfProgress();
    setDocument(md, file.name, file.name.replace(/\.pdf$/i, ""));
    paginateAndRender();
    showImportReport({
      fileName: file.name,
      report: result.report,
      onApplySettings: result.settings
        ? () => {
            state.settings = { ...DEFAULTS, ...result.settings };
            syncInputsFromSettings();
            applyAll();
          }
        : result.report.slides && state.settings.orient !== "landscape"
          ? () => {
              state.settings.orient = "landscape";
              syncInputsFromSettings();
              applyAll();
            }
          : null,
    });
  } catch (err) {
    closePdfProgress();
    if (err instanceof ImportCancelled || signal.cancelled) {
      fileLabel.textContent = `已取消匯入：${file.name}`;
      return;
    }
    console.error(err);
    showImportReport({ fileName: file.name, error: describePdfError(err) });
  } finally {
    pdfBusy = false;
  }
}

export function loadFile(file) {
  if (!file) return;
  if (isPdf(file)) {
    loadPdf(file);
    return;
  }
  if (isProjectFile(file)) {
    openProject(file);
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    // A plain .md starts a new document: images from a previous project no longer apply.
    clearAssets();
    setDocument(e.target.result, file.name, file.name.replace(/\.(md|markdown|txt)$/i, ""));
    paginateAndRender();
  };
  reader.readAsText(file, "utf-8");
}

export async function openProject(file) {
  try {
    const result = await openProjectBytes(await file.arrayBuffer());
    state.settings = { ...DEFAULTS, ...result.settings };
    const baseName = file.name.slice(0, -PROJECT_EXT.length) || result.title;
    setDocument(result.markdown, file.name, baseName);
    syncInputsFromSettings();
    applyAll(); // applies theme/page vars, re-renders and persists settings
    if (result.warnings.length) alert(result.warnings.join("\n"));
  } catch (err) {
    console.error(err);
    alert(`無法開啟專案：${err.message || err}`);
  }
}

export async function saveProject() {
  const btn = el("btn-save-project");
  btn.disabled = true;
  try {
    const firstH1 = mdInput.value.match(/^#\s+(.+)$/m);
    const title = state.currentFileName || (firstH1 ? firstH1[1].trim() : "document");
    const bytes = await buildProject({ markdown: mdInput.value, settings: state.settings, title });
    const savedAs = await saveProjectFile(bytes, title);
    if (savedAs) fileLabel.textContent = `已儲存：${savedAs}`;
  } catch (err) {
    console.error(err);
    alert(`儲存專案失敗：${err.message || err}`);
  } finally {
    btn.disabled = false;
  }
}

export function initFileIO() {
  el("btn-open").addEventListener("click", () => {
    warmUpPdfjs();
    filePicker.click();
  });
  filePicker.addEventListener("change", (e) => {
    loadFile(e.target.files[0]);
    filePicker.value = ""; // allow re-opening the same file
  });
  el("btn-save-project").addEventListener("click", saveProject);

  // Drag & Drop
  let dragDepth = 0;
  const isAssetDrag = (e) => Array.from(e.dataTransfer?.types || []).includes(ASSET_DRAG_TYPE);
  window.addEventListener("dragenter", (e) => {
    e.preventDefault();
    if (isAssetDrag(e)) return; // dragging a thumbnail from the asset panel: no file overlay
    if (Array.from(e.dataTransfer?.items || []).some((it) => it.type === "application/pdf")) warmUpPdfjs();
    dragDepth++;
    dropOverlay.classList.add("active");
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("dragleave", (e) => {
    if (isAssetDrag(e)) return;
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
    const assetPath = e.dataTransfer?.getData(ASSET_DRAG_TYPE);
    if (assetPath) {
      insertExistingAsset(assetPath, document.elementFromPoint(e.clientX, e.clientY) || e.target);
      return;
    }
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length === 0) return;
    const images = files.filter(isImageFile);
    if (images.length === files.length) {
      // The overlay covers the page while dragging; find what is underneath the pointer.
      const target = document.elementFromPoint(e.clientX, e.clientY) || e.target;
      insertDroppedImages(images, target);
      return;
    }
    loadFile(files.find((f) => !isImageFile(f)));
  });
}
