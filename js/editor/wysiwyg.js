import { pagesStage } from "../dom.js";
import { scheduleHideBlockBar, showBlockBarFor } from "./block-bar.js";
import { openCodeBlockEditor } from "./code-block.js";
import { serializeBlockElement } from "./serialize.js";
import { commitTokensToMarkdown, finalizeBlockEditOnBlur, markBlockDirty, syncBlockWithoutRerender } from "./sync.js";
import { modifyTable } from "./table.js";
import { state } from "../state.js";

// ===== Interactive Editing Handlers =====
export function attachEditableHandlers() {
  const editableBlocks = pagesStage.querySelectorAll("[data-block-idx]");
  editableBlocks.forEach((block) => {
    const type = block.dataset.blockType;
    const tag = block.tagName;

    // Hover bar trigger
    block.addEventListener("mouseenter", () => {
      if (!state.editMode) return;
      clearTimeout(state.hideBarTimer);
      showBlockBarFor(block);
    });
    block.addEventListener("mouseleave", () => {
      scheduleHideBlockBar();
    });

    // Editable text blocks (Headings, Paragraphs, Blockquotes, Lists)
    if (/^H[1-6]$/.test(tag) || tag === "P" || tag === "BLOCKQUOTE" || tag === "UL" || tag === "OL") {
      block.setAttribute("contenteditable", "true");
      block.setAttribute("spellcheck", "false");

      block.addEventListener("compositionstart", () => { state.isComposing = true; });
      block.addEventListener("compositionend", () => {
        state.isComposing = false;
        syncBlockWithoutRerender(block);
      });
      block.addEventListener("input", () => {
        markBlockDirty(block);
        if (state.isComposing) return;
        clearTimeout(state.syncTimer);
        state.syncTimer = setTimeout(() => syncBlockWithoutRerender(block), 120);
      });
      block.addEventListener("blur", () => {
        finalizeBlockEditOnBlur(block);
      });

      // Task list checkbox toggle
      if (tag === "UL" || tag === "OL") {
        block.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
          cb.addEventListener("change", () => {
            const idx = Number(block.dataset.blockIdx);
            if (!state.tokens[idx]) return;
            state.tokens[idx].raw = serializeBlockElement(block);
            commitTokensToMarkdown(true);
          });
        });
      }
    }

    // Interactive Table cells
    if (tag === "TABLE") {
      const blockIdx = Number(block.dataset.blockIdx);
      const allCells = block.querySelectorAll("th, td");
      allCells.forEach((cell) => {
        cell.setAttribute("contenteditable", "true");
        cell.setAttribute("spellcheck", "false");

        cell.addEventListener("focus", () => {
          const tr = cell.parentElement;
          const isHead = tr.parentElement.tagName === "THEAD";
          state.activeTableCell = {
            blockIdx,
            rowIndex: isHead ? -1 : Number(tr.dataset.rowIndex),
            colIndex: Array.from(tr.children).indexOf(cell),
          };
          showBlockBarFor(block);
        });

        cell.addEventListener("compositionstart", () => { state.isComposing = true; });
        cell.addEventListener("compositionend", () => {
          state.isComposing = false;
          syncBlockWithoutRerender(block);
        });
        cell.addEventListener("input", () => {
          markBlockDirty(block);
          if (state.isComposing) return;
          clearTimeout(state.syncTimer);
          state.syncTimer = setTimeout(() => syncBlockWithoutRerender(block), 120);
        });

        cell.addEventListener("keydown", (e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            const cells = Array.from(
              pagesStage.querySelectorAll(`table[data-block-idx="${blockIdx}"] th, table[data-block-idx="${blockIdx}"] td`)
            );
            const cur = cells.indexOf(cell);
            const next = e.shiftKey ? cur - 1 : cur + 1;
            if (next >= 0 && next < cells.length) {
              cells[next].focus();
            } else if (!e.shiftKey && cur === cells.length - 1) {
              // Auto-add a new row when tabbing past the last cell
              modifyTable(blockIdx, "addRow");
            }
          } else if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            const tr = cell.parentElement;
            const colIdx = Array.from(tr.children).indexOf(cell);
            const nextTr = tr.nextElementSibling;
            if (nextTr && nextTr.children[colIdx]) {
              nextTr.children[colIdx].focus();
            }
          }
        });

        cell.addEventListener("blur", () => {
          finalizeBlockEditOnBlur(block);
        });
      });
    }

    // Interactive Code block (double-click to edit raw code)
    if (type === "code" && tag === "PRE") {
      block.style.cursor = "pointer";
      block.title = "雙擊或點右上角「編輯」修改程式碼";
      block.addEventListener("dblclick", () => openCodeBlockEditor(block));
    }
  });
}
