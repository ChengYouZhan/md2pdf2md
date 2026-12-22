import { pagesStage } from "../dom.js";
import { state } from "../state.js";
import { escapeXml } from "../utils.js";
import { emitImageBlock, imageBlockFromElement, imageFromElement, imageTag } from "./image-block.js";

// ===== Block-Indexed Serializer (DOM -> Markdown) =====
export function serializeInline(node, inTableCell = false) {
  if (node.nodeType === Node.TEXT_NODE) {
    let txt = node.nodeValue || "";
    if (inTableCell) {
      txt = txt.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
    }
    return txt;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";

  const tag = node.tagName;
  if (tag === "INPUT") return "";
  if (node.dataset && node.dataset.rawMath) {
    return node.dataset.rawMath;
  }
  if (tag === "BR") return inTableCell ? "<br>" : "\n";
  if (tag === "IMG") {
    // A user-set size can only be expressed as HTML.
    if (node.dataset.userWidth || node.dataset.userHeight) return imageTag(imageFromElement(node));
    // Always write the project path back, never the transient blob: URL.
    const src = node.dataset.asset || node.getAttribute("src") || "";
    if (!src) return "";
    const alt = (node.getAttribute("alt") || "").replace(/[[\]]/g, "");
    const title = node.getAttribute("title");
    const titlePart = title && !node.classList.contains("img-missing") ? ` "${title.replace(/"/g, "'")}"` : "";
    return `![${alt}](${src}${titlePart})`;
  }

  let inner = "";
  for (const child of node.childNodes) {
    inner += serializeInline(child, inTableCell);
  }

  if (tag === "STRONG" || tag === "B") return inner ? `**${inner}**` : "";
  if (tag === "EM" || tag === "I") return inner ? `*${inner}*` : "";
  if (tag === "DEL" || tag === "S") return inner ? `~~${inner}~~` : "";
  if (tag === "CODE") return inner ? `\`${inner}\`` : "";
  if (tag === "A") {
    const href = node.getAttribute("href") || "";
    return `[${inner}](${href})`;
  }
  return inner;
}

export function serializeTableElement(tableEl) {
  const theadRow = tableEl.querySelector("thead tr");
  const headerCells = theadRow ? Array.from(theadRow.children) : [];
  const colCount = headerCells.length;
  if (colCount === 0) return "";

  const aligns = headerCells.map((th) => {
    const a = (th.getAttribute("align") || th.style.textAlign || "").toLowerCase();
    if (a === "center") return ":---:";
    if (a === "right") return "---:";
    return ":---";
  });
  const headerLine = "| " + headerCells.map((c) => serializeInline(c, true).trim()).join(" | ") + " |";
  const alignLine = "| " + aligns.join(" | ") + " |";
  const bodyLines = Array.from(tableEl.querySelectorAll("tbody tr")).map((tr) => {
    const cells = Array.from(tr.children).map((td) => serializeInline(td, true).trim());
    while (cells.length < colCount) cells.push("");
    return "| " + cells.slice(0, colCount).join(" | ") + " |";
  });
  return [headerLine, alignLine, ...bodyLines].join("\n");
}

export function serializeList(listEl, indent = "") {
  const ordered = listEl.tagName === "OL";
  const lines = [];
  let num = 1;
  for (const li of listEl.querySelectorAll(":scope > li")) {
    const cb = li.querySelector(':scope > input[type="checkbox"]');
    const prefix = ordered ? `${num++}. ` : cb ? `- [${cb.checked ? "x" : " "}] ` : "- ";
    const childIndent = indent + " ".repeat(prefix.length);
    let textPart = "";
    const extraBlocks = [];

    for (const child of li.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.tagName === "UL" || child.tagName === "OL") {
          extraBlocks.push(serializeList(child, childIndent));
        } else if (child.tagName === "TABLE") {
          const tbl = serializeTableElement(child);
          if (tbl) {
            extraBlocks.push("\n" + tbl.split("\n").map((l) => `${childIndent}${l}`).join("\n"));
          }
        } else if (child.tagName === "PRE") {
          const codeEl = child.querySelector("code");
          const langMatch = (codeEl?.className || "").match(/language-([\w-]+)/);
          const lang = langMatch ? langMatch[1] : "";
          const codeTxt = (codeEl ? codeEl.textContent : child.textContent).replace(/\n$/, "");
          const fence = codeTxt.includes("```") ? "````" : "```";
          const block = `${fence}${lang}\n${codeTxt}\n${fence}`;
          extraBlocks.push(block.split("\n").map((l) => `${childIndent}${l}`).join("\n"));
        } else if (child.tagName === "P") {
          textPart += serializeInline(child);
        } else {
          textPart += serializeInline(child);
        }
      } else {
        textPart += serializeInline(child);
      }
    }
    lines.push(`${indent}${prefix}${textPart.trim()}`);
    for (const extra of extraBlocks) {
      lines.push(extra);
    }
  }
  return lines.join("\n");
}

export function serializeTableFromBlockIdx(blockIdx, activeTableEl = null) {
  // Collect all chunks of this table across all pages
  const tables = Array.from(pagesStage.querySelectorAll(`table[data-block-idx="${blockIdx}"]`));
  if (tables.length === 0) return null;

  const headerSource = activeTableEl && tables.includes(activeTableEl) ? activeTableEl : tables[0];
  const firstTheadRow = headerSource.querySelector("thead tr");
  const headerCells = firstTheadRow ? Array.from(firstTheadRow.children) : [];
  const colCount = headerCells.length;
  if (colCount === 0) return null;

  const aligns = headerCells.map((th) => {
    const a = (th.getAttribute("align") || th.style.textAlign || "").toLowerCase();
    if (a === "center") return ":---:";
    if (a === "right") return "---:";
    return ":---";
  });

  const headerLine = "| " + headerCells.map((c) => serializeInline(c, true).trim()).join(" | ") + " |";
  const alignLine = "| " + aligns.join(" | ") + " |";

  const rowMap = new Map();
  let fallbackIdx = 0;
  for (const tbl of tables) {
    const bodyRows = tbl.querySelectorAll("tbody tr");
    for (const tr of bodyRows) {
      const parsedIdx = tr.dataset.rowIndex !== undefined ? Number(tr.dataset.rowIndex) : NaN;
      const rIdx = Number.isNaN(parsedIdx) ? fallbackIdx++ : parsedIdx;
      if (!rowMap.has(rIdx)) {
        const cells = Array.from(tr.children).map((td) => serializeInline(td, true).trim());
        while (cells.length < colCount) cells.push("");
        rowMap.set(rIdx, "| " + cells.slice(0, colCount).join(" | ") + " |");
      }
    }
  }

  const sortedRows = Array.from(rowMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map((e) => e[1]);

  return [headerLine, alignLine, ...sortedRows].join("\n") + "\n";
}

/**
 * Trailing newlines for a block rewritten as `body`. The block's own trailing newlines are
 * kept exactly (marked often leaves them to the following space token, so defaulting to
 * "\n" added one more blank line on every edit). An HTML block runs until a blank line, so
 * one is guaranteed when `body` is HTML and more content follows.
 */
export function blockTrailing(idx, body) {
  const origRaw = state.tokens[idx] ? state.tokens[idx].raw : "";
  let trailing = origRaw.match(/\n*$/)[0];
  if (body.trimStart().startsWith("<")) {
    const next = state.tokens[idx + 1];
    const following = trailing + (next && next.type === "space" ? next.raw.match(/^\n*/)[0] : "");
    const hasMore = state.tokens.slice(idx + 1).some((t) => t.type !== "space");
    const newlines = (following.match(/\n/g) || []).length;
    if (hasMore && newlines < 2) trailing += "\n".repeat(2 - newlines);
  }
  return trailing;
}

// ===== HTML tables (merged cells) =====
// Markdown has no merged cells: such tables stay HTML, one line per row and no blank line
// (a blank line would end the HTML block).

const TABLE_ATTRS = ["colspan", "rowspan", "align", "valign", "width"];

function attrsOf(el) {
  return TABLE_ATTRS.filter((a) => el.hasAttribute(a)).map((a) => ` ${a}="${escapeXml(el.getAttribute(a))}"`).join("");
}

function htmlRow(tr) {
  const cells = Array.from(tr.children).map((cell) => {
    const tag = cell.tagName.toLowerCase();
    return `<${tag}${attrsOf(cell)}>${Array.from(cell.childNodes).map(inlineToHtml).join("").trim()}</${tag}>`;
  });
  return `<tr>${cells.join("")}</tr>`;
}

function serializeHtmlTable(blockIdx) {
  const tables = Array.from(pagesStage.querySelectorAll(`table[data-block-idx="${blockIdx}"]`));
  if (!tables.length) return null;
  const [first] = tables;
  const lines = [`<table${attrsOf(first)}>`];
  const caption = first.querySelector(":scope > caption");
  if (caption) lines.push(`<caption>${Array.from(caption.childNodes).map(inlineToHtml).join("").trim()}</caption>`);
  const cols = Array.from(first.querySelectorAll(":scope > colgroup > col"));
  if (cols.length) lines.push(`<colgroup>${cols.map((c) => `<col${c.hasAttribute("span") ? ` span="${escapeXml(c.getAttribute("span"))}"` : ""}${attrsOf(c)}>`).join("")}</colgroup>`);
  const head = Array.from(first.querySelectorAll(":scope > thead > tr"));
  if (head.length) lines.push("<thead>", ...head.map(htmlRow), "</thead>");
  // A table split across pages repeats its header; body rows appear once, in order.
  const rows = tables.flatMap((t) => Array.from(t.querySelectorAll(":scope > tbody > tr, :scope > tfoot > tr"))).map(htmlRow);
  lines.push(...(head.length ? ["<tbody>", ...rows, "</tbody>"] : rows), "</table>");
  return lines.join("\n");
}

/** A table written as HTML in the source (it can have merged cells). */
export const isHtmlTable = (el) => !!el && el.tagName === "TABLE" && el.dataset.blockType === "html";

export function serializeBlockElement(blockEl) {
  const idx = Number(blockEl.dataset.blockIdx);
  const origRaw = state.tokens[idx] ? state.tokens[idx].raw : "";
  const trailingNl = origRaw.match(/\n*$/)[0];
  const tag = blockEl.tagName;

  if (isHtmlTable(blockEl)) {
    const body = serializeHtmlTable(idx);
    return body !== null ? `${body}${blockTrailing(idx, body)}` : origRaw;
  }

  if (tag === "TABLE") {
    const tblMd = serializeTableFromBlockIdx(idx, blockEl);
    return tblMd !== null ? tblMd.trimEnd() + trailingNl : origRaw;
  }

  if (/^H[1-6]$/.test(tag)) {
    const level = Number(tag[1]);
    const content = serializeInline(blockEl).trim();
    return `${"#".repeat(level)} ${content}${trailingNl}`;
  }

  if (tag === "P") {
    const imageBlock = imageBlockFromElement(blockEl);
    const align = paragraphAlign(blockEl);
    const body = imageBlock
      ? emitImageBlock(imageBlock)
      : align !== "left"
        ? serializeAlignedParagraph(blockEl, align)
        : serializeInline(blockEl).trim();
    return `${body}${blockTrailing(idx, body)}`;
  }

  if (tag === "BLOCKQUOTE") {
    const paragraphs = Array.from(blockEl.querySelectorAll(":scope > p"));
    const text =
      paragraphs.length > 0
        ? paragraphs.map((p) => serializeInline(p).trim()).join("\n\n")
        : serializeInline(blockEl).trim();
    const quoted = text
      .split("\n")
      .map((line) => (line.trim() ? `> ${line}` : ">"))
      .join("\n");
    return `${quoted}${trailingNl}`;
  }

  if (tag === "UL" || tag === "OL") {
    return `${serializeList(blockEl)}${trailingNl}`;
  }

  return origRaw;
}

// ===== Aligned paragraphs (image alignment) =====
// Markdown has no alignment syntax, so centered / right-aligned paragraphs are
// stored as a single-line HTML block: <p align="center"><img src="assets/…" alt="…"></p>
// GitHub and VS Code render the align attribute too.

export function paragraphAlign(blockEl) {
  const a = (blockEl.getAttribute("align") || "").toLowerCase();
  return a === "center" || a === "right" ? a : "left";
}

export function imageTagHtml(img) {
  return imageTag(imageFromElement(img));
}

const INLINE_HTML_TAGS = new Set(["STRONG", "B", "EM", "I", "DEL", "S", "CODE"]);

function inlineToHtml(node) {
  if (node.nodeType === Node.TEXT_NODE) return escapeXml(node.nodeValue || "").replace(/\r?\n/g, " ");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const tag = node.tagName;
  if (tag === "IMG") return imageTagHtml(node);
  if (tag === "BR") return "<br>";
  if (node.dataset && node.dataset.rawMath) return escapeXml(node.dataset.rawMath);
  const inner = Array.from(node.childNodes).map(inlineToHtml).join("");
  if (INLINE_HTML_TAGS.has(tag)) return `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`;
  if (tag === "A") return `<a href="${escapeXml(node.getAttribute("href") || "")}">${inner}</a>`;
  return inner;
}

/** Serialize a paragraph as one HTML line with the given alignment (must stay one line). */
export function serializeAlignedParagraph(blockEl, align) {
  const inner = Array.from(blockEl.childNodes).map(inlineToHtml).join("").trim();
  return `<p align="${align}">${inner}</p>`;
}
