import { inlineBar } from "../dom.js";
import { syncBlockWithoutRerender } from "./sync.js";
import { state } from "../state.js";
import { escapeXml } from "../utils.js";

export function initInlineBar() {
  // ===== Inline Selection Formatting Toolbar =====
  document.addEventListener("selectionchange", () => {
    if (!state.editMode) {
      inlineBar.classList.remove("visible");
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      inlineBar.classList.remove("visible");
      return;
    }
    const range = sel.getRangeAt(0);
    const container =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
    if (!container || !container.closest("#pages-stage [contenteditable='true']")) {
      inlineBar.classList.remove("visible");
      return;
    }

    const rect = range.getBoundingClientRect();
    if (rect.width < 2) {
      inlineBar.classList.remove("visible");
      return;
    }
    inlineBar.classList.add("visible");
    const barRect = inlineBar.getBoundingClientRect();
    inlineBar.style.top = `${Math.max(54, rect.top - barRect.height - 6)}px`;
    inlineBar.style.left = `${Math.max(12, Math.min(window.innerWidth - barRect.width - 12, rect.left + rect.width / 2 - barRect.width / 2))}px`;
  });

  inlineBar.addEventListener("mousedown", (e) => e.preventDefault());
  inlineBar.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-fmt]");
    if (!btn) return;
    const fmt = btn.dataset.fmt;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;

    if (fmt === "bold") document.execCommand("bold");
    else if (fmt === "italic") document.execCommand("italic");
    else if (fmt === "strike") document.execCommand("strikeThrough");
    else if (fmt === "code") {
      const text = sel.toString();
      document.execCommand("insertHTML", false, `<code>${escapeXml(text)}</code>`);
    } else if (fmt === "link") {
      const url = prompt("請輸入超連結網址（URL）：", "https://");
      if (url) document.execCommand("createLink", false, url);
    }

    const activeEl = document.activeElement?.closest("[data-block-idx]");
    if (activeEl) syncBlockWithoutRerender(activeEl);
  });
}
