// Hidden source embedding for lossless PDF -> Markdown round trips.
//
// On print, the first page carries an invisible (transparent, 1px) text block
// holding the Markdown source + layout settings. Chrome / Edge keep transparent
// text in the PDF text layer, so re-opening the PDF here restores the exact
// source. Markers are alphanumeric only: tiny glyphs such as "_" do not survive.
import { pagesStage } from "../dom.js";
import { state } from "../state.js";

const BEGIN = "MDSRCBEGIN";
const END = "MDSRCEND";
const FORMAT_VERSION = 1;
// A4 page at 1px line height holds roughly 1M characters; stay well below it.
const MAX_EMBED_CHARS = 600000;

let generation = 0;

function bytesToBase64(bytes) {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipeThrough(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

function buildPayload(md) {
  return JSON.stringify({ v: FORMAT_VERSION, md, settings: state.settings });
}

/** Plain (uncompressed) encoding: synchronous, always available. */
export function encodePlain(md) {
  return `${BEGIN}P${bytesToBase64(new TextEncoder().encode(buildPayload(md)))}${END}`;
}

/** Deflate-compressed encoding (typically 3-5x smaller). */
export async function encodeCompressed(md) {
  if (typeof CompressionStream === "undefined") return encodePlain(md);
  const raw = new TextEncoder().encode(buildPayload(md));
  const packed = await pipeThrough(raw, new CompressionStream("deflate-raw"));
  return `${BEGIN}Z${bytesToBase64(packed)}${END}`;
}

/**
 * Find and decode an embedded source in text extracted from a PDF.
 * Returns { md, settings } or null.
 */
export async function decodeEmbedded(text) {
  const compact = text.replace(/\s+/g, "");
  const m = compact.match(new RegExp(`${BEGIN}([PZ])([A-Za-z0-9+/=]+?)${END}`));
  if (!m) return null;
  try {
    let bytes = base64ToBytes(m[2]);
    if (m[1] === "Z") {
      if (typeof DecompressionStream === "undefined") return null;
      bytes = await pipeThrough(bytes, new DecompressionStream("deflate-raw"));
    }
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof obj.md !== "string") return null;
    return { md: obj.md, settings: obj.settings && typeof obj.settings === "object" ? obj.settings : null };
  } catch {
    return null;
  }
}

/** Called after every render: (re)attach the hidden source block to page 1. */
export function refreshEmbed(md) {
  const gen = ++generation;
  pagesStage.querySelectorAll(".pdf-src-embed").forEach((n) => n.remove());
  if (!state.settings.embedSource) return;
  const firstPage = pagesStage.querySelector(".pdf-page");
  if (!firstPage) return;

  const plain = encodePlain(md);
  const box = document.createElement("div");
  box.className = "pdf-src-embed";
  box.setAttribute("aria-hidden", "true");
  box.textContent = plain.length <= MAX_EMBED_CHARS ? plain : "";
  firstPage.appendChild(box);

  // Swap in the smaller compressed form once it is ready; the plain form keeps
  // an immediate Ctrl+P correct in the meantime.
  encodeCompressed(md)
    .then((packed) => {
      if (gen !== generation) return;
      box.textContent = packed.length <= MAX_EMBED_CHARS ? packed : "";
    })
    .catch(() => {});
}
