// PDF -> Markdown: lossless when the PDF carries our embedded source,
// otherwise best-effort structure recovery from the text layer.
import { decodeEmbedded } from "./embed.js";
import { extractPdf } from "./extract.js";
import { pagesToMarkdown } from "./heuristics.js";

export async function importPdf(file, onProgress) {
  const data = new Uint8Array(await file.arrayBuffer());
  const { pages, fullText } = await extractPdf(data, onProgress);

  const embedded = await decodeEmbedded(fullText);
  if (embedded) {
    return {
      md: embedded.md,
      settings: embedded.settings,
      report: { mode: "lossless", pages: pages.length, notes: [] },
    };
  }
  return pagesToMarkdown(pages);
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
