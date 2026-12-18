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

// Inline math $...$. To avoid swallowing currency such as "NT$800 ... NT$1,200" or table
// headers like "（NT$） | （NT$）": the opening $ must not follow a letter/digit/backslash and
// must not be followed by whitespace; the closing $ must not follow whitespace and must not be
// followed by a digit (pandoc rule). Inside tables, math never crosses a cell separator "|".
const INLINE_MATH_RE = /(?<![A-Za-z0-9\\$])\$(?![\s$])([^$\n]+?)(?<!\s)\$(?![\d$])/g;
const INLINE_MATH_TABLE_RE = /(?<![A-Za-z0-9\\$])\$(?![\s$])([^$\n|]+?)(?<!\s)\$(?![\d$])/g;

export function preprocessBlockForRender(rawBlock, blockType) {
  let text = rawBlock.replace(/^~~(#{1,6})\s+(.*?)~~\s*$/gm, "$1 ~~$2~~");
  if (!text.trim().startsWith("```")) {
    const mathRe = blockType === "table" ? INLINE_MATH_TABLE_RE : INLINE_MATH_RE;
    text = text.replace(mathRe, (full, expr) => {
      const safeRaw = escapeXml(full);
      return `<span class="math-expr" data-raw-math="${safeRaw}">${escapeXml(formatSimpleMath(expr))}</span>`;
    });
  }
  return text;
}
