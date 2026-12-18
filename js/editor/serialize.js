import { pagesStage } from "../dom.js";
import { state } from "../state.js";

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

export function serializeBlockElement(blockEl) {
  const idx = Number(blockEl.dataset.blockIdx);
  const origRaw = state.tokens[idx] ? state.tokens[idx].raw : "";
  const trailingNl = origRaw.match(/\n+$/)?.[0] || "\n";
  const tag = blockEl.tagName;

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
    return `${serializeInline(blockEl).trim()}${trailingNl}`;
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
