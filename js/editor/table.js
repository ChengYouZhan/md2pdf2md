import { serializeTableFromBlockIdx } from "./serialize.js";
import { commitTokensToMarkdown } from "./sync.js";
import { state } from "../state.js";

// ===== Table Structural Operations =====
export function parseTableToken(idx) {
  const tblMd = serializeTableFromBlockIdx(idx) || state.tokens[idx].raw;
  const lines = tblMd.trim().split("\n").filter((l) => l.trim().startsWith("|"));
  if (lines.length < 2) return null;
  const splitRow = (line) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split(/(?<!\\)\|/)
      .map((c) => c.trim());

  const header = splitRow(lines[0]);
  const aligns = splitRow(lines[1]);
  const rows = lines.slice(2).map(splitRow);
  return { header, aligns, rows };
}

export function rebuildTableMarkdown({ header, aligns, rows }) {
  const colCount = header.length;
  const pad = (arr, fill = "") => {
    const copy = arr.slice(0, colCount);
    while (copy.length < colCount) copy.push(fill);
    return copy;
  };
  const fmt = (arr) => "| " + arr.join(" | ") + " |";
  const lines = [fmt(pad(header)), fmt(pad(aligns, ":---")), ...rows.map((r) => fmt(pad(r)))];
  return lines.join("\n") + "\n";
}

export function modifyTable(blockIdx, action, param) {
  // Rows and columns of an HTML table cannot be changed safely around merged cells.
  if (state.tokens[blockIdx]?.type === "html") return;
  const data = parseTableToken(blockIdx);
  if (!data) return;

  const rIdx =
    state.activeTableCell && state.activeTableCell.blockIdx === blockIdx
      ? state.activeTableCell.rowIndex
      : data.rows.length - 1;
  const cIdx =
    state.activeTableCell && state.activeTableCell.blockIdx === blockIdx
      ? state.activeTableCell.colIndex
      : data.header.length - 1;

  if (action === "addRow") {
    const insertAt = rIdx >= 0 ? rIdx + 1 : data.rows.length;
    data.rows.splice(insertAt, 0, Array(data.header.length).fill(""));
  } else if (action === "delRow") {
    if (data.rows.length <= 1) return;
    const target = rIdx >= 0 && rIdx < data.rows.length ? rIdx : data.rows.length - 1;
    data.rows.splice(target, 1);
  } else if (action === "addCol") {
    const insertAt = cIdx >= 0 ? cIdx + 1 : data.header.length;
    data.header.splice(insertAt, 0, `欄位 ${data.header.length + 1}`);
    data.aligns.splice(insertAt, 0, ":---");
    data.rows.forEach((r) => r.splice(insertAt, 0, ""));
  } else if (action === "delCol") {
    if (data.header.length <= 1) return;
    const target = cIdx >= 0 && cIdx < data.header.length ? cIdx : data.header.length - 1;
    data.header.splice(target, 1);
    data.aligns.splice(target, 1);
    data.rows.forEach((r) => r.splice(target, 1));
  } else if (action === "align") {
    const target = cIdx >= 0 && cIdx < data.aligns.length ? cIdx : 0;
    data.aligns[target] = param === "center" ? ":---:" : param === "right" ? "---:" : ":---";
  }

  const trailingNl = state.tokens[blockIdx].raw.match(/\n+$/)?.[0] || "\n";
  state.tokens[blockIdx].raw = rebuildTableMarkdown(data).trimEnd() + trailingNl;
  commitTokensToMarkdown(true);
}
