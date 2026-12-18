// ===== .mdproject package (ZIP) =====
//   manifest.json   format/version + document settings (theme, watermark, header/footer…)
//   document.md     Markdown; images referenced as assets/<hash>.<ext>
//   assets/…        image files
// Renaming to .zip and extracting gives a plain Markdown file + image folder.

import { DEFAULTS } from "../config.js";
import {
  assetEntries, clearAssets, getAsset, isAssetPath, normalizePath, putAsset, referencedAssetPaths, typeFromPath,
} from "../assets.js";

export const PROJECT_EXT = ".mdproject";
export const FORMAT_ID = "mdproject";
export const FORMAT_VERSION = 1;
const DOC_NAME = "document.md";
const MANIFEST_NAME = "manifest.json";

// Defensive limits when opening packages from others (zip bombs, junk files).
const MAX_ENTRY_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_BYTES = 300 * 1024 * 1024;
const MAX_ENTRIES = 2000;

const FFLATE_URL = "https://cdn.jsdelivr.net/npm/fflate@0.8.4/esm/browser.js";
let fflatePromise = null;
function loadFflate() {
  if (!fflatePromise) {
    fflatePromise = import(FFLATE_URL).catch((err) => {
      fflatePromise = null;
      throw new Error(`無法載入壓縮元件（fflate），請確認網路連線。\n${err.message || err}`);
    });
  }
  return fflatePromise;
}

export function isProjectFile(file) {
  return !!file && file.name.toLowerCase().endsWith(PROJECT_EXT);
}

/** Build the .mdproject bytes. Only assets referenced by the Markdown are packed. */
export async function buildProject({ markdown, settings, title }) {
  const { zipSync, strToU8 } = await loadFflate();
  const used = referencedAssetPaths(markdown);
  const files = {};
  const assetList = [];
  for (const path of used) {
    const asset = getAsset(path);
    if (!asset) continue; // referenced but missing: keep the link, nothing to pack
    const bytes = new Uint8Array(await asset.blob.arrayBuffer());
    // Images are already compressed; store them without deflate.
    files[path] = [bytes, { level: 0 }];
    assetList.push({ path, name: asset.name || "", type: asset.type, bytes: bytes.length, width: asset.width, height: asset.height });
  }
  const now = new Date().toISOString();
  const manifest = {
    format: FORMAT_ID,
    version: FORMAT_VERSION,
    generator: "MD2PDF2MD",
    title: title || "",
    document: DOC_NAME,
    modified: now,
    settings,
    assets: assetList,
  };
  files[MANIFEST_NAME] = strToU8(JSON.stringify(manifest, null, 2));
  files[DOC_NAME] = strToU8(markdown);
  return zipSync(files, { level: 6, mtime: new Date() });
}

/** Save via the File System Access API when available, otherwise a download. */
export async function saveProjectFile(bytes, baseName) {
  const fileName = `${(baseName || "document").replace(/[\\/:*?"<>|]+/g, "_")}${PROJECT_EXT}`;
  const blob = new Blob([bytes], { type: "application/zip" });
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: "MD2PDF2MD 專案", accept: { "application/zip": [PROJECT_EXT] } }],
      });
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
      return handle.name;
    } catch (err) {
      if (err && err.name === "AbortError") return null; // user cancelled
      console.warn("showSaveFilePicker failed, falling back to download", err);
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return fileName;
}

function unzipChecked(unzipSync, data, opts) {
  try {
    return unzipSync(data, opts);
  } catch (err) {
    // Our own limit errors are already user-facing; fflate's are not.
    if (/[\u4e00-\u9fff]/.test(err.message || "")) throw err;
    throw new Error(`檔案已損毀或不是 ${PROJECT_EXT} 格式（${err.message || err}）。`);
  }
}

/**
 * Parse a .mdproject and load its images into the asset store.
 * Returns { markdown, settings, title, warnings }.
 */
export async function openProjectBytes(buffer) {
  const { unzipSync, strFromU8 } = await loadFflate();
  const data = new Uint8Array(buffer);
  let total = 0;
  let count = 0;
  const skipped = [];
  const entries = unzipChecked(unzipSync, data, {
    filter(file) {
      const name = normalizePath(file.name);
      count++;
      if (count > MAX_ENTRIES) throw new Error("專案檔內含檔案數量過多，已停止開啟。");
      if (name.endsWith("/")) return false;
      const wanted = name === DOC_NAME || name === MANIFEST_NAME || (isAssetPath(name) && typeFromPath(name));
      if (!wanted) {
        skipped.push(name);
        return false;
      }
      if (file.originalSize > MAX_ENTRY_BYTES) throw new Error(`檔案過大：${name}`);
      total += file.originalSize;
      if (total > MAX_TOTAL_BYTES) throw new Error("專案解壓縮後過大，已停止開啟。");
      return true;
    },
  });

  if (!entries[DOC_NAME]) throw new Error(`不是有效的 ${PROJECT_EXT} 檔（缺少 ${DOC_NAME}）。`);

  let manifest = {};
  if (entries[MANIFEST_NAME]) {
    try {
      manifest = JSON.parse(strFromU8(entries[MANIFEST_NAME]));
    } catch {
      manifest = {};
    }
  }
  const warnings = [];
  if (manifest.format && manifest.format !== FORMAT_ID) warnings.push(`未知的格式識別：${manifest.format}`);
  if (Number(manifest.version) > FORMAT_VERSION) warnings.push(`此專案由較新版本建立（v${manifest.version}），部分內容可能無法正確顯示。`);
  if (skipped.length) warnings.push(`已略過 ${skipped.length} 個非圖片檔案。`);

  const names = new Map();
  if (Array.isArray(manifest.assets)) {
    for (const a of manifest.assets) {
      if (a && typeof a.path === "string" && typeof a.name === "string") names.set(normalizePath(a.path), a.name);
    }
  }
  clearAssets();
  for (const [name, bytes] of Object.entries(entries)) {
    const path = normalizePath(name);
    if (!isAssetPath(path)) continue;
    await putAsset(path, new Blob([bytes], { type: typeFromPath(path) }), names.get(path) || "");
  }

  // Only accept known setting keys with the default's primitive type.
  const settings = {};
  const src = manifest.settings && typeof manifest.settings === "object" ? manifest.settings : {};
  for (const [k, def] of Object.entries(DEFAULTS)) {
    if (k in src && typeof src[k] === typeof def) settings[k] = src[k];
  }

  return {
    markdown: strFromU8(entries[DOC_NAME]),
    settings,
    title: typeof manifest.title === "string" ? manifest.title : "",
    warnings,
    assetCount: assetEntries().length,
  };
}
