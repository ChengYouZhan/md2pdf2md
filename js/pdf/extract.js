// PDF extraction with pdf.js (loaded lazily, only when a PDF is opened):
// positioned text items, plus the images drawn on each page (cropped from a page render).
import { findRuledTables } from "./tables.js";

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

const CJK_RE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/g;

export class ImportCancelled extends Error {
  constructor() {
    super("已取消匯入");
    this.name = "ImportCancelled";
  }
}

// ===== Image placement from the operator list =====
// Images are drawn into the unit square under the current transform (CTM). Following
// save/restore/transform and form XObjects gives each image's box on the page.

const IDENTITY = [1, 0, 0, 1, 0, 0];
const mul = (m1, m2) => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];
const apply = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

function unitSquareBox(m, vp) {
  const pts = [apply(m, 0, 0), apply(m, 1, 0), apply(m, 0, 1), apply(m, 1, 1)].map(([x, y]) =>
    vp.convertToViewportPoint(x, y)
  );
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), top: Math.min(...ys), x1: Math.max(...xs), bottom: Math.max(...ys) };
}

function imageBoxes(pdfjs, ops, vp) {
  const O = pdfjs.OPS;
  const boxes = [];
  const stack = [];
  let ctm = IDENTITY;
  const add = (m, pxW = 0, pxH = 0) => boxes.push({ ...unitSquareBox(m, vp), pxW, pxH });

  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i] || [];
    switch (fn) {
      case O.save:
        stack.push(ctm);
        break;
      case O.restore:
        ctm = stack.pop() || IDENTITY;
        break;
      case O.transform:
        ctm = mul(ctm, args);
        break;
      case O.paintFormXObjectBegin:
        stack.push(ctm);
        if (Array.isArray(args[0]) && args[0].length === 6) ctm = mul(ctm, args[0]);
        break;
      case O.paintFormXObjectEnd:
        ctm = stack.pop() || IDENTITY;
        break;
      case O.paintImageXObject:
        add(ctm, args[1], args[2]);
        break;
      case O.paintInlineImageXObject:
      case O.paintImageMaskXObject:
        add(ctm, args[0]?.width, args[0]?.height);
        break;
      case O.paintImageXObjectRepeat: {
        const [, sx, sy, positions = []] = args;
        for (let k = 0; k + 1 < positions.length; k += 2) add(mul(ctm, [sx, 0, 0, sy, positions[k], positions[k + 1]]));
        break;
      }
      case O.paintInlineImageXObjectGroup:
      case O.paintImageMaskXObjectGroup:
        for (const e of args[1] || args[0] || []) if (e && e.transform) add(mul(ctm, e.transform));
        break;
      default:
        break;
    }
  }
  return boxes;
}

// ===== Straight lines (table borders) =====
const MIN_LINE_PT = 4;
const MAX_LINE_THICKNESS = 2.5;
const MAX_FILL_EDGES = 400; // more than this is artwork
const isWhite = (color) => /^#f[c-f]f[c-f]f[c-f]$/i.test(color || "");

/** Horizontal and vertical lines drawn on the page: [{ vertical, pos, from, to }]. */
function ruledLines(pdfjs, ops, vp) {
  const O = pdfjs.OPS;
  const strokes = new Set([O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
  const fills = new Set([O.fill, O.eoFill]);
  const out = [];
  const stack = [];
  let st = { ctm: IDENTITY, stroke: "#000000", fill: "#000000" };

  const addLine = (x0, y0, x1, y1) => {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    if (dy <= 0.5 && dx >= MIN_LINE_PT) out.push({ vertical: false, pos: (y0 + y1) / 2, from: Math.min(x0, x1), to: Math.max(x0, x1) });
    else if (dx <= 0.5 && dy >= MIN_LINE_PT) out.push({ vertical: true, pos: (x0 + x1) / 2, from: Math.min(y0, y1), to: Math.max(y0, y1) });
  };
  const addPath = (data, filled) => {
    // Path data: 0 = move, 1 = line, 2 = cubic, 3 = quadratic, 4 = close
    let sub = [];
    let curved = false;
    const edges = []; // straight outline edges of filled shapes
    const finish = (closed) => {
      const line = filled ? (...e) => edges.push(e) : addLine;
      for (let k = 1; k < sub.length; k++) if (!sub[k].jump) line(...sub[k - 1], ...sub[k]);
      // Filling closes a shape by itself.
      if ((closed || filled) && sub.length > 2 && !curved) line(...sub[sub.length - 1], ...sub[0]);
    };
    const point = (x, y) => vp.convertToViewportPoint(...apply(st.ctm, x, y));
    for (let i = 0; i < data.length; ) {
      const op = data[i++];
      if (op === 0) {
        finish(false);
        sub = [point(data[i], data[i + 1])];
        curved = false;
        i += 2;
      } else if (op === 1) {
        sub.push(point(data[i], data[i + 1]));
        i += 2;
      } else if (op === 2 || op === 3) {
        const curve = [sub[sub.length - 1]];
        for (let n = op === 2 ? 3 : 2; n > 0; n--, i += 2) curve.push(point(data[i], data[i + 1]));
        const end = curve[curve.length - 1];
        // Some printer drivers write straight borders as flat curves.
        if (!curve[0] || ![0, 1].some((axis) => curve.every((q) => Math.abs(q[axis] - end[axis]) < 0.02))) {
          end.jump = true;
          curved = true;
        }
        sub.push(end);
      } else if (op === 4) {
        finish(true);
        sub = [sub[0]];
      } else {
        return; // unknown format
      }
    }
    finish(false);
    if (filled) addFilledLines(edges);
  };
  // Borders are often filled shapes (thin bars, frames, open frames): wherever two parallel
  // edges run close together, the ink between them is a line.
  const addFilledLines = (edges) => {
    if (edges.length > MAX_FILL_EDGES) return;
    for (const vertical of [false, true]) {
      const [along, across] = vertical ? [1, 0] : [0, 1];
      const list = edges
        .filter((e) => Math.abs(e[across] - e[across + 2]) < 0.02)
        .map((e) => ({ pos: e[across], from: Math.min(e[along], e[along + 2]), to: Math.max(e[along], e[along + 2]) }));
      for (let i = 0; i < list.length; i++) {
        for (let k = i + 1; k < list.length; k++) {
          const gap = Math.abs(list[i].pos - list[k].pos);
          if (gap < 0.02 || gap > MAX_LINE_THICKNESS) continue;
          const from = Math.max(list[i].from, list[k].from);
          const to = Math.min(list[i].to, list[k].to);
          if (to - from >= MIN_LINE_PT) out.push({ vertical, pos: (list[i].pos + list[k].pos) / 2, from, to });
        }
      }
    }
  };

  for (let i = 0; i < ops.fnArray.length; i++) {
    const args = ops.argsArray[i] || [];
    switch (ops.fnArray[i]) {
      case O.save:
        stack.push({ ...st });
        break;
      case O.restore:
      case O.paintFormXObjectEnd:
        st = stack.pop() || st;
        break;
      case O.transform:
        st.ctm = mul(st.ctm, args);
        break;
      case O.paintFormXObjectBegin:
        stack.push({ ...st });
        if (args[0] && args[0].length === 6) st.ctm = mul(st.ctm, args[0]);
        break;
      case O.setStrokeRGBColor:
        st.stroke = args[0];
        break;
      case O.setFillRGBColor:
        st.fill = args[0];
        break;
      case O.constructPath: {
        const [paint, [data] = []] = args;
        if (!data || typeof data.length !== "number") break;
        if (strokes.has(paint) && !isWhite(st.stroke)) addPath(data, false);
        else if (fills.has(paint) && !isWhite(st.fill)) addPath(data, true);
        break;
      }
      default:
        break;
    }
  }
  return out;
}

const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.bottom - b.top);
const near = (a, b, pad) =>
  a.x0 <= b.x1 + pad && b.x0 <= a.x1 + pad && a.top <= b.bottom + pad && b.top <= a.bottom + pad;

/** Union boxes that overlap or touch (e.g. an image split into strips). */
function mergeBoxes(boxes, pageWidth, pad = 3) {
  // Scans are sometimes cut into full-width strips; anything else that overlaps is a collage.
  const isStrip = (b) => b.strips ?? b.x1 - b.x0 > pageWidth * 0.9;
  const out = boxes.map((b) => ({ ...b }));
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (near(out[i], out[j], pad)) {
          const a = out[i];
          const b = out[j];
          out[i] = {
            x0: Math.min(a.x0, b.x0),
            top: Math.min(a.top, b.top),
            x1: Math.max(a.x1, b.x1),
            bottom: Math.max(a.bottom, b.bottom),
            pxW: Math.max(a.pxW || 0, b.pxW || 0),
            pxH: (a.pxH || 0) + (b.pxH || 0),
            strips: isStrip(a) && isStrip(b),
          };
          out.splice(j, 1);
          merged = true;
          break;
        }
      }
    }
  }
  return out;
}

const MIN_IMAGE_PT = 24; // smaller: icons, bullets, decorations
const BACKGROUND_FRACTION = 0.8;
const COVER_MAX_CHARS = 80;

const isBackground = (b, width, height) => area(b) > width * height * BACKGROUND_FRACTION;
const backgroundKey = (b) => `${b.pxW}x${b.pxH}`;

/**
 * Decide which image regions to keep. Pages without a text layer become one page image.
 * Repeated regions in the top/bottom band of several pages are logos in headers/footers.
 */
function selectRegions(pages, stats) {
  const keyOf = (p, b) => [Math.round(b.x0 / 6), Math.round(b.top / 6), Math.round((b.x1 - b.x0) / 6), Math.round((b.bottom - b.top) / 6)].join(":");
  const bandCounts = new Map();
  for (const p of pages) {
    const seen = new Set();
    for (const b of p.boxes) {
      const inBand = b.bottom < p.height * 0.12 || b.top > p.height * 0.88;
      const k = keyOf(p, b);
      if (inBand && !seen.has(k)) {
        seen.add(k);
        bandCounts.set(k, (bandCounts.get(k) || 0) + 1);
      }
    }
  }
  const repeatMin = Math.max(2, Math.ceil(pages.length * 0.5));

  // The same background behind several text pages is a slide template.
  const backgroundUse = new Map();
  for (const p of pages) {
    if (!p.hasText) continue;
    for (const k of new Set(p.backgrounds.map(backgroundKey))) backgroundUse.set(k, (backgroundUse.get(k) || 0) + 1);
  }

  for (const p of pages) {
    p.regions = [];
    p.pageImage = !p.hasText && (p.rawImageCount > 0 || p.hasDrawing);
    if (p.pageImage) continue;
    for (const b of p.boxes) {
      const w = b.x1 - b.x0;
      const h = b.bottom - b.top;
      if (w < MIN_IMAGE_PT || h < MIN_IMAGE_PT) {
        stats.tiny++;
        continue;
      }
      if (b.strips && isBackground(b, p.width, p.height)) {
        p.backgrounds.push(b);
        continue;
      }
      if (pages.length > 1 && (bandCounts.get(keyOf(p, b)) || 0) >= repeatMin) {
        stats.repeated++;
        continue;
      }
      p.regions.push(b);
    }
    // A few words over a picture used only here (a cover): the picture is the content, so keep the page.
    const own = p.backgrounds.find((b) => (backgroundUse.get(backgroundKey(b)) || 0) <= 1);
    if (own && !p.regions.length && p.textChars <= COVER_MAX_CHARS) {
      p.regions.push({ x0: 0, top: 0, x1: p.width, bottom: p.height, pxW: own.pxW, pxH: own.pxH });
    } else {
      stats.background += p.backgrounds.length;
    }
    p.regions.sort((a, b) => a.top - b.top || a.x0 - b.x0);
  }
}

async function canvasToBlob(canvas) {
  const png = await new Promise((res) => canvas.toBlob(res, "image/png"));
  // Photos compress far better as JPEG; keep PNG for flat graphics and screenshots.
  if (png && png.size > 600 * 1024) {
    const jpg = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.88));
    if (jpg && jpg.size < png.size * 0.7) return jpg;
  }
  return png;
}

const PAGE_IMAGE_SCALE = 150 / 72; // 150 dpi
const MAX_REGION_SCALE = 3;
const MAX_CANVAS_PIXELS = 24e6;

/** Horizontal stretches of text on a page, as boxes. */
function textRuns(items) {
  const runs = [];
  const visible = items.filter((it) => it.str.trim() && it.size >= 2 && Math.abs(it.angle) < 3);
  for (const it of visible.sort((a, b) => a.baseline - b.baseline || a.x - b.x)) {
    const run = runs.find((r) => Math.abs(r.bottom - it.baseline) < it.size * 0.3 && it.x < r.x1 + it.size * 1.5 && it.x + it.w > r.x0 - it.size * 1.5);
    if (run) {
      run.x0 = Math.min(run.x0, it.x);
      run.x1 = Math.max(run.x1, it.x + it.w);
    } else {
      runs.push({ x0: it.x, x1: it.x + it.w, top: it.baseline - it.size, bottom: it.baseline });
    }
  }
  return runs;
}

/** Whether cropping the region would cut through a line of text. */
function cutsText(region, runs) {
  return runs.some((t) => {
    const size = t.bottom - t.top;
    const w = Math.min(region.x1, t.x1) - Math.max(region.x0, t.x0);
    const h = Math.min(region.bottom, t.bottom) - Math.max(region.top, t.top);
    if (w < size * 0.3 || h < size * 0.15) return false;
    return t.x1 - t.x0 - w > size * 0.5 || h < size * 0.7;
  });
}

/** Render a page once and crop its kept regions (or the whole page). */
async function renderPageImages(pdfjs, page, p, pageNo) {
  const out = [];
  let scale = PAGE_IMAGE_SCALE;
  if (!p.pageImage) {
    // Keep the source resolution of the sharpest image (no upscaling), within limits;
    // vector drawings without a pixel size get 150 dpi.
    const native = Math.max(0, ...p.regions.map((r) => (r.pxW || 0) / Math.max(1, r.x1 - r.x0)));
    scale = native > 0 ? Math.min(MAX_REGION_SCALE, Math.max(1, native)) : PAGE_IMAGE_SCALE;
  }
  const maxScale = Math.sqrt(MAX_CANVAS_PIXELS / (p.width * p.height));
  scale = Math.min(scale, maxScale);

  const vp = page.getViewport({ scale });
  const O = pdfjs.OPS;
  const textOps = new Set([O.showText, O.showSpacedText, O.nextLineShowText, O.nextLineSetSpacingShowText].filter((v) => v !== undefined));
  const draw = async (withText) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({
      canvasContext: ctx,
      canvas,
      viewport: vp,
      intent: "print", // "display" waits for animation frames, which stop in a background tab
      annotationMode: pdfjs.AnnotationMode ? pdfjs.AnnotationMode.DISABLE : 0,
      operationsFilter: withText ? null : (i, list) => !textOps.has(list.fnArray[i]),
    }).promise;
    return canvas;
  };

  if (p.pageImage) {
    const canvas = await draw(true);
    out.push({ blob: await canvasToBlob(canvas), name: `pdf-page-${pageNo}`, page: pageNo - 1, whole: true, top: 0, x0: 0 });
    canvas.width = canvas.height = 0; // release memory early
  } else {
    // Text on a picture belongs to it, unless the line runs past its edge: then only half would show.
    const runs = textRuns(p.items);
    const groups = [
      { withText: true, regions: p.regions.filter((r) => !cutsText(r, runs)) },
      { withText: false, regions: p.regions.filter((r) => cutsText(r, runs)) },
    ];
    for (const { withText, regions } of groups) {
      if (!regions.length) continue;
      const canvas = await draw(withText);
      for (const r of regions) {
        const sx = Math.max(0, Math.floor(r.x0 * scale));
        const sy = Math.max(0, Math.floor(r.top * scale));
        const sw = Math.min(canvas.width - sx, Math.ceil((r.x1 - r.x0) * scale));
        const sh = Math.min(canvas.height - sy, Math.ceil((r.bottom - r.top) * scale));
        if (sw < 4 || sh < 4) continue;
        const crop = document.createElement("canvas");
        crop.width = sw;
        crop.height = sh;
        crop.getContext("2d").drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        out.push({ blob: await canvasToBlob(crop), name: `pdf-p${pageNo}-${p.regions.indexOf(r) + 1}`, page: pageNo - 1, top: r.top, bottom: r.bottom, x0: r.x0, x1: r.x1 });
      }
      canvas.width = canvas.height = 0; // release memory early
    }
  }
  return out;
}

/**
 * Extract positioned text items and images from every page.
 * Text coordinates use a top-left origin (y grows downward), in PDF points.
 * onProgress({ phase: "text" | "images", page, total }); `signal.cancelled` aborts.
 * decideImages(fullText) can return false to skip the (slower) image phase.
 */
export async function extractPdf(data, onProgress = () => {}, signal = {}, decideImages = async () => true) {
  const check = () => {
    if (signal.cancelled) throw new ImportCancelled();
  };
  const pdfjs = await loadPdfjs();
  check();
  // pdf.js may transfer (detach) the buffer it is given; keep `data` for the extra workers.
  const task = pdfjs.getDocument({ data: data.slice(), isEvalSupported: false, fontExtraProperties: true });
  try {
    const doc = await task.promise;
    let producer = "";
    try {
      const meta = await doc.getMetadata();
      producer = String(meta?.info?.Producer || meta?.info?.Creator || "");
    } catch {
      producer = "";
    }
    const O = pdfjs.OPS;
    const imageOps = new Set(
      [O.paintImageXObject, O.paintInlineImageXObject, O.paintImageMaskXObject, O.paintImageXObjectRepeat, O.paintInlineImageXObjectGroup, O.paintImageMaskXObjectGroup].filter((v) => v !== undefined)
    );
    const drawOps = new Set([O.constructPath, O.fill, O.eoFill, O.stroke, O.shadingFill].filter((v) => v !== undefined));

    const pages = [];
    let fullText = "";
    for (let p = 1; p <= doc.numPages; p++) {
      check();
      onProgress({ phase: "text", page: p, total: doc.numPages });
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const ops = await page.getOperatorList(); // also resolves fonts into commonObjs
      const tc = await page.getTextContent();
      const annots = await page.getAnnotations();

      let rawImageCount = 0;
      let hasDrawing = false;
      for (const fn of ops.fnArray) {
        if (imageOps.has(fn)) rawImageCount++;
        else if (drawOps.has(fn)) hasDrawing = true;
      }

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
        // CJK fonts are full-width, so pdf.js reports them as "monospace": only trust that flag for non-CJK text.
        const cjkChars = (it.str.match(CJK_RE) || []).length;
        const mostlyCjk = cjkChars > 0 && cjkChars * 2 >= it.str.replace(/\s/g, "").length;
        items.push({
          // Some fonts map CJK glyphs to look-alike Kangxi / radical code points.
          str: it.str.replace(/[\u2e80-\u2fdf]/g, (ch) => ch.normalize("NFKC")).replace(/\u31d0/g, "一"),
          x: e,
          baseline: vp.height - f,
          w: it.width,
          size,
          angle,
          bold: /bold|black|heavy|semibold|demibold|W[6-9]\b/i.test(fontName),
          italic: skewed || /italic|oblique/i.test(fontName),
          mono: (family === "monospace" && !mostlyCjk) || /mono|courier|consol|menlo|source ?code|fira ?code/i.test(fontName),
        });
      }
      fullText += "\n";

      // Straight, visible text means the page has a text layer (rotated text is watermarks).
      const hasText = items.some((it) => it.str.trim() && it.size >= 2 && Math.abs(it.angle) < 3);

      const links = annots
        .filter((an) => an.subtype === "Link" && typeof an.url === "string" && /^(https?:|mailto:)/i.test(an.url))
        .map((an) => {
          const [x1, y1, x2, y2] = an.rect;
          return { url: an.url, x0: Math.min(x1, x2), x1: Math.max(x1, x2), top: vp.height - Math.max(y1, y2), bottom: vp.height - Math.min(y1, y2) };
        });

      const pageRect = { x0: 0, top: 0, x1: vp.width, bottom: vp.height };
      const placed = imageBoxes(pdfjs, ops, vp)
        .map((b) => ({ ...b, x0: Math.max(0, b.x0), top: Math.max(0, b.top), x1: Math.min(vp.width, b.x1), bottom: Math.min(vp.height, b.bottom) }))
        .filter((b) => near(b, pageRect, 0) && area(b) > 0);
      // Set backgrounds aside first: they touch every other image and would swallow them all.
      const backgrounds = placed.filter((b) => isBackground(b, vp.width, vp.height));
      const boxes = mergeBoxes(placed.filter((b) => !backgrounds.includes(b)), vp.width);
      const textChars = items.reduce((n, it) => n + it.str.replace(/\s/g, "").length, 0);

      pages.push({ width: vp.width, height: vp.height, items, links, rawImageCount, imageCount: rawImageCount, hasDrawing, hasText, textChars, tables: findRuledTables(ruledLines(pdfjs, ops, vp), items), backgrounds, boxes });
      page.cleanup();
    }

    // Pick the regions worth importing, then render only the pages that have some.
    const imageStats = { tiny: 0, background: 0, repeated: 0 };
    const images = [];
    if (!(await decideImages(fullText))) return { pages, fullText, images, imageStats, producer };
    check();
    selectRegions(pages, imageStats);
    const todo = pages.map((p, i) => i).filter((i) => pages[i].pageImage || pages[i].regions.length);
    // Decoding large images is the slow part and pdf.js decodes in one worker per document,
    // so several pages are rendered at once from extra copies of the document in extra workers.
    const extra = Math.min(todo.length - 1, Math.max(0, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)));
    const docs = [doc];
    const extraTasks = [];
    const extraWorkers = [];
    for (let w = 0; w < extra; w++) {
      const worker = new pdfjs.PDFWorker();
      extraWorkers.push(worker);
      const t = pdfjs.getDocument({ data: data.slice(), isEvalSupported: false, worker });
      extraTasks.push(t);
      docs.push(t.promise);
    }
    const perPage = new Map();
    let next = 0;
    let done = 0;
    try {
      await Promise.all(
        docs.map(async (d) => {
          d = await d;
          while (next < todo.length) {
            check();
            const i = todo[next++];
            const page = await d.getPage(i + 1);
            perPage.set(i, await renderPageImages(pdfjs, page, pages[i], i + 1));
            page.cleanup();
            done++;
            onProgress({ phase: "images", page: i + 1, total: doc.numPages, step: done, steps: todo.length });
          }
        })
      );
    } finally {
      await Promise.all(extraTasks.map((t) => t.destroy().catch(() => {})));
      extraWorkers.forEach((w) => w.destroy()); // a worker passed in is not destroyed with its document
    }
    for (const i of todo) images.push(...perPage.get(i));
    images.forEach((img, i) => (img.id = i));
    return { pages, fullText, images, imageStats, producer };
  } finally {
    await task.destroy();
  }
}
