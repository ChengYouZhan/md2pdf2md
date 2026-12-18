import { escapeXml } from "../utils.js";

// ===== Image block model =====
// An "image block" is a paragraph whose only content is one or more images.
// It is read from the Markdown source (or, for a block being edited, from the DOM)
// into a model and written back in one canonical form, so alignment and size
// changes never depend on the state of the rendered preview.
//
//   model = { align: "left" | "center" | "right",
//             images: [{ src, alt, title, width, height }] }   // width/height: "320" (px), "50%" or ""
//
// Canonical Markdown:
//   left, no size  -> ![alt](src "title")                      (plain Markdown)
//   otherwise      -> <p align="center"><img src alt width></p> (GitHub / VS Code honor align & width)

const MD_IMAGE_RE = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"([^"]*)")?\s*\)/g;
const SIZE_RE = /^(\d{1,4}(?:\.\d+)?)(px)?$|^(\d{1,3}(?:\.\d+)?)%$/i;

/** Normalize a user / attribute size to "320" (px) or "50%"; "" when empty or invalid. */
export function normalizeSize(value) {
  const v = String(value ?? "").trim();
  const m = v.match(SIZE_RE);
  if (!m) return "";
  if (m[3] !== undefined) return `${Math.round(Number(m[3]))}%`;
  return String(Math.round(Number(m[1])));
}

/** CSS length for a normalized size ("320" -> "320px"). */
export function sizeToCss(size) {
  if (!size) return "";
  return size.endsWith("%") ? size : `${size}px`;
}

function normAlign(a) {
  a = String(a || "").toLowerCase();
  return a === "center" || a === "right" ? a : "left";
}

/** Parse a block's Markdown source; null if it is not an image-only paragraph. */
export function parseImageBlockRaw(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;

  if (text.startsWith("<")) {
    const doc = new DOMParser().parseFromString(`<body>${text}</body>`, "text/html");
    const kids = Array.from(doc.body.childNodes).filter((n) => !(n.nodeType === 3 && !n.nodeValue.trim()));
    let container = doc.body;
    let align = "left";
    if (kids.length === 1 && kids[0].nodeName === "P") {
      container = kids[0];
      align = normAlign(container.getAttribute("align"));
    }
    const images = [];
    for (const n of container.childNodes) {
      if (n.nodeType === 3) {
        if (n.nodeValue.trim()) return null;
      } else if (n.nodeName === "IMG") {
        images.push({
          src: n.getAttribute("src") || "",
          alt: n.getAttribute("alt") || "",
          title: n.getAttribute("title") || "",
          width: normalizeSize(n.getAttribute("width")),
          height: normalizeSize(n.getAttribute("height")),
        });
      } else if (n.nodeName !== "BR") {
        return null;
      }
    }
    return images.length && images.every((i) => i.src) ? { align, images } : null;
  }

  const images = [];
  const rest = text.replace(MD_IMAGE_RE, (_, alt, src, title) => {
    images.push({ src, alt, title: title || "", width: "", height: "" });
    return "";
  });
  return images.length && !rest.trim() ? { align: "left", images } : null;
}

/** Read the model from a rendered (possibly edited) paragraph; null if not image-only. */
export function imageBlockFromElement(blockEl) {
  if (!blockEl || blockEl.tagName !== "P") return null;
  const images = [];
  for (const n of blockEl.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) {
      if (n.nodeValue.trim()) return null;
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      if (n.tagName === "IMG") images.push(imageFromElement(n));
      else if (n.tagName !== "BR") return null;
    }
  }
  if (!images.length || !images.every((i) => i.src)) return null;
  return { align: normAlign(blockEl.getAttribute("align")), images };
}

/** Image fields of a rendered <img>: project path (never the blob: URL) and user-set size. */
export function imageFromElement(img) {
  const missing = img.classList.contains("img-missing");
  return {
    src: img.dataset.asset || img.getAttribute("src") || "",
    alt: img.getAttribute("alt") || "",
    title: missing ? "" : img.getAttribute("title") || "",
    width: img.dataset.userWidth || "",
    height: img.dataset.userHeight || "",
  };
}

export function imageTag(image) {
  const title = image.title ? ` title="${escapeXml(image.title)}"` : "";
  const width = image.width ? ` width="${image.width}"` : "";
  const height = image.height ? ` height="${image.height}"` : "";
  return `<img src="${escapeXml(image.src)}" alt="${escapeXml(image.alt)}"${title}${width}${height}>`;
}

function imageMarkdownOf(image) {
  const alt = image.alt.replace(/[[\]]/g, "");
  const title = image.title ? ` "${image.title.replace(/"/g, "'")}"` : "";
  return `![${alt}](${image.src}${title})`;
}

/** Whether the block needs HTML (Markdown cannot express alignment or size). */
export function needsHtml(model) {
  return model.align !== "left" || model.images.some((i) => i.width || i.height);
}

/** Canonical source for the model, without trailing newlines. */
export function emitImageBlock(model) {
  if (!needsHtml(model)) return model.images.map(imageMarkdownOf).join("\n");
  const align = model.align !== "left" ? ` align="${model.align}"` : "";
  return `<p${align}>${model.images.map(imageTag).join(" ")}</p>`;
}
