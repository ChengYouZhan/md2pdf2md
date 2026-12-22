// Tables with ruled borders: rebuild the cell grid, including merged cells, from the lines
// drawn on a page. Pure functions (no DOM); coordinates are PDF points, y grows downward.

const SNAP = 2; // lines closer than this are the same line
const MAX_COLS = 40;
const MAX_ROWS = 300;

/** Average nearby values into one position each. */
function cluster(values) {
  const out = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && v - last.max <= SNAP) {
      last.max = v;
      last.sum += v;
      last.n++;
    } else {
      out.push({ max: v, sum: v, n: 1 });
    }
  }
  return out.map((c) => c.sum / c.n);
}

function makeUnionFind(n) {
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  return { find, union: (a, b) => (parent[find(a)] = find(b)) };
}

/** Join overlapping pieces of the same line, so a grid drawn cell by cell stays small. */
function joinCollinear(segments) {
  const out = [];
  for (const vertical of [false, true]) {
    // pos: where the line is; from..to: how far it reaches
    const lines = segments
      .filter((s) => s.vertical === vertical)
      .map((s) => ({ vertical, pos: s.pos, from: s.from, to: s.to }))
      .sort((a, b) => Math.round(a.pos) - Math.round(b.pos) || a.from - b.from);
    for (const s of lines) {
      const last = out[out.length - 1];
      if (last && last.vertical === vertical && Math.abs(last.pos - s.pos) <= 1 && s.from <= last.to + SNAP) {
        last.to = Math.max(last.to, s.to);
      } else {
        out.push(s);
      }
    }
  }
  return out;
}

/** Split lines into groups that touch each other: one group per table. */
function connectedGroups(lines) {
  const uf = makeUnionFind(lines.length);
  const h = [];
  const v = [];
  lines.forEach((l, i) => (l.vertical ? v : h).push(i));
  for (const i of h) {
    for (const j of v) {
      const a = lines[i];
      const b = lines[j];
      if (b.pos >= a.from - SNAP && b.pos <= a.to + SNAP && a.pos >= b.from - SNAP && a.pos <= b.to + SNAP) uf.union(i, j);
    }
  }
  const groups = new Map();
  lines.forEach((l, i) => {
    const k = uf.find(i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(l);
  });
  return [...groups.values()];
}

function buildGrid(lines) {
  const hs = lines.filter((l) => !l.vertical);
  const vs = lines.filter((l) => l.vertical);
  if (hs.length < 2 || !vs.length) return null;
  // Tables without side borders still end where their horizontal lines end.
  const xs = cluster([...vs.map((l) => l.pos), Math.min(...hs.map((l) => l.from)), Math.max(...hs.map((l) => l.to))]);
  const ys = cluster([...hs.map((l) => l.pos), Math.min(...vs.map((l) => l.from)), Math.max(...vs.map((l) => l.to))]);
  const cols = xs.length - 1;
  const rows = ys.length - 1;
  if (cols < 1 || rows < 1 || cols > MAX_COLS || rows > MAX_ROWS || cols * rows < 2) return null;

  const covered = (set, pos, from, to) => {
    let sum = 0;
    for (const l of set) {
      if (Math.abs(l.pos - pos) <= SNAP * 1.5) sum += Math.max(0, Math.min(l.to, to) - Math.max(l.from, from));
    }
    return sum >= (to - from) * 0.6;
  };

  // Grid squares with no line between them belong to one merged cell.
  const uf = makeUnionFind(rows * cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols && !covered(vs, xs[c + 1], ys[r], ys[r + 1])) uf.union(r * cols + c, r * cols + c + 1);
      if (r + 1 < rows && !covered(hs, ys[r + 1], xs[c], xs[c + 1])) uf.union(r * cols + c, (r + 1) * cols + c);
    }
  }
  const cells = new Map();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = uf.find(r * cols + c);
      const cell = cells.get(k);
      if (!cell) {
        cells.set(k, { r0: r, r1: r, c0: c, c1: c, n: 1 });
      } else {
        cell.r1 = Math.max(cell.r1, r);
        cell.c0 = Math.min(cell.c0, c);
        cell.c1 = Math.max(cell.c1, c);
        cell.n++;
      }
    }
  }
  const list = [...cells.values()];
  // Merged cells are rectangles. Anything else is a drawing, not a table.
  if (list.length < 2 || list.some((k) => k.n !== (k.r1 - k.r0 + 1) * (k.c1 - k.c0 + 1))) return null;

  // Drop grid lines where no cell starts (they carry no structure).
  const usedRows = [...new Set(list.map((k) => k.r0))].sort((a, b) => a - b);
  const usedCols = [...new Set(list.map((k) => k.c0))].sort((a, b) => a - b);
  const span = (used, from, to) => used.filter((u) => u >= from && u <= to).length;
  const out = list.map((k) => ({
    row: usedRows.indexOf(k.r0),
    col: usedCols.indexOf(k.c0),
    rowspan: span(usedRows, k.r0, k.r1),
    colspan: span(usedCols, k.c0, k.c1),
    x0: xs[k.c0],
    x1: xs[k.c1 + 1],
    top: ys[k.r0],
    bottom: ys[k.r1 + 1],
  }));
  out.sort((a, b) => a.row - b.row || a.col - b.col);
  const colX = [...usedCols.map((c) => xs[c]), xs[cols]];
  return {
    x0: xs[0],
    x1: xs[cols],
    top: ys[0],
    bottom: ys[rows],
    rows: usedRows.length,
    cols: usedCols.length,
    colWidths: usedCols.map((_, i) => colX[i + 1] - colX[i]),
    merged: out.some((k) => k.rowspan > 1 || k.colspan > 1),
    cells: out,
  };
}

/** The cell a text item starts in. */
export function cellOfItem(table, it) {
  const x = it.x + Math.min(it.w, it.size) / 2;
  const y = it.baseline - it.size * 0.3;
  if (x < table.x0 || x > table.x1 || y < table.top || y > table.bottom) return null;
  return table.cells.find((c) => x >= c.x0 && x <= c.x1 && y >= c.top && y <= c.bottom) || null;
}

/**
 * pdf.js can return the text of neighbouring cells as one item ("20 10 14"). Cut such an
 * item at the cell borders. Returns the pieces, or the item itself when it fits its cell.
 */
export function splitAtCells(table, it) {
  const first = cellOfItem(table, it);
  if (!first || it.x + it.w <= first.x1 + it.size * 0.3) return [it];
  const y = it.baseline - it.size * 0.3;
  const cells = table.cells
    .filter((c) => y >= c.top && y <= c.bottom && Math.min(c.x1, it.x + it.w) - Math.max(c.x0, it.x) > it.size * 0.3)
    .sort((a, b) => a.x0 - b.x0);
  const words = it.str.trim().split(/\s+/);
  if (cells.length < 2 || words.length < 2) return [it];
  // One word per cell is the usual case; otherwise go by the estimated position of each word.
  const parts = new Map();
  let pos = 0;
  words.forEach((word, k) => {
    const mid = it.x + (it.w * (pos + word.length / 2)) / it.str.trim().length;
    pos += word.length + 1;
    const cell = words.length === cells.length ? cells[k] : cells.find((c) => mid <= c.x1) || cells[cells.length - 1];
    parts.set(cell, parts.has(cell) ? `${parts.get(cell)} ${word}` : word);
  });
  return [...parts].map(([cell, str]) => {
    const x = Math.max(it.x, cell.x0 + 0.5);
    return { ...it, str, x, w: Math.min(it.x + it.w, cell.x1) - x };
  });
}

const MIN_FILLED = 0.4;
const MIN_ROW_LINES = 0.55;
const MAX_CROSSING = 0.05;

/**
 * Boxes around notes, chip outlines and circuit drawings form grids too. In a table, row
 * lines run across most of the width, most cells have text, and text stays inside its cell.
 */
function looksLikeTable(table, texts) {
  if (table.rows < 2 || table.cols < 2 || table.cells.length < 4) return false;
  let lined = 0;
  for (const c of table.cells) if (c.row > 0) lined += c.x1 - c.x0;
  if (lined / ((table.x1 - table.x0) * (table.rows - 1)) < MIN_ROW_LINES) return false;

  const filled = new Set();
  let total = 0;
  let crossing = 0;
  for (const whole of texts) {
    for (const it of splitAtCells(table, whole)) {
      const cell = cellOfItem(table, it);
      if (!cell) continue;
      filled.add(cell);
      total++;
      if (it.x + it.w > cell.x1 + it.size) crossing++;
    }
  }
  return filled.size >= table.cells.length * MIN_FILLED && crossing <= total * MAX_CROSSING;
}

/**
 * @param segments [{ vertical, pos, from, to }] straight lines drawn on the page
 * @param items    text items of the page
 */
export function findRuledTables(segments, items) {
  const texts = items.filter((it) => it.str.trim() && it.size >= 2 && Math.abs(it.angle || 0) < 3);
  const tables = [];
  for (const group of connectedGroups(joinCollinear(segments))) {
    const table = buildGrid(group);
    if (table && looksLikeTable(table, texts)) tables.push(table);
  }
  // A table inside a cell of another one stays part of that cell's text.
  const inside = (a, b) => a !== b && a.x0 >= b.x0 - SNAP && a.x1 <= b.x1 + SNAP && a.top >= b.top - SNAP && a.bottom <= b.bottom + SNAP;
  return tables.filter((t) => !tables.some((o) => inside(t, o))).sort((a, b) => a.top - b.top || a.x0 - b.x0);
}
