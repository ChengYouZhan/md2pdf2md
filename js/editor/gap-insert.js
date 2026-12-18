import { gapInsert, insertMenu, pagesStage, previewPane } from "../dom.js";
import { INSERT_AT_START, openInsertMenu } from "./blocks.js";
import { state } from "../state.js";

// ===== Between-Block Insert Line =====
// A single fixed-position element that follows the cursor to the nearest gap
// between blocks. It lives outside the page DOM, so it never affects pagination.

const EDGE_OFFSET = 5; // px below a page's last block / above the first block
const SLOP = 3; // px the hit band extends into the neighbouring blocks
const MIN_BAND = 8; // minimum hit band height, so tiny gaps at small zoom stay usable

let currentGap = null;
let lastPointer = null;
let rafPending = false;

// A gap is hit only inside the whitespace between blocks (plus a little slop),
// so the line doesn't pop up while the cursor is over block content.
function makeGap(afterIdx, lo, hi, body) {
  lo -= SLOP;
  hi += SLOP;
  const y = (lo + hi) / 2;
  if (hi - lo < MIN_BAND) {
    lo = y - MIN_BAND / 2;
    hi = y + MIN_BAND / 2;
  }
  return { afterIdx, y, lo, hi, body };
}

function collectGaps() {
  const blocks = Array.from(pagesStage.querySelectorAll(".page-body > [data-block-idx]"));
  if (blocks.length === 0) return [];
  const rects = blocks.map((b) => b.getBoundingClientRect());
  const bodyRect = (b) => b.parentElement.getBoundingClientRect();

  const firstTop = rects[0].top;
  const gaps = [makeGap(INSERT_AT_START, firstTop - 2 * EDGE_OFFSET, firstTop, bodyRect(blocks[0]))];
  for (let i = 0; i < blocks.length; i++) {
    const idx = Number(blocks[i].dataset.blockIdx);
    const next = blocks[i + 1];
    // A table split across pages repeats its block index: no gap between its chunks.
    if (next && Number(next.dataset.blockIdx) === idx) continue;
    const samePage = next && next.parentElement === blocks[i].parentElement;
    const bottom = rects[i].bottom;
    const lo = bottom;
    const hi = samePage ? Math.max(bottom, rects[i + 1].top) : bottom + 2 * EDGE_OFFSET;
    gaps.push(makeGap(idx, lo, hi, bodyRect(blocks[i])));
  }
  return gaps;
}

function findGap(x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const g of collectGaps()) {
    if (x < g.body.left - 40 || x > g.body.right + 12) continue;
    if (y < g.lo || y > g.hi) continue;
    const d = Math.abs(y - g.y);
    if (d < bestDist) {
      best = g;
      bestDist = d;
    }
  }
  return best;
}

function showGap(gap) {
  currentGap = gap;
  gapInsert.style.top = `${Math.round(gap.y)}px`;
  gapInsert.style.left = `${Math.round(gap.body.left)}px`;
  gapInsert.style.width = `${Math.round(gap.body.width)}px`;
  gapInsert.classList.add("visible");
}

export function hideGapInsert() {
  currentGap = null;
  gapInsert.classList.remove("visible");
}

function update() {
  rafPending = false;
  // Keep the line pinned where the user clicked while the insert menu is open.
  if (insertMenu.classList.contains("visible") && currentGap) return;
  const p = lastPointer;
  if (!p || !state.editMode || !previewPane.contains(p.target)) {
    hideGapInsert();
    return;
  }
  const gap = findGap(p.x, p.y);
  if (gap) showGap(gap);
  else hideGapInsert();
}

export function initGapInsert() {
  document.addEventListener("mousemove", (e) => {
    // Hovering the line itself (its "+" button) keeps the current gap.
    if (e.target.closest && e.target.closest("#gap-insert")) return;
    lastPointer = { x: e.clientX, y: e.clientY, target: e.target };
    if (!rafPending) {
      rafPending = true;
      requestAnimationFrame(update);
    }
  });

  previewPane.addEventListener("scroll", () => {
    if (!insertMenu.classList.contains("visible")) hideGapInsert();
  });

  const btn = gapInsert.querySelector(".gap-insert-btn");
  // Don't steal focus from a block being edited.
  btn.addEventListener("mousedown", (e) => e.preventDefault());
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!currentGap) return;
    openInsertMenu(currentGap.afterIdx, btn.getBoundingClientRect());
  });
}
