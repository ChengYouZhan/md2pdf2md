import { dropOverlay, el, fileLabel, filePicker, mdInput } from "../dom.js";
import { pushHistory } from "../history.js";
import { paginateAndRender } from "../render/paginate.js";
import { state } from "../state.js";

export function loadFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    mdInput.value = e.target.result;
    state.currentFileName = file.name.replace(/\.(md|markdown|txt)$/i, "");
    document.title = state.currentFileName;
    fileLabel.textContent = `目前檔案：${file.name}`;
    pushHistory(mdInput.value);
    paginateAndRender();
  };
  reader.readAsText(file, "utf-8");
}

export function initFileIO() {
  el("btn-open").addEventListener("click", () => filePicker.click());
  filePicker.addEventListener("change", (e) => loadFile(e.target.files[0]));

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
