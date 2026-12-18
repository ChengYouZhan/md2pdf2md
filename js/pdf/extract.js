// PDF text-layer extraction with pdf.js (loaded lazily, only when a PDF is opened).
const PDFJS_VERSION = "6.5.438";
const PDFJS_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build`;

let pdfjsPromise = null;

export function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(`${PDFJS_BASE}/pdf.min.mjs`).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}/pdf.worker.min.mjs`;
      return lib;
    });
    pdfjsPromise.catch(() => {
      pdfjsPromise = null;
    });
  }
  return pdfjsPromise;
}

/**
 * Extract positioned text items from every page.
 * Coordinates are converted to top-left origin (y grows downward), in PDF points.
 */
export async function extractPdf(data, onProgress = () => {}) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data, isEvalSupported: false, fontExtraProperties: true });
  const doc = await task.promise;
  const imageOps = new Set(
    [pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageMaskXObject].filter(
      (v) => v !== undefined
    )
  );

  const pages = [];
  let fullText = "";
  for (let p = 1; p <= doc.numPages; p++) {
    onProgress(p, doc.numPages);
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const ops = await page.getOperatorList(); // also resolves fonts into commonObjs
    const tc = await page.getTextContent();
    const annots = await page.getAnnotations();

    let imageCount = 0;
    for (const fn of ops.fnArray) if (imageOps.has(fn)) imageCount++;

    const items = [];
    for (const it of tc.items) {
      if (typeof it.str !== "string") continue;
      fullText += it.str + (it.hasEOL ? "\n" : "");
      const [a, b, c, d, e, f] = it.transform;
      // Vertical scale is the font size; a horizontal skew (c) means synthetic italic.
      const size = Math.abs(d) || Math.hypot(a, b) || it.height || 0;
      const skewed = Math.abs(b) < 0.01 * size && Math.abs(c) > 0.12 * size;
      const angle = (Math.atan2(b, a) * 180) / Math.PI;
      let fontName = "";
      try {
        fontName = page.commonObjs.get(it.fontName)?.name || "";
      } catch {
        fontName = "";
      }
      const family = tc.styles?.[it.fontName]?.fontFamily || "";
      items.push({
        // Some fonts map CJK glyphs to look-alike Kangxi / radical code points.
        str: it.str.replace(/[\u2e80-\u2fdf]/g, (ch) => ch.normalize("NFKC")),
        x: e,
        baseline: vp.height - f,
        w: it.width,
        size,
        angle,
        bold: /bold|black|heavy|semibold|demibold|W[6-9]\b/i.test(fontName),
        italic: skewed || /italic|oblique/i.test(fontName),
        mono: family === "monospace" || /mono|courier|consol|menlo|source ?code|fira ?code/i.test(fontName),
      });
    }
    fullText += "\n";

    const links = annots
      .filter((an) => an.subtype === "Link" && typeof an.url === "string" && /^(https?:|mailto:)/i.test(an.url))
      .map((an) => {
        const [x1, y1, x2, y2] = an.rect;
        return { url: an.url, x0: Math.min(x1, x2), x1: Math.max(x1, x2), top: vp.height - Math.max(y1, y2), bottom: vp.height - Math.min(y1, y2) };
      });

    pages.push({ width: vp.width, height: vp.height, items, links, imageCount });
    page.cleanup();
  }
  await task.destroy();
  return { pages, fullText };
}
