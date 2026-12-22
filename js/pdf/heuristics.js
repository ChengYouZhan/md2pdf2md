// Best-effort structure recovery: positioned PDF text items -> Markdown.
// Pure functions (no DOM), so they can be unit-tested with synthetic pages.
//
// Markdown cannot express most PDF layout (exact positions, colors, fonts,
// multi-column flow), so the strategy is: keep the text, infer the structure
// Markdown *can* express (headings, paragraphs, lists, code, simple tables,
// bold/italic/code spans, links), drop page furniture (headers, footers, page
// numbers, watermarks) and report everything that was dropped or uncertain.

import { escapeXml } from "../utils.js";
import { cellOfItem, splitAtCells } from "./tables.js";

const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/;
const BULLET_RE = /^\s*([•●○◦▪▫■□‣⁃∙·\-–—*+])\s+/;
const ORDERED_RE = /^\s*(\d{1,3})(?:[.)]\s+|、\s*)/;
// Same markers on raw item text, where the marker may be a separate item with no space.
const MARKER_STRIP_RE = /^\s*(?:[•●○◦▪▫■□‣⁃∙·\-–—*+]|\d{1,3}[.)、])\s*/;
const SENTENCE_END = /[。．.!?！？:：;；」』”"）)]$/;

const PAGE_BREAK = "<!-- pagebreak -->";

const round = (v, step = 0.5) => Math.round(v / step) * step;
const median = (arr) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

// ---------- text helpers ----------

function joinFragments(a, b) {
  if (!a) return b;
  if (!b) return a;
  const last = a[a.length - 1];
  const first = b[0];
  if (/\s/.test(last) || /\s/.test(first)) return a + b;
  if (CJK.test(last) && CJK.test(first)) return a + b;
  return `${a} ${b}`;
}

function joinParagraphLines(a, b) {
  if (!a) return b;
  // Rejoin words hyphenated across lines ("infor-" + "mation").
  if (/[a-z]-$/.test(a) && /^[a-z]/.test(b)) return a.slice(0, -1) + b;
  return joinFragments(a, b);
}

function escapeInline(text) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/([*`[\]<])/g, "\\$1")
    .replace(/(^|[^\w])_|_(?=[^\w]|$)/g, (m) => m.replace("_", "\\_"));
}

function escapeLineStart(text) {
  return text
    .replace(/^(#{1,6}\s)/, "\\$1")
    .replace(/^>/, "\\>")
    .replace(/^([-+]\s)/, "\\$1")
    .replace(/^(\d+)([.)]\s)/, "$1\\$2");
}

// ---------- step 1: items -> lines ----------

function buildLines(page, pageIndex, stats) {
  const items = [];
  for (const it of page.items) {
    if (!it.str || !it.str.trim()) continue;
    const a = ((it.angle % 360) + 360) % 360;
    if (a > 3 && a < 357) {
      stats.watermarkItems++;
      continue;
    }
    if (it.size < 2) {
      stats.tinyItems++;
      continue;
    }
    items.push(it);
  }
  items.sort((p, q) => p.baseline - q.baseline || p.x - q.x);

  const lines = [];
  for (const it of items) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(it.baseline - line.baseline) <= Math.max(line.size, it.size) * 0.45) {
      line.items.push(it);
      line.size = Math.max(line.size, it.size);
    } else {
      lines.push({ page: pageIndex, baseline: it.baseline, size: it.size, items: [it] });
    }
  }

  for (const line of lines) {
    line.items.sort((p, q) => p.x - q.x);
    // A lone dash or bracket set in a fixed-pitch font inside normal text is not code.
    if (line.items.some((i) => !i.mono)) {
      for (const it of line.items) if (it.mono && !/[\p{L}\p{N}]/u.test(it.str)) it.mono = false;
    }
    // Split into segments on wide gaps (table columns), and attach links.
    const segs = [];
    let cur = null;
    for (const it of line.items) {
      it.link = findLink(page.links, it);
      const gap = cur ? it.x - cur.x1 : 0;
      if (!cur || gap > Math.max(it.size, 6) * 1.5) {
        cur = { x0: it.x, x1: it.x + it.w, items: [it] };
        segs.push(cur);
      } else {
        cur.items.push(it);
        cur.x1 = Math.max(cur.x1, it.x + it.w);
      }
    }
    line.segments = segs;
    line.x0 = line.items[0].x;
    line.x1 = Math.max(...line.items.map((i) => i.x + i.w));
    line.top = line.baseline - line.size;
    line.text = segs.map((s) => plainText(s.items)).join(" ");
    line.mono = line.items.every((i) => i.mono);
    line.bold = line.items.every((i) => i.bold);
    line.chars = line.text.replace(/\s/g, "").length;
    line.maxSize = line.size;
    line.size = dominantSize(line.items) || line.size;
  }
  return lines;
}

function dominantSize(items) {
  const w = new Map();
  for (const it of items) {
    const k = round(it.size, 0.25);
    w.set(k, (w.get(k) || 0) + it.str.replace(/\s/g, "").length);
  }
  let best = 0;
  let bestW = 0;
  for (const [k, v] of w) if (v > bestW) [best, bestW] = [k, v];
  return best;
}

function findLink(links, it) {
  if (!links || !links.length) return null;
  const cx = it.x + it.w / 2;
  const cy = it.baseline - it.size / 3;
  const hit = links.find((l) => cx >= l.x0 - 1 && cx <= l.x1 + 1 && cy >= l.top - 1 && cy <= l.bottom + 1);
  return hit ? hit.url : null;
}

function plainText(items) {
  let out = "";
  let prev = null;
  for (const it of items) {
    const gap = prev ? it.x - (prev.x + prev.w) : 0;
    if (prev && gap > it.size * 0.2) out = joinFragments(out, it.str);
    else out += it.str;
    prev = it;
  }
  return out;
}

// Inline Markdown (or HTML) for a run of items: **bold**, *italic*, `code`, [text](url).
function inlineMarkdown(items, { skipMono = false, html = false } = {}) {
  const runs = [];
  let prev = null;
  for (const it of items) {
    const key = `${it.bold ? 1 : 0}${it.italic ? 1 : 0}${!skipMono && it.mono ? 1 : 0}|${it.link || ""}`;
    const spaced = prev && it.x - (prev.x + prev.w) > it.size * 0.2;
    const last = runs[runs.length - 1];
    if (last && last.key === key) {
      last.text = spaced ? joinFragments(last.text, it.str) : last.text + it.str;
    } else {
      runs.push({ key, it, text: it.str, spaceBefore: !!spaced });
    }
    prev = it;
  }

  let out = "";
  for (const r of runs) {
    const raw = r.text;
    const lead = raw.match(/^\s*/)[0];
    const trail = raw.match(/\s*$/)[0];
    const core = raw.trim();
    if (!core) {
      out += raw;
      continue;
    }
    if (html) {
      let h = escapeXml(core);
      if (r.it.mono && !skipMono) h = `<code>${h}</code>`;
      if (r.it.italic) h = `<em>${h}</em>`;
      if (r.it.bold) h = `<strong>${h}</strong>`;
      if (r.it.link) h = `<a href="${escapeXml(r.it.link)}">${h}</a>`;
      out = r.spaceBefore ? joinFragments(out, lead + h + trail) : out + lead + h + trail;
      continue;
    }
    let s = r.it.mono && !skipMono ? `\`${core.replace(/`/g, "")}\`` : escapeInline(core);
    if (r.it.italic) s = `*${s}*`;
    if (r.it.bold) s = `**${s}**`;
    if (r.it.link) s = `[${s}](${r.it.link.replace(/[()\s]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"))})`;
    const piece = lead + s + trail;
    out = r.spaceBefore ? joinFragments(out, piece) : out + piece;
  }
  return out.trim();
}

// ---------- step 2: page furniture ----------

function removeHeadersFooters(pagesLines, pages, stats) {
  const zoneKey = (l) => l.text.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();
  const inZone = (l, page) => l.top < page.height * 0.09 || l.baseline > page.height * 0.91;
  const pageNumber = /^(page\s*)?#(\s*(\/|of|／)\s*#)?$|^第\s*#\s*頁(\s*[,，／/]?\s*共\s*#\s*頁)?$|^-\s*#\s*-$/i;

  const counts = new Map();
  pagesLines.forEach((lines, i) => {
    const seen = new Set();
    for (const l of lines) {
      if (!inZone(l, pages[i])) continue;
      const k = zoneKey(l);
      if (!seen.has(k)) {
        seen.add(k);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
  });
  const minRepeat = Math.max(2, Math.ceil(pagesLines.length * 0.5));

  return pagesLines.map((lines, i) =>
    lines.filter((l) => {
      if (!inZone(l, pages[i])) return true;
      const k = zoneKey(l);
      const repeated = pagesLines.length >= 2 && (counts.get(k) || 0) >= minRepeat;
      if (repeated || pageNumber.test(k)) {
        stats.headerFooterLines++;
        return false;
      }
      return true;
    })
  );
}

// ---------- step 3: classify & assemble blocks ----------

function detectBodySize(lines) {
  const weight = new Map();
  for (const l of lines) {
    if (l.mono) continue;
    const k = round(l.size);
    weight.set(k, (weight.get(k) || 0) + l.chars);
  }
  let best = 0;
  let bestW = -1;
  for (const [k, w] of weight) {
    if (w > bestW) {
      best = k;
      bestW = w;
    }
  }
  return best || 10;
}

// The text column's left edge: the leftmost x shared by a meaningful share of body lines
// (a plain median is pulled right by indented quotes and lists).
function detectLeftEdge(bodyLines, body) {
  if (!bodyLines.length) return 0;
  const clusters = [];
  for (const l of bodyLines) {
    const c = clusters.find((k) => Math.abs(k.x - l.x0) < body * 0.4);
    if (c) c.n++;
    else clusters.push({ x: l.x0, n: 1 });
  }
  clusters.sort((a, b) => a.x - b.x);
  const need = Math.max(2, Math.ceil(bodyLines.length * 0.15));
  return (clusters.find((c) => c.n >= need) || clusters[0]).x;
}

function headingLevels(lines, body) {
  const sizes = new Set();
  for (const l of lines) {
    if (l.chars > 120 || l.mono) continue;
    if (l.size >= body * 1.18 || (l.bold && l.size >= body * 1.06)) sizes.add(round(l.size));
  }
  const sorted = [...sizes].sort((a, b) => b - a);
  const map = new Map();
  sorted.forEach((s, i) => map.set(s, Math.min(i + 1, 4)));
  return map;
}

function tryTable(lines, start, body) {
  // A table: >= 2 consecutive lines with >= 2 segments whose x-starts share columns.
  const rows = [];
  for (let i = start; i < lines.length; i++) {
    const l = lines[i];
    if (l.segments.length < 2 || l.mono) break;
    if (rows.length && (l.page !== rows[rows.length - 1].page || l.baseline - rows[rows.length - 1].baseline > body * 4)) break;
    rows.push(l);
  }
  if (rows.length < 2) return null;

  const tol = body * 0.9;
  const cols = [];
  for (const r of rows) {
    for (const s of r.segments) {
      const c = cols.find((x) => Math.abs(x - s.x0) <= tol);
      if (c === undefined) cols.push(s.x0);
    }
  }
  cols.sort((a, b) => a - b);
  if (cols.length < 2 || cols.length > 12) return null;

  // Every row must place its segments on known columns; require decent fill.
  let filled = 0;
  const grid = rows.map((r) => {
    const cells = Array(cols.length).fill("");
    for (const s of r.segments) {
      let ci = 0;
      let bestD = Infinity;
      cols.forEach((x, j) => {
        const d = Math.abs(x - s.x0);
        if (d < bestD) {
          bestD = d;
          ci = j;
        }
      });
      cells[ci] = joinFragments(cells[ci], inlineMarkdown(s.items).replace(/\|/g, "\\|"));
      filled++;
    }
    return cells;
  });
  if (filled < rows.length * cols.length * 0.6) return null;
  return { rows: grid, consumed: rows.length };
}

function tableMarkdown(grid) {
  const fmt = (cells) => `| ${cells.map((c) => c || " ").join(" | ")} |`;
  const [rawHead, ...body] = grid;
  const head = rawHead.map((c) => c.replace(/^\*\*(.*)\*\*$/, "$1"));
  return [fmt(head), fmt(head.map(() => "---")), ...body.map(fmt)].join("\n");
}

function listMarker(text) {
  const b = text.match(BULLET_RE);
  if (b) return { ordered: false, strip: b[0].length };
  const o = text.match(ORDERED_RE);
  if (o && text.length > o[0].length) return { ordered: true, strip: o[0].length, num: Number(o[1]) };
  return null;
}

function stripItemsPrefix(items) {
  // Remove the leading list marker from an item run.
  const out = items.map((i) => ({ ...i }));
  const m = out.map((i) => i.str).join("").match(MARKER_STRIP_RE);
  let left = m ? m[0].length : 0;
  while (left > 0 && out.length) {
    const it = out[0];
    if (it.str.length <= left) {
      left -= it.str.length;
      out.shift();
    } else {
      it.str = it.str.slice(left).replace(/^\s+/, "");
      left = 0;
    }
  }
  if (out.length && !out[0].str.trim()) out.shift();
  return out;
}

/** Group images that stand side by side (sorted by page and top) into rows, left to right. */
function imageRows(images) {
  const beside = (a, b) =>
    !a.whole && !b.whole && !a.table && !b.table && a.page === b.page &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 * Math.min(a.bottom - a.top, b.bottom - b.top);
  const rows = [];
  for (const im of images) {
    const row = rows[rows.length - 1];
    if (row && beside(row[0], im)) row.push(im);
    else rows.push([im]);
  }
  for (const row of rows) row.sort((a, b) => a.x0 - b.x0);
  return rows;
}

/** Slides: every page is wider than tall. */
const isSlideDeck = (pages) => pages.length > 1 && pages.every((p) => p.width > p.height * 1.2);

// ---------- ruled tables ----------

/** Whether a line was wrapped at the cell edge: the next word would not have fit. */
function wrapsInCell(line, next, cell) {
  const word = next.text.trim().match(/^[^\s\u2e80-\u9fff\uff00-\uffef]+|^./u)?.[0] || "";
  const width = CJK.test(word) ? line.size : word.length * line.size * 0.5;
  return line.x1 + width > cell.x1 - line.size * 0.3;
}

/** Text and images of one cell, on one source line. */
function cellContent(cell, html) {
  const opts = { html };
  const parts = [
    ...cell.lines.map((line) => ({ top: line.top, line })),
    ...cell.images.map((im) => ({ top: im.top, im })),
  ].sort((a, b) => a.top - b.top);
  let out = "";
  let prev = null;
  for (const p of parts) {
    let s;
    if (p.im) {
      const share = Math.min(100, Math.max(5, Math.round(((p.im.x1 - p.im.x0) / (cell.x1 - cell.x0)) * 100)));
      s = `<img src="${pdfImageRef(p.im.id)}" alt="${p.im.name}" width="${share}%">`;
    } else {
      s = inlineMarkdown(p.line.items, opts);
      if (!html) s = s.replace(/\|/g, "\\|");
    }
    if (!out) out = s;
    else if (p.line && prev && prev.line && wrapsInCell(prev.line, p.line, cell)) out = joinParagraphLines(out, s);
    else out += `<br>${s}`;
    prev = p;
  }
  // Bold text over several lines is one bold run.
  return html ? out.replace(/<\/strong>( ?|<br>)<strong>/g, "$1") : out.replace(/\*\*( ?|<br>)\*\*/g, "$1");
}

function ruledTableGrid(table) {
  const grid = Array.from({ length: table.rows }, () => Array(table.cols).fill(""));
  for (const c of table.cells) grid[c.row][c.col] = cellContent(c, false);
  return grid;
}

/** Markdown has no merged cells, so these tables are written as HTML (no blank lines inside). */
function ruledTableHtml(table) {
  const total = table.colWidths.reduce((a, b) => a + b, 0);
  const cols = table.colWidths.map((w) => `<col width="${Math.max(1, Math.round((w / total) * 100))}%">`).join("");
  const rows = Array.from({ length: table.rows }, () => []);
  for (const c of table.cells) {
    const span = (c.colspan > 1 ? ` colspan="${c.colspan}"` : "") + (c.rowspan > 1 ? ` rowspan="${c.rowspan}"` : "");
    rows[c.row].push(`<td${span}>${cellContent(c, true)}</td>`);
  }
  return `<table>\n<colgroup>${cols}</colgroup>\n${rows.map((r) => `<tr>${r.join("")}</tr>`).join("\n")}\n</table>`;
}

/** Move text and images that lie in a ruled table from the page into its cells. */
function fillTables(pages, images, stats) {
  const tables = [];
  const free = new Set(images);
  const restPages = pages.map((page, i) => {
    if (!page.tables || !page.tables.length) return page;
    const own = page.tables.map((t) => ({ ...t, page: i, cells: t.cells.map((c) => ({ ...c, items: [], images: [] })) }));
    const items = page.items.filter((it) => {
      for (const t of own) {
        if (!cellOfItem(t, it)) continue;
        for (const part of splitAtCells(t, it)) cellOfItem(t, part)?.items.push(part);
        return false;
      }
      return true;
    });
    for (const im of images) {
      if (im.page !== i || im.whole) continue;
      const size = (im.x1 - im.x0) * (im.bottom - im.top);
      const shared = (b) =>
        Math.max(0, Math.min(im.x1, b.x1) - Math.max(im.x0, b.x0)) * Math.max(0, Math.min(im.bottom, b.bottom) - Math.max(im.top, b.top));
      const t = own.find((o) => shared(o) > size * 0.7);
      if (!t) continue;
      free.delete(im);
      const cell = t.cells.find((c) => shared(c) > size * 0.7);
      if (cell) cell.images.push(im);
      else stats.behindTables++; // spans several cells: a picture behind the table
    }
    for (const t of own) {
      for (const c of t.cells) c.lines = buildLines({ items: c.items, links: page.links }, i, stats);
      tables.push(t);
    }
    return { ...page, items };
  });
  return { pages: restPages, tables, images: images.filter((im) => free.has(im)) };
}

/** Placeholder target for an extracted image; the importer swaps in the asset path. */
export const pdfImageRef = (id) => `pdf-image:${id}`;

/**
 * @param pages   from extractPdf
 * @param images  extracted images [{ id, page, top, whole, name }], placed by position
 */
export function pagesToMarkdown(pages, images = [], extra = {}) {
  const stats = { watermarkItems: 0, tinyItems: 0, headerFooterLines: 0, behindTables: 0 };
  const report = {
    mode: "heuristic",
    pages: pages.length,
    slides: isSlideDeck(pages),
    counts: { headings: 0, paragraphs: 0, listItems: 0, tables: 0, codeBlocks: 0, links: 0 },
    dropped: stats,
    images: 0,
    importedImages: 0,
    pageImages: [],
    scannedPages: [],
    notes: [],
  };

  const imageCounts = pages.map((p) => p.imageCount || 0);
  const placed = fillTables(pages, images, stats);
  const { tables } = placed;
  const importedImages = images.filter((im) => !im.whole).length - stats.behindTables;
  pages = placed.pages;
  images = placed.images;
  let pagesLines = pages.map((p, i) => buildLines(p, i, stats));
  pagesLines = removeHeadersFooters(pagesLines, pages, stats);

  pages.forEach((p, i) => {
    report.images += imageCounts[i];
    if (pagesLines[i].length === 0 && imageCounts[i] > 0 && !tables.some((t) => t.page === i)) report.scannedPages.push(i + 1);
  });

  // Images in reading order: (page, top). Each is emitted right before the first line below it.
  const pending = [...images].sort((a, b) => a.page - b.page || a.top - b.top || a.x0 - b.x0);
  report.importedImages = importedImages;
  report.pageImages = pending.filter((im) => im.whole).map((im) => im.page + 1);
  const slides = isSlideDeck(pages);
  // Tables wait for their place in the text the same way images do.
  const rows = imageRows(
    [...pending, ...tables.map((t) => ({ table: t, page: t.page, top: t.top, bottom: t.bottom, x0: t.x0, x1: t.x1 }))]
      .sort((a, b) => a.page - b.page || a.top - b.top || a.x0 - b.x0)
  );
  const rowBlock = (row) => {
    if (row.length === 1) return singleImage(row[0]);
    // Side by side, keeping their relative widths.
    const span = Math.max(...row.map((im) => im.x1)) - row[0].x0;
    const total = Math.max(span, row.reduce((n, im) => n + im.x1 - im.x0, 0));
    const tags = row.map((im) => `<img src="${pdfImageRef(im.id)}" alt="${im.name}" width="${Math.max(1, Math.floor(((im.x1 - im.x0) / total) * 96))}%">`);
    return `<p align="center">${tags.join(" ")}</p>`;
  };
  // A small image keeps its share of the page width instead of growing to its pixel size.
  const singleImage = (im) => {
    const pageWidth = pages[im.page].width;
    const share = (im.x1 - im.x0) / (pageWidth * 0.85); // about the width between the margins
    if (im.whole || !(share < 0.8)) return imageBlock(im);
    const offset = (im.x0 + im.x1) / 2 / pageWidth - 0.5;
    const align = Math.abs(offset) < 0.1 ? ' align="center"' : offset > 0 ? ' align="right"' : "";
    return `<p${align}><img src="${pdfImageRef(im.id)}" alt="${im.name}" width="${Math.max(1, Math.round(share * 100))}%"></p>`;
  };
  const imageBlock = (im) => (im.whole ? `![第 ${im.page + 1} 頁](${pdfImageRef(im.id)})` : `![${im.name}](${pdfImageRef(im.id)})`);
  const finishNotes = (md) => {
    const r = report;
    // Image notes go before the closing general note.
    const generic = r.notes.length && r.notes[r.notes.length - 1].startsWith("顏色、字型") ? r.notes.pop() : null;
    if (r.importedImages) r.notes.push(`已匯入 ${r.importedImages} 張圖片到資源（🖼），放在原本的位置附近；重疊的圖片會合成一張。`);
    if (r.pageImages.length) r.notes.push(`第 ${compactPages(r.pageImages)} 頁沒有文字層，已整頁轉成圖片匯入（約 150 dpi）。`);
    const skipped = extra.imageStats || {};
    const skippedParts = [];
    if (skipped.tiny) skippedParts.push(`${skipped.tiny} 個小圖示`);
    if (skipped.repeated) skippedParts.push(`${skipped.repeated} 個頁首頁尾重複圖片`);
    if (stats.behindTables) skippedParts.push(`${stats.behindTables} 張表格底圖`);
    if (skipped.background) skippedParts.push(`${skipped.background} 個整頁背景`);
    if (skippedParts.length) r.notes.push(`已略過 ${skippedParts.join("、")}。`);
    if (extra.printedAsImage) {
      r.notes.push("這份 PDF 由「Microsoft Print to PDF」產生，文字被轉成了圖片，所以只能整頁以圖片匯入。若需要可編輯的文字，請用原始程式的「另存為 PDF／匯出 PDF」重新產生，或先做文字辨識（OCR）。");
    }
    if (generic) r.notes.push(generic);
    return { md, report: r };
  };

  const lines = pagesLines.flat();
  if (!lines.length && !tables.length) {
    if (!pending.length) {
      report.notes.push("找不到可擷取的文字。這份 PDF 可能是掃描影像，需要文字辨識（OCR），目前尚未支援。");
      return { md: "", report };
    }
    report.scannedPages = [];
    const out = [];
    pending.forEach((im, k) => {
      if (k && im.whole) out.push(PAGE_BREAK);
      out.push(imageBlock(im));
    });
    return finishNotes(out.join("\n\n") + "\n");
  }

  const body = detectBodySize([...lines, ...tables.flatMap((t) => t.cells.flatMap((c) => c.lines))]);
  const levels = headingLevels(lines, body);
  const lineGaps = [];
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1];
    const b = lines[i];
    if (a.page === b.page && Math.abs(a.size - body) < 1 && Math.abs(b.size - body) < 1) {
      const d = b.baseline - a.baseline;
      if (d > 0 && d < body * 3) lineGaps.push(d);
    }
  }
  const sortedGaps = [...lineGaps].sort((a, b) => a - b);
  // A couple of gaps say little about the line spacing: they may be separate paragraphs.
  const measuredStep = sortedGaps.length ? sortedGaps[Math.floor(sortedGaps.length * 0.2)] : body * 1.5;
  const lineStep = sortedGaps.length < 4 ? Math.min(measuredStep, body * 1.8) : measuredStep;
  const bodyLines = lines.filter((l) => Math.abs(l.size - body) < 1 && !l.mono);
  const leftEdge = detectLeftEdge(bodyLines.length ? bodyLines : lines, body);
  const x1s = bodyLines.map((l) => l.x1).sort((a, b) => a - b);
  const rightEdge = x1s.length ? x1s[Math.floor(x1s.length * 0.9)] : Infinity;
  const isIndented = (l) => l.x0 > leftEdge + body * 0.8;
  const wraps = (l) => l.x1 >= rightEdge - body * 2;
  const monoCharW = median(
    lines.flatMap((l) => l.items.filter((i) => i.mono && i.str.length).map((i) => i.w / i.str.length))
  ) || body * 0.6;

  const blocks = [];
  let para = null; // { text, last }
  let list = null; // { items: [{indentX, text, ordered, num}], last }
  let code = null; // { lines: [], minX }

  const flushPara = () => {
    if (para) {
      blocks.push(escapeLineStart(para.text));
      report.counts.paragraphs++;
      para = null;
    }
  };
  const flushList = () => {
    if (!list) return;
    const xs = [];
    for (const it of list.items) if (!xs.some((x) => Math.abs(x - it.indentX) < body * 0.8)) xs.push(it.indentX);
    xs.sort((a, b) => a - b);
    const out = list.items.map((it) => {
      const depth = xs.findIndex((x) => Math.abs(x - it.indentX) < body * 0.8);
      const marker = it.ordered ? `${it.num}.` : "-";
      return `${"  ".repeat(Math.max(0, depth)) + (it.ordered && depth > 0 ? " " : "")}${marker} ${it.text}`;
    });
    blocks.push(out.join("\n"));
    report.counts.listItems += list.items.length;
    list = null;
  };
  const flushCode = () => {
    if (!code) return;
    const minX = Math.min(...code.lines.map((l) => l.x0));
    const out = [];
    code.lines.forEach((l, k) => {
      const p = code.lines[k - 1];
      if (p && p.page === l.page) {
        // Re-create blank lines from extra vertical space.
        const blanks = Math.round((l.baseline - p.baseline) / code.step) - 1;
        for (let n = 0; n < Math.min(blanks, 3); n++) out.push("");
      }
      out.push(" ".repeat(Math.max(0, Math.round((l.x0 - minX) / monoCharW))) + plainText(l.items));
    });
    const text = out.join("\n");
    const fence = text.includes("```") ? "````" : "```";
    blocks.push(`${fence}\n${text}\n${fence}`);
    report.counts.codeBlocks++;
    code = null;
  };
  const flushAll = () => {
    flushPara();
    flushList();
    flushCode();
  };

  function indentedRun(start) {
    const rows = [];
    for (let j = start; j < lines.length; j++) {
      const r = lines[j];
      if (rows.length) {
        const p = rows[rows.length - 1];
        if (r.page !== p.page || r.baseline - p.baseline > lineStep * 1.8) break;
      }
      if (!isIndented(r) || r.mono || levels.get(round(r.size)) || listMarker(r.text)) break;
      if (r.segments.length >= 2 && tryTable(lines, j, body)) break;
      rows.push(r);
    }
    if (!rows.length) return null;
    // A single wrapped indented line followed by a flush-left line is a first-line paragraph indent.
    const next = lines[start + rows.length];
    if (
      rows.length === 1 && wraps(rows[0]) && next && next.page === rows[0].page &&
      next.baseline - rows[0].baseline <= lineStep * 1.15 && !isIndented(next)
    ) return null;

    const items = [];
    for (const r of rows) {
      const last = items[items.length - 1];
      if (last && wraps(last.lastRow) && Math.abs(r.x0 - last.x0) < body * 0.8) {
        last.text = joinParagraphLines(last.text, inlineMarkdown(r.items));
        last.lastRow = r;
      } else {
        items.push({ x0: r.x0, text: inlineMarkdown(r.items), lastRow: r });
      }
    }
    if (items.length === 1) {
      return { md: `> ${escapeLineStart(items[0].text)}`, quote: true, consumed: rows.length };
    }
    const xs = [];
    for (const it of items) if (!xs.some((x) => Math.abs(x - it.x0) < body * 0.8)) xs.push(it.x0);
    xs.sort((a, b) => a - b);
    const md = items
      .map((it) => {
        const depth = Math.max(0, xs.findIndex((x) => Math.abs(x - it.x0) < body * 0.8));
        return `${"  ".repeat(depth)}- ${escapeLineStart(it.text)}`;
      })
      .join("\n");
    return { md, items: items.length, consumed: rows.length };
  }

  const pageBreak = () => {
    flushAll();
    if (blocks.length && blocks[blocks.length - 1] !== PAGE_BREAK) blocks.push(PAGE_BREAK);
  };
  // Slides stay on pages of their own.
  let currentPage = 0;
  const enterPage = (page) => {
    if (slides && page !== currentPage) pageBreak();
    currentPage = page;
  };

  // A plain table that goes on at the top of the next page is one table.
  let lastTable = null;
  let ruledCount = 0;
  const pushTable = (t) => {
    report.counts.tables++;
    ruledCount++;
    if (t.merged) {
      blocks.push(ruledTableHtml(t));
      return;
    }
    const grid = ruledTableGrid(t);
    const continued =
      lastTable && !slides && lastTable.index === blocks.length - 1 && t.page === lastTable.page + 1 && t.cols === lastTable.cols &&
      t.colWidths.every((w, i) => Math.abs(w - lastTable.colWidths[i]) < 4);
    if (continued) {
      const sameHead = grid[0].join("|") === lastTable.grid[0].join("|");
      lastTable.grid.push(...(sameHead ? grid.slice(1) : grid));
      lastTable.page = t.page;
      blocks[lastTable.index] = tableMarkdown(lastTable.grid);
      report.counts.tables--;
      ruledCount--;
      return;
    }
    blocks.push(tableMarkdown(grid));
    lastTable = { grid, index: blocks.length - 1, page: t.page, cols: t.cols, colWidths: t.colWidths };
  };

  const emitImagesBefore = (l) => {
    // An image starting level with a line stands beside it: finish that text first.
    const isAbove = (im) => l === null || im.page < l.page || (im.page === l.page && im.top < l.top - body * 0.5);
    while (rows.length && isAbove(rows[0][0])) {
      flushAll();
      const row = rows.shift();
      enterPage(row[0].page);
      // A whole-page image stands for its own page.
      if (row[0].whole) pageBreak();
      if (row[0].table) pushTable(row[0].table);
      else blocks.push(rowBlock(row));
      if (row[0].whole) pageBreak();
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const before = blocks.length;
    const waiting = rows.length;
    emitImagesBefore(l);
    enterPage(l.page);
    // Nothing continues across an image or a table (paragraphs, wrapped headings, lists).
    const prev = blocks.length === before && rows.length === waiting ? lines[i - 1] : null;
    const samePage = prev && prev.page === l.page;
    const gap = samePage ? l.baseline - prev.baseline : Infinity;
    const bigGap = gap > lineStep * 1.15;
    const level = !l.mono ? levels.get(round(l.size)) : undefined;

    // Code blocks: consecutive monospace lines.
    if (l.mono && l.chars > 0) {
      flushPara();
      flushList();
      // One blank line inside a code block is about two line steps; blocks are farther apart.
      if (code && samePage && gap > code.step * 2.6) flushCode();
      if (!code) code = { lines: [], step: l.size * 1.8 };
      else if (samePage && gap > 0) code.step = Math.min(code.step, gap);
      code.lines.push(l);
      continue;
    }
    flushCode();

    // Headings: larger-than-body short lines.
    if (level) {
      flushAll();
      const text = inlineMarkdown(l.items).replace(/^\*\*(.*)\*\*$/, "$1");
      // Merge a heading wrapped onto two lines.
      const lastBlock = blocks[blocks.length - 1];
      const prevLevel = prev && !prev.mono ? levels.get(round(prev.size)) : undefined;
      if (lastBlock && samePage && prevLevel === level && !bigGap && lastBlock.startsWith("#".repeat(level) + " ")) {
        blocks[blocks.length - 1] = joinParagraphLines(lastBlock, text);
      } else {
        blocks.push(`${"#".repeat(level)} ${text}`);
        report.counts.headings++;
      }
      continue;
    }

    // Tables.
    if (l.segments.length >= 2) {
      const t = tryTable(lines, i, body);
      if (t) {
        flushAll();
        blocks.push(tableMarkdown(t.rows));
        report.counts.tables++;
        i += t.consumed - 1;
        continue;
      }
    }

    // Lists.
    const marker = listMarker(l.text);
    if (marker) {
      flushPara();
      if (list && (bigGap && gap !== Infinity && gap > lineStep * 2.2)) flushList();
      if (!list) list = { items: [] };
      const items = stripItemsPrefix(l.items);
      list.items.push({
        indentX: l.x0,
        ordered: marker.ordered,
        num: marker.num || list.items.filter((x) => x.ordered).length + 1,
        text: escapeLineStart(inlineMarkdown(items)),
      });
      list.last = l;
      continue;
    }
    if (list && list.last && !bigGap && l.x0 > list.items[list.items.length - 1].indentX + body * 0.5) {
      // Continuation of the last list item.
      const it = list.items[list.items.length - 1];
      it.text = joinParagraphLines(it.text, inlineMarkdown(l.items));
      list.last = l;
      continue;
    }
    flushList();

    // Indented runs without visible markers: checklists (checkboxes are not text),
    // lists with CSS markers, blockquotes.
    if (isIndented(l)) {
      const run = indentedRun(i);
      if (run) {
        flushAll();
        blocks.push(run.md);
        if (run.quote) report.counts.quotes = (report.counts.quotes || 0) + 1;
        else report.counts.listItems += run.items;
        i += run.consumed - 1;
        continue;
      }
    }

    // Paragraphs.
    const text = inlineMarkdown(l.items);
    const indented = l.x0 > leftEdge + body * 1.5;
    const continuesAcrossPage =
      para && !samePage && !SENTENCE_END.test(para.last.text.trim()) && Math.abs(l.size - para.last.size) < 1;
    if (para && ((samePage && !bigGap && !indented && Math.abs(l.size - para.last.size) < 1) || continuesAcrossPage)) {
      para.text = joinParagraphLines(para.text, text);
      para.last = l;
    } else {
      flushPara();
      para = { text, last: l };
    }
  }
  flushAll();
  emitImagesBefore(null);
  while (blocks[blocks.length - 1] === PAGE_BREAK) blocks.pop();

  const md = blocks.join("\n\n") + "\n";
  report.counts.links = (md.match(/\]\((https?:|mailto:)/g) || []).length;

  const guessed = report.counts.tables - ruledCount;
  if (ruledCount) report.notes.push(`已依框線還原 ${ruledCount} 個表格。${tables.some((t) => t.merged) ? "有合併儲存格的表格以 HTML 表格表示。" : ""}`);
  if (guessed) report.notes.push(`${ruledCount ? "另外" : ""}偵測到 ${guessed} 個沒有框線的表格：欄位是依文字對齊推測的，跨行的儲存格可能被拆開，請檢查。`);
  report.scannedPages = report.scannedPages.filter((n) => !report.pageImages.includes(n));
  if (report.scannedPages.length) report.notes.push(`第 ${report.scannedPages.join("、")} 頁沒有文字層，可能是掃描影像，內容未擷取。`);
  if (stats.watermarkItems) report.notes.push(`已移除 ${stats.watermarkItems} 段旋轉文字（判定為浮水印）。`);
  if (stats.headerFooterLines) report.notes.push(`已移除 ${stats.headerFooterLines} 行頁首、頁尾或頁碼。`);
  report.notes.push("顏色、字型、精確位置與多欄排版無法以 Markdown 表達，已略過；多欄版面的閱讀順序可能錯亂。");
  return finishNotes(md);
}

/** [1,2,3,5] -> "1–3、5" */
function compactPages(nums) {
  const out = [];
  for (let i = 0; i < nums.length; i++) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    out.push(j > i ? `${nums[i]}–${nums[j]}` : `${nums[i]}`);
    i = j;
  }
  return out.join("、");
}
