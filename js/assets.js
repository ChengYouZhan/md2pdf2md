import { sha256 } from "./sha256.js";
// ===== Image Asset Store =====
// Images live in memory as Blobs keyed by their project-relative path
// (e.g. "assets/3fa2c1d4e5b6.png"). Markdown always references that path;
// the preview swaps it for a blob: URL at render time.

export const ASSET_DIR = "assets/";

// Accepted image types -> file extension used inside the project.
export const IMAGE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};
const EXT_TO_TYPE = Object.fromEntries(Object.entries(IMAGE_TYPES).map(([t, e]) => [e, t]));
EXT_TO_TYPE.jpeg = "image/jpeg";

// Downscale very large raster images on insert to keep projects small.
const MAX_DIMENSION = 2400;
const RECOMPRESS_BYTES = 1.5 * 1024 * 1024;

const store = new Map(); // path -> { blob, url, width, height, type, name }
// Deleted assets are parked here (not revoked) so Undo can bring their references back.
const trash = new Map();

export const ASSETS_CHANGED = "md:assets-changed";
function notifyChanged() {
  document.dispatchEvent(new CustomEvent(ASSETS_CHANGED));
}

export function isImageFile(file) {
  return !!file && Object.prototype.hasOwnProperty.call(IMAGE_TYPES, file.type);
}

export function typeFromPath(path) {
  const ext = (path.split(".").pop() || "").toLowerCase();
  return EXT_TO_TYPE[ext] || null;
}

export function getAsset(path) {
  path = normalizePath(path);
  if (store.has(path)) return store.get(path);
  if (trash.has(path)) {
    // Referenced again (e.g. after Undo): restore it.
    store.set(path, trash.get(path));
    trash.delete(path);
    queueMicrotask(notifyChanged);
    return store.get(path);
  }
  return null;
}

export function hasAssets() {
  return store.size > 0;
}

export function assetEntries() {
  return Array.from(store.entries());
}

export function clearAssets() {
  for (const a of [...store.values(), ...trash.values()]) URL.revokeObjectURL(a.url);
  store.clear();
  trash.clear();
  notifyChanged();
}

/** Remove from the visible store; kept in the trash until the next clearAssets(). */
export function removeAsset(path) {
  path = normalizePath(path);
  const asset = store.get(path);
  if (!asset) return false;
  store.delete(path);
  trash.set(path, asset);
  notifyChanged();
  return true;
}

/** Display name: original file name when known, else the hashed file name. */
export function assetDisplayName(path) {
  const a = store.get(normalizePath(path)) || trash.get(normalizePath(path));
  return (a && a.name) || normalizePath(path).slice(ASSET_DIR.length);
}

export function normalizePath(path) {
  return String(path || "").trim().replace(/^\.\//, "");
}

export function isAssetPath(path) {
  return normalizePath(path).startsWith(ASSET_DIR);
}

async function sha256Hex(buf) {
  // crypto.subtle only exists on HTTPS / localhost; plain-HTTP intranet hosts need the JS version.
  const digest = globalThis.crypto?.subtle ? await crypto.subtle.digest("SHA-256", buf) : sha256(buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function loadImageDims(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight, img });
    img.onerror = () => resolve({ width: 0, height: 0, img: null });
    img.src = url;
  });
}

async function maybeDownscale(blob, type, dims) {
  if (type === "image/gif" || type === "image/svg+xml" || !dims.img) return { blob, type, ...dims };
  const tooBig = Math.max(dims.width, dims.height) > MAX_DIMENSION;
  if (!tooBig && blob.size <= RECOMPRESS_BYTES) return { blob, type, ...dims };

  const scale = Math.min(1, MAX_DIMENSION / Math.max(dims.width, dims.height));
  const w = Math.max(1, Math.round(dims.width * scale));
  const h = Math.max(1, Math.round(dims.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(dims.img, 0, 0, w, h);
  // PNG keeps transparency; photos become JPEG.
  const outType = type === "image/png" ? "image/png" : "image/jpeg";
  const out = await new Promise((r) => canvas.toBlob(r, outType, 0.88));
  if (!out || out.size >= blob.size) return { blob, type, ...dims };
  return { blob: out, type: outType, width: w, height: h };
}

/** Register raw bytes under a known path (used when opening a .mdproject). */
export async function putAsset(path, blob, name = "") {
  path = normalizePath(path);
  const old = store.get(path);
  if (old) URL.revokeObjectURL(old.url);
  const url = URL.createObjectURL(blob);
  const dims = await loadImageDims(url);
  store.set(path, { blob, url, width: dims.width, height: dims.height, type: blob.type, name });
  notifyChanged();
  return path;
}

/** Add a user-supplied image file; returns its project path (content-addressed). */
export async function addImageFile(file) {
  if (!isImageFile(file)) throw new Error(`不支援的圖片格式：${file.type || file.name}`);
  const tmpUrl = URL.createObjectURL(file);
  const dims = await loadImageDims(tmpUrl);
  const processed = await maybeDownscale(file, file.type, dims);
  URL.revokeObjectURL(tmpUrl);

  const bytes = await processed.blob.arrayBuffer();
  const hash = (await sha256Hex(bytes)).slice(0, 12);
  const path = `${ASSET_DIR}${hash}.${IMAGE_TYPES[processed.type]}`;
  if (trash.has(path)) {
    store.set(path, trash.get(path));
    trash.delete(path);
  } else if (!store.has(path)) {
    const blob = new Blob([bytes], { type: processed.type });
    store.set(path, {
      blob,
      url: URL.createObjectURL(blob),
      width: processed.width,
      height: processed.height,
      type: processed.type,
      name: file.name || "",
    });
  }
  notifyChanged();
  return path;
}

/** Markdown for an image reference; alt text defaults to the file name without extension. */
export function imageMarkdown(path, fileName = "") {
  const alt = fileName.replace(/\.[^.]+$/, "").replace(/[[\]]/g, "") || "image";
  return `![${alt}](${path})`;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** How many times each asset path is referenced in the Markdown. */
export function assetUsageCounts(md) {
  const counts = new Map();
  const re = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|<img\b[^>]*\bsrc=["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(md))) {
    const p = normalizePath(m[1] || m[2]);
    if (isAssetPath(p)) counts.set(p, (counts.get(p) || 0) + 1);
  }
  return counts;
}

/** Remove every reference to `path` (Markdown images and aligned <p><img></p> blocks). */
export function stripAssetReferences(md, path) {
  const p = escapeRegExp(normalizePath(path));
  return md
    .replace(new RegExp(`<p\\b[^>]*>\\s*<img\\b[^>]*\\bsrc=["'](?:\\./)?${p}["'][^>]*>\\s*</p>[ \\t]*\\n?`, "gi"), "")
    .replace(new RegExp(`<img\\b[^>]*\\bsrc=["'](?:\\./)?${p}["'][^>]*>`, "gi"), "")
    .replace(new RegExp(`!\\[[^\\]]*\\]\\(\\s*<?(?:\\./)?${p}>?(?:\\s+"[^"]*")?\\s*\\)`, "g"), "")
    .replace(/\n{3,}/g, "\n\n");
}

/** Collect every asset path referenced by the Markdown text. */
export function referencedAssetPaths(md) {
  const found = new Set();
  const re = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|<img\b[^>]*\bsrc=["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(md))) {
    const p = normalizePath(m[1] || m[2]);
    if (isAssetPath(p)) found.add(p);
  }
  return found;
}
