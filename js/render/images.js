import { getAsset, isAssetPath, normalizePath } from "../assets.js";

// Runs on sanitized HTML (DOMPurify would strip blob: URLs, so we swap afterwards).
// Known assets get their intrinsic width/height so pagination can measure the
// final layout height before the image bytes have been decoded.
export function resolveImages(root) {
  const pending = [];
  root.querySelectorAll("img").forEach((img) => {
    const src = img.getAttribute("src") || "";
    if (isAssetPath(src)) {
      const path = normalizePath(src);
      img.dataset.asset = path;
      const asset = getAsset(path);
      if (asset) {
        img.src = asset.url;
        if (asset.width && asset.height) {
          img.setAttribute("width", String(asset.width));
          img.setAttribute("height", String(asset.height));
        }
      } else {
        markMissing(img, path);
      }
    } else if (src && !img.complete) {
      // External / data images: size unknown until loaded.
      pending.push(img);
    }
  });
  return pending;
}

function markMissing(img, path) {
  img.removeAttribute("src");
  img.classList.add("img-missing");
  img.setAttribute("data-missing-label", `找不到圖片：${path}`);
  img.title = `找不到圖片：${path}（請改開 .mdproject 或重新插入）`;
}

let reflowTimer = null;
let lastPendingKey = "";

/**
 * When images of unknown size finish loading the page heights change, so we
 * re-paginate once. A key of the pending URLs prevents endless re-render loops.
 */
export function reflowWhenLoaded(images, rerender) {
  if (images.length === 0) {
    lastPendingKey = "";
    return;
  }
  const key = images.map((i) => i.currentSrc || i.src).join("|");
  if (key === lastPendingKey) return;
  lastPendingKey = key;
  let remaining = images.length;
  const done = () => {
    remaining--;
    if (remaining > 0) return;
    clearTimeout(reflowTimer);
    reflowTimer = setTimeout(rerender, 30);
  };
  images.forEach((img) => {
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", done, { once: true });
  });
}
