export function hexToRgba(hex, alpha) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.substring(0, 2), 16) || 100;
  const g = parseInt(clean.substring(2, 4), 16) || 116;
  const b = parseInt(clean.substring(4, 6), 16) || 139;
  return `rgba(${r},${g},${b},${alpha})`;
}

export function escapeXml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
