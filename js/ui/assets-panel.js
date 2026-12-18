// ===== Asset Library Panel =====
// Lists the images in the current project's assets/ folder with usage counts,
// and lets the user insert, locate, copy, add or delete them.

import {
  addImageFile, ASSETS_CHANGED, assetDisplayName, assetEntries, assetUsageCounts, imageMarkdown, isImageFile,
  removeAsset, stripAssetReferences,
} from "../assets.js";
import { el, mdInput, pagesStage } from "../dom.js";
import { ASSET_DRAG_TYPE } from "../editor/image-insert.js";
import { insertMarkdownAfter } from "../editor/blocks.js";
import { jumpAndFlashMarkdown } from "../editor/jump.js";
import { pushHistory } from "../history.js";
import { paginateAndRender } from "../render/paginate.js";
import { state } from "../state.js";
import { escapeXml } from "../utils.js";

const panel = () => el("assets-panel");
const isOpen = () => !panel().hidden;

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function updateBadge() {
  el("assets-count").textContent = String(assetEntries().length);
}

export function renderAssetsPanel() {
  updateBadge();
  if (!isOpen()) return;

  const entries = assetEntries();
  const usage = assetUsageCounts(mdInput.value);
  const unused = entries.filter(([p]) => !usage.get(p)).length;
  const totalBytes = entries.reduce((s, [, a]) => s + a.blob.size, 0);

  el("assets-summary").textContent = entries.length
    ? `${entries.length} 張 · ${formatBytes(totalBytes)}${unused ? ` · ${unused} 張未使用` : ""}`
    : "";
  el("btn-assets-prune").disabled = unused === 0;

  const list = el("assets-list");
  if (entries.length === 0) {
    list.innerHTML = `<div class="assets-empty">目前沒有圖片資源。<br>貼上截圖、拖曳圖片到畫面，或按「＋ 加入圖片」。</div>`;
    return;
  }

  // Used images first, in order of first appearance; unused ones last.
  const order = new Map(Array.from(usage.keys()).map((p, i) => [p, i]));
  entries.sort(([a], [b]) => (order.has(a) ? order.get(a) : 1e9) - (order.has(b) ? order.get(b) : 1e9));

  list.innerHTML = entries
    .map(([path, a]) => {
      const count = usage.get(path) || 0;
      const name = escapeXml(assetDisplayName(path));
      const dims = a.width && a.height ? `${a.width}×${a.height} · ` : "";
      const badge = count
        ? `<span class="asset-badge">使用 ${count} 次</span>`
        : `<span class="asset-badge unused">未使用</span>`;
      return `
        <div class="asset-item${count ? "" : " unused"}" draggable="true" data-path="${escapeXml(path)}">
          <img class="asset-thumb" src="${a.url}" alt="${name}" draggable="false">
          <div class="asset-meta">
            <div class="asset-name" title="${name}">${name}</div>
            <div class="asset-path" title="${escapeXml(path)}">${escapeXml(path)}</div>
            <div class="asset-info">${dims}${formatBytes(a.blob.size)} ${badge}</div>
            <div class="asset-btns">
              <button type="button" data-asset-act="insert" title="插入到目前選取的區塊之後（未選取則加在文件末尾）">插入</button>
              <button type="button" data-asset-act="locate" ${count ? "" : "disabled"} title="捲動到文件中第一次出現的位置">定位</button>
              <button type="button" data-asset-act="copy" title="複製 Markdown 圖片語法">複製語法</button>
              <button type="button" data-asset-act="delete" class="danger" title="從專案刪除">刪除</button>
            </div>
          </div>
        </div>`;
    })
    .join("");
}

function positionPanel() {
  // The toolbar wraps on narrow windows, so sit just below its actual height.
  const bar = document.querySelector(".toolbar");
  const top = bar ? Math.round(bar.getBoundingClientRect().bottom) + 6 : 58;
  panel().style.top = `${top}px`;
  panel().style.maxHeight = `calc(100vh - ${top + 16}px)`;
}

export function setAssetsPanelOpen(open) {
  panel().hidden = !open;
  if (open) positionPanel();
  el("btn-assets").classList.toggle("active", open);
  renderAssetsPanel();
}

function applyMarkdown(next) {
  mdInput.value = next;
  pushHistory(next);
  paginateAndRender();
}

function deleteAsset(path) {
  const count = assetUsageCounts(mdInput.value).get(path) || 0;
  const name = assetDisplayName(path);
  if (count > 0) {
    const ok = confirm(`「${name}」在文件中使用了 ${count} 次。\n刪除會一併移除這些圖片引用（可用 Ctrl+Z 復原）。\n\n確定要刪除嗎？`);
    if (!ok) return;
  }
  removeAsset(path);
  if (count > 0) applyMarkdown(stripAssetReferences(mdInput.value, path));
}

function pruneUnused() {
  const usage = assetUsageCounts(mdInput.value);
  const unused = assetEntries().filter(([p]) => !usage.get(p)).map(([p]) => p);
  if (unused.length === 0) return;
  if (!confirm(`要從專案移除 ${unused.length} 張未使用的圖片嗎？`)) return;
  unused.forEach(removeAsset);
}

function locateAsset(path) {
  const img = Array.from(pagesStage.querySelectorAll("img[data-asset]")).find((i) => i.dataset.asset === path);
  if (!img) return;
  img.scrollIntoView({ behavior: "smooth", block: "center" });
  img.classList.add("asset-flash");
  setTimeout(() => img.classList.remove("asset-flash"), 1400);
  const blockEl = img.closest("[data-block-idx]");
  if (blockEl) jumpAndFlashMarkdown(Number(blockEl.dataset.blockIdx));
}

async function copySyntax(path, btn) {
  const md = imageMarkdown(path, assetDisplayName(path));
  try {
    await navigator.clipboard.writeText(md);
    btn.textContent = "已複製 ✓";
  } catch {
    prompt("複製下列 Markdown 語法：", md);
  }
  setTimeout(() => (btn.textContent = "複製語法"), 1200);
}

function insertAsset(path) {
  const idx = state.activeBlockIdx;
  const valid = idx !== null && state.tokens[idx] && state.tokens[idx].type !== "space";
  insertMarkdownAfter(valid ? idx : -1, imageMarkdown(path, assetDisplayName(path)) + "\n");
}

async function addFiles(files) {
  for (const f of files) {
    if (!isImageFile(f)) continue;
    try {
      await addImageFile(f);
    } catch (err) {
      alert(err.message || String(err));
    }
  }
}

export function initAssetsPanel() {
  el("btn-assets").addEventListener("click", () => setAssetsPanelOpen(!isOpen()));
  el("btn-assets-close").addEventListener("click", () => setAssetsPanelOpen(false));
  el("btn-assets-prune").addEventListener("click", pruneUnused);

  const upload = el("asset-upload");
  el("btn-assets-upload").addEventListener("click", () => {
    upload.value = "";
    upload.click();
  });
  upload.addEventListener("change", () => addFiles(Array.from(upload.files || [])));

  const list = el("assets-list");
  list.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-asset-act]");
    if (!btn) return;
    const path = btn.closest(".asset-item")?.dataset.path;
    if (!path) return;
    const act = btn.dataset.assetAct;
    if (act === "insert") insertAsset(path);
    else if (act === "locate") locateAsset(path);
    else if (act === "copy") copySyntax(path, btn);
    else if (act === "delete") deleteAsset(path);
  });

  list.addEventListener("dragstart", (e) => {
    const item = e.target.closest(".asset-item");
    if (!item) return;
    const path = item.dataset.path;
    e.dataTransfer.setData(ASSET_DRAG_TYPE, path);
    e.dataTransfer.setData("text/plain", imageMarkdown(path, assetDisplayName(path)));
    e.dataTransfer.effectAllowed = "copy";
    const thumb = item.querySelector(".asset-thumb");
    if (thumb) e.dataTransfer.setDragImage(thumb, 36, 36);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen()) setAssetsPanelOpen(false);
  });

  window.addEventListener("resize", () => isOpen() && positionPanel());
  document.addEventListener(ASSETS_CHANGED, renderAssetsPanel);
  document.addEventListener("md:rendered", renderAssetsPanel);
  updateBadge();
}
