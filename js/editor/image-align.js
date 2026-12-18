import { pagesStage } from "../dom.js";
import { state } from "../state.js";
import { emitImageBlock, imageBlockFromElement, normalizeSize, parseImageBlockRaw } from "./image-block.js";
import { blockTrailing, paragraphAlign, serializeAlignedParagraph, serializeInline } from "./serialize.js";
import { commitTokensToMarkdown } from "./sync.js";

export const IMAGE_ALIGNS = [
  { value: "left", label: "⇤ 左", title: "圖片靠左（標準 Markdown 語法）" },
  { value: "center", label: "↔ 中", title: "圖片置中" },
  { value: "right", label: "右 ⇥", title: "圖片靠右" },
];

// Quick size presets: percentages of the page content width; "" = original size.
export const IMAGE_SIZE_PRESETS = [
  { value: "25%", label: "25%" },
  { value: "50%", label: "50%" },
  { value: "75%", label: "75%" },
  { value: "100%", label: "100%", title: "填滿內容寬度" },
  { value: "", label: "原始", title: "原始大小（移除自訂尺寸）" },
];

/** A paragraph block that contains at least one image (alignment applies). */
export function isImageBlock(blockEl) {
  return !!blockEl && blockEl.tagName === "P" && !!blockEl.querySelector("img");
}

/** A paragraph whose only content is images (size controls apply). */
export function isImageOnlyBlock(blockEl) {
  return !!imageBlockFromElement(blockEl);
}

export function currentImageAlign(blockEl) {
  return paragraphAlign(blockEl);
}

/** Current width of the block's images if they all share one, else "". */
export function currentImageWidth(blockEl) {
  const model = imageBlockFromElement(blockEl);
  if (!model) return "";
  const w = model.images[0].width;
  return model.images.every((i) => i.width === w && !i.height) ? w : model.images.some((i) => i.width || i.height) ? "custom" : "";
}

/**
 * The model for block `idx`, read from the Markdown source (the source of truth). The DOM is
 * only consulted when the source is not a plain image block, e.g. a paragraph being edited.
 */
function imageModelFor(idx) {
  const tok = state.tokens[idx];
  if (!tok) return null;
  return parseImageBlockRaw(tok.raw) || imageBlockFromElement(pagesStage.querySelector(`p[data-block-idx="${idx}"]`));
}

function writeBlock(idx, body) {
  const tok = state.tokens[idx];
  tok.raw = `${body}${blockTrailing(idx, body)}`;
  commitTokensToMarkdown(true);
}

/**
 * left   -> ![alt](assets/x.png)                       (plain Markdown, unless sized)
 * center -> <p align="center"><img src="assets/x.png" alt="alt"></p>
 * right  -> <p align="right"><img src="assets/x.png" alt="alt"></p>
 */
export function setImageAlign(blockIdx, align) {
  if (!state.tokens[blockIdx]) return;
  const model = imageModelFor(blockIdx);
  if (model) {
    model.align = align === "center" || align === "right" ? align : "left";
    writeBlock(blockIdx, emitImageBlock(model));
    return;
  }
  // Paragraph mixing text and images: align the whole paragraph.
  const blockEl = pagesStage.querySelector(`p[data-block-idx="${blockIdx}"]`);
  if (!blockEl) return;
  const body =
    align === "center" || align === "right" ? serializeAlignedParagraph(blockEl, align) : serializeInline(blockEl).trim();
  writeBlock(blockIdx, body);
}

/**
 * Set the display size of the block's images (all of them, or only `imageIndex`).
 * width / height: "320" or "320px" (CSS px), "50%" (of the content width), or "" to clear.
 * Leaving height empty keeps the aspect ratio.
 */
export function setImageSize(blockIdx, { width = "", height = "" } = {}, imageIndex = null) {
  const model = imageModelFor(blockIdx);
  if (!model) return;
  const w = normalizeSize(width);
  const h = normalizeSize(height);
  model.images.forEach((img, i) => {
    if (imageIndex === null || i === imageIndex) {
      img.width = w;
      img.height = h;
    }
  });
  writeBlock(blockIdx, emitImageBlock(model));
}
