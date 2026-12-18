import { FONT_MAP, PAPER_DIM } from "../config.js";
import { dynamicPageStyle, hljsThemeLink } from "../dom.js";
import { state } from "../state.js";
import { escapeXml, hexToRgba } from "../utils.js";

export function applyThemeAndPageVars() {
  const root = document.documentElement;
  document.body.className = `theme-${state.settings.theme}`;
  root.style.setProperty("--doc-font", FONT_MAP[state.settings.font] || FONT_MAP.jhenghei);
  root.style.setProperty("--doc-size", `${state.settings.fontsize}pt`);
  root.style.setProperty("--doc-lh", String(state.settings.lh));

  const dim = PAPER_DIM[state.settings.paper] || PAPER_DIM.A4;
  const isLand = state.settings.orient === "landscape";
  root.style.setProperty("--paper-w", isLand ? dim.h : dim.w);
  root.style.setProperty("--paper-h", isLand ? dim.w : dim.h);
  root.style.setProperty("--paper-margin", state.settings.margin);

  const hljsCss =
    state.settings.theme === "dark"
      ? "https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles/github-dark.min.css"
      : "https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles/github.min.css";
  if (hljsThemeLink.href !== hljsCss) {
    hljsThemeLink.href = hljsCss;
  }

  dynamicPageStyle.textContent = `
    @page {
      size: ${state.settings.paper} ${state.settings.orient};
      margin: 0;
    }
  `;
}

export function getWatermarkStyle() {
  const text = state.settings.wmText.trim();
  const style = state.settings.wmStyle;
  if (!text || style === "none") {
    return { backgroundImage: "none", backgroundRepeat: "no-repeat", backgroundPosition: "0 0", backgroundSize: "auto" };
  }

  const rgba = hexToRgba(state.settings.wmColor, state.settings.wmOpacity);
  const size = Number(state.settings.wmSize);
  const angle = Number(state.settings.wmAngle);
  const escaped = escapeXml(text);

  if (style === "center") {
    const centerSize = Math.max(28, size * 2.2);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100" viewBox="0 0 800 1100">` +
      `<text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" ` +
      `transform="rotate(${angle} 400 550)" ` +
      `font-family="Segoe UI, Arial, Microsoft JhengHei, sans-serif" ` +
      `font-size="${centerSize}" font-weight="700" fill="${rgba}">${escaped}</text></svg>`;
    return {
      backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
      backgroundRepeat: "no-repeat",
      backgroundPosition: "center center",
      backgroundSize: "contain",
    };
  }

  if (style === "corner") {
    const w = Math.max(260, text.length * size * 0.72 + 40);
    const h = size * 2.6;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="6" fill="none" stroke="${rgba}" stroke-width="2"/>` +
      `<text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" ` +
      `font-family="Segoe UI, Arial, Microsoft JhengHei, sans-serif" ` +
      `font-size="${size}" font-weight="700" fill="${rgba}">${escaped}</text></svg>`;
    return {
      backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
      backgroundRepeat: "no-repeat",
      backgroundPosition: "right 16px bottom 16px",
      backgroundSize: "auto",
    };
  }

  const densityScale =
    state.settings.wmDensity === "dense" ? 1.05 : state.settings.wmDensity === "loose" ? 1.65 : 1.3;
  const rad = (Math.abs(angle) * Math.PI) / 180;
  const estTextW = Math.max(120, text.length * size * 0.72);
  const estTextH = size * 1.35;
  const rotW = estTextW * Math.cos(rad) + estTextH * Math.sin(rad);
  const rotH = estTextW * Math.sin(rad) + estTextH * Math.cos(rad);
  const tileW = Math.round(Math.max(rotW + 48, 220) * densityScale);
  const tileH = Math.round(Math.max(rotH + 44, 140) * densityScale);
  const cx = Math.floor(tileW / 2);
  const cy = Math.floor(tileH / 2);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tileW}" height="${tileH}" viewBox="0 0 ${tileW} ${tileH}">` +
    `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle" ` +
    `transform="rotate(${angle} ${cx} ${cy})" ` +
    `font-family="Segoe UI, Arial, Microsoft JhengHei, sans-serif" ` +
    `font-size="${size}" font-weight="700" fill="${rgba}">${escaped}</text></svg>`;
  return {
    backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    backgroundRepeat: "repeat",
    backgroundPosition: "0 0",
    backgroundSize: "auto",
  };
}
