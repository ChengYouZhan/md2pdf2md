import { escapeXml } from "../utils.js";

export function formatSimpleMath(expr) {
  return expr
    .trim()
    .replace(/\\text\{([^}]*)\}/g, "$1")
    .replace(/\\ge/g, "≥")
    .replace(/\\le/g, "≤")
    .replace(/\\times/g, "×")
    .replace(/\\pm/g, "±")
    .replace(/\\sim/g, "~")
    .replace(/\\%/g, "%")
    .replace(/\^\\circ/g, "°")
    .replace(/\\circ/g, "°");
}

export function preprocessBlockForRender(rawBlock) {
  let text = rawBlock.replace(/^~~(#{1,6})\s+(.*?)~~\s*$/gm, "$1 ~~$2~~");
  if (!text.trim().startsWith("```")) {
    text = text.replace(/\$([^$\n]+?)\$/g, (full, expr) => {
      const safeRaw = escapeXml(full);
      return `<span class="math-expr" data-raw-math="${safeRaw}">${escapeXml(formatSimpleMath(expr))}</span>`;
    });
  }
  return text;
}
