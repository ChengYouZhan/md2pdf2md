import { hideFloatingBars } from "./block-bar.js";
import { commitTokensToMarkdown } from "./sync.js";
import { state } from "../state.js";

// ===== Code Block Inline Editor =====
export function openCodeBlockEditor(preEl) {
  const idx = Number(preEl.dataset.blockIdx);
  const tok = state.tokens[idx];
  if (!tok || tok.type !== "code") return;

  hideFloatingBars();
  const wrap = document.createElement("div");
  wrap.className = "code-editor-wrap";

  const ta = document.createElement("textarea");
  ta.value = tok.text;
  ta.rows = Math.max(3, Math.min(20, tok.text.split("\n").length + 1));
  wrap.appendChild(ta);

  const footer = document.createElement("div");
  footer.className = "code-editor-footer";
  const doneBtn = document.createElement("button");
  doneBtn.type = "button";
  doneBtn.textContent = "完成編輯";
  footer.appendChild(doneBtn);
  wrap.appendChild(footer);

  const saveCode = () => {
    const code = ta.value.replace(/\n+$/, "");
    const lang = tok.lang || "";
    const fence = code.includes("```") ? "````" : "```";
    const trailingNl = tok.raw.match(/\n+$/)?.[0] || "\n";
    tok.raw = `${fence}${lang}\n${code}\n${fence}${trailingNl}`;
    commitTokensToMarkdown(true);
  };

  doneBtn.addEventListener("click", saveCode);
  ta.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      saveCode();
    }
  });

  preEl.replaceWith(wrap);
  ta.focus();
}
