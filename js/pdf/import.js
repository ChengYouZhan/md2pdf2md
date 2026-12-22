// PDF -> Markdown: lossless when the PDF carries our embedded source,
// otherwise best-effort structure recovery from the text layer, plus its images.
import { decodeEmbedded } from "./embed.js";
import { extractPdf } from "./extract.js";
import { pagesToMarkdown, pdfImageRef } from "./heuristics.js";

export { ImportCancelled, loadPdfjs } from "./extract.js";

const PRINTED_AS_IMAGE = /microsoft.{0,4}print to pdf/i;

/**
 * Returns { md, report, settings?, images } where `images` are [{ id, blob, name }]
 * referenced in md as pdf-image:<id> (see pdfImageRef). Nothing is changed in the app here.
 */
export async function importPdf(file, onProgress, signal = {}) {
  const data = new Uint8Array(await file.arrayBuffer());
  let embedded = null;
  const { pages, images, imageStats, producer } = await extractPdf(data, onProgress, signal, async (fullText) => {
    embedded = await decodeEmbedded(fullText);
    return !embedded; // our own PDFs carry the source: no need to rasterize anything
  });

  if (embedded) {
    return {
      md: embedded.md,
      settings: embedded.settings,
      images: [],
      report: { mode: "lossless", pages: pages.length, notes: [] },
    };
  }
  const printedAsImage = PRINTED_AS_IMAGE.test(producer) && pages.every((p) => !p.hasText);
  const { md, report } = pagesToMarkdown(pages, images, { imageStats, printedAsImage });
  // Pictures behind a table are left out of the text: do not import them either.
  const used = images.filter((im) => md.includes(`(${pdfImageRef(im.id)})`) || md.includes(`"${pdfImageRef(im.id)}"`));
  return { md, report, images: used };
}

export function describePdfError(err) {
  const name = err && err.name;
  if (name === "PasswordException") return "這份 PDF 有密碼保護，無法開啟。請先移除密碼再匯入。";
  if (name === "InvalidPDFException") return "檔案不是有效的 PDF，或檔案已損毀。";
  if (err && /Failed to fetch|import/i.test(String(err.message || err))) {
    return "無法載入 PDF 解析元件（pdf.js）。請確認網路連線後再試一次。";
  }
  return `PDF 解析失敗：${(err && err.message) || err}`;
}
