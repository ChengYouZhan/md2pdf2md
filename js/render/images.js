import { getAsset, isAssetPath, normalizePath } from "../assets.js";
import { normalizeSize, sizeToCss } from "../editor/image-block.js";

// Runs on sanitized HTML (DOMPurify would strip blob: URLs, so we swap afterwards).
// Known assets get their intrinsic width/height so pagination can measure the
// final layout height before the image bytes have been decoded.
export function resolveImages(root) {
  const pending = [];
  root.querySelectorAll("img").forEach((img) => {
    // Dragging a preview image made the browser drop it back in as a new file
    // (a duplicate asset named after the blob: URL). Images are moved with the block bar.
    img.draggable = false;
    const userW = normalizeSize(img.getAttribute("width"));
    const userH = normalizeSize(img.getAttribute("height"));
    if (userW) img.dataset.userWidth = userW;
    if (userH) img.dataset.userHeight = userH;
    img.removeAttribute("width");
    img.removeAttribute("height");

    const src = img.getAttribute("src") || "";
    let natural = null;
    if (isAssetPath(src)) {
      const path = normalizePath(src);
      img.dataset.asset = path;
      const asset = getAsset(path);
      if (asset) {
        img.src = asset.url;
        if (asset.width && asset.height) natural = { w: asset.width, h: asset.height };
      } else {
        markMissing(img, path);
      }
    } else if (src && !img.complete) {
      // External / data images: size unknown until loaded.
      pending.push(img);
    }
    applyImageSize(img, natural);
  });
  return pending;
}

/**
 * Size an image box. Known natural sizes are set up front so pagination can measure the
 * final height before the bytes are decoded. A user size may enlarge beyond the natural
 * size; .md-body img still caps it at the content width and one page height.
 */
export function applyImageSize(img, natural = null) {
  const userW = img.dataset.userWidth || "";
  const userH = img.dataset.userHeight || "";
  img.style.width = sizeToCss(userW);
  img.style.height = sizeToCss(userH);
  if (natural && !(userW && userH)) {
    img.style.aspectRatio = `${natural.w} / ${natural.h}`;
    if (!userW && !userH) {
      img.setAttribute("width", String(natural.w));
      img.setAttribute("height", String(natural.h));
    }
  }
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
