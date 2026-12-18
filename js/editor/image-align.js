import { pagesStage } from "../dom.js";
import { state } from "../state.js";
import { paragraphAlign, serializeAlignedParagraph, serializeInline } from "./serialize.js";
import { commitTokensToMarkdown } from "./sync.js";

export const IMAGE_ALIGNS = [
  { value: "left", label: "⇤ 左", title: "圖片靠左（標準 Markdown 語法）" },
  { value: "center", label: "↔ 中", title: "圖片置中" },
  { value: "right", label: "右 ⇥", title: "圖片靠右" },
];

/** A paragraph block that contains at least one image. */
export function isImageBlock(blockEl) {
  return !!blockEl && blockEl.tagName === "P" && !!blockEl.querySelector("img");
}

export function currentImageAlign(blockEl) {
  return paragraphAlign(blockEl);
}

/**
 * left   -> ![alt](assets/x.png)                       (plain Markdown)
 * center -> <p align="center"><img src="assets/x.png" alt="alt"></p>
 * right  -> <p align="right"><img src="assets/x.png" alt="alt"></p>
 */
export function setImageAlign(blockIdx, align) {
  const tok = state.tokens[blockIdx];
  const blockEl = pagesStage.querySelector(`p[data-block-idx="${blockIdx}"]`);
  if (!tok || !blockEl) return;
  const trailingNl = tok.raw.match(/\n+$/)?.[0] || "\n";
  const body =
    align === "center" || align === "right"
      ? serializeAlignedParagraph(blockEl, align)
      : serializeInline(blockEl).trim();
  tok.raw = `${body}${trailingNl}`;
  commitTokensToMarkdown(true);
}
