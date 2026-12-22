import { mdInput, measureSandbox, pageCountBadge, pagesStage, previewPane, wordCount } from "../dom.js";
import { restorePinnedBlockBar } from "../editor/block-bar.js";
import { openInsertMenu } from "../editor/blocks.js";
import { refreshEmbed } from "../pdf/embed.js";
import { attachEditableHandlers } from "../editor/wysiwyg.js";
import { reflowWhenLoaded, resolveImages } from "./images.js";
import { preprocessBlockForRender } from "./markdown.js";
import { getWatermarkStyle } from "./theme.js";
import { state } from "../state.js";

export function resolveVars(template, ctx) {
  if (!template) return "";
  return template
    .replace(/\{title\}/gi, ctx.title)
    .replace(/\{date\}/gi, ctx.date)
    .replace(/\{page\}/gi, String(ctx.page))
    .replace(/\{pages\}/gi, String(ctx.pages))
    .replace(/\{watermark\}/gi, ctx.watermark);
}

export function createHeaderFooterEl(kind, ctx) {
  const isHdr = kind === "header";
  const show = isHdr ? state.settings.hdrShow : state.settings.ftrShow;
  const l = isHdr ? state.settings.hdrL : state.settings.ftrL;
  const c = isHdr ? state.settings.hdrC : state.settings.ftrC;
  const r = isHdr ? state.settings.hdrR : state.settings.ftrR;
  if (!show || (!l.trim() && !c.trim() && !r.trim())) return null;

  const bar = document.createElement("div");
  bar.className = `page-${kind}${state.settings.hfLine ? " has-divider" : ""}`;
  for (const [cls, val] of [
    ["hf-left", resolveVars(l, ctx)],
    ["hf-center", resolveVars(c, ctx)],
    ["hf-right", resolveVars(r, ctx)],
  ]) {
    const span = document.createElement("span");
    span.className = cls;
    span.textContent = val;
    bar.appendChild(span);
  }
  return bar;
}

export function createEmptyPage(wmStyle) {
  const page = document.createElement("div");
  page.className = `pdf-page theme-${state.settings.theme}`;

  const wm = document.createElement("div");
  wm.className = "page-watermark";
  Object.assign(wm.style, wmStyle);
  page.appendChild(wm);

  const body = document.createElement("div");
  body.className = "page-body md-body";
  page.appendChild(body);
  return { page, body };
}

export function measureContentHeight(container) {
  const children = container.children;
  if (children.length === 0) return 0;
  const firstRect = children[0].getBoundingClientRect();
  const lastRect = children[children.length - 1].getBoundingClientRect();
  const lastMarginBottom = parseFloat(getComputedStyle(children[children.length - 1]).marginBottom) || 0;
  return lastRect.bottom - firstRect.top + lastMarginBottom;
}

// ===== Render & Paginate =====
export function paginateAndRender() {
  const raw = mdInput.value;
  wordCount.textContent = `${raw.replace(/\s+/g, "").length} 字`;

  state.tokens = marked.lexer(raw);

  measureSandbox.innerHTML = "";
  const probePage = document.createElement("div");
  probePage.className = `pdf-page theme-${state.settings.theme}`;
  const dummyCtx = { title: "Title", date: "2026-01-01", page: 1, pages: 1, watermark: state.settings.wmText };
  const probeHdr = createHeaderFooterEl("header", dummyCtx);
  const probeFtr = createHeaderFooterEl("footer", dummyCtx);
  const probeBody = document.createElement("div");
  probeBody.className = "page-body md-body";
  if (probeHdr) probePage.appendChild(probeHdr);
  probePage.appendChild(probeBody);
  if (probeFtr) probePage.appendChild(probeFtr);
  measureSandbox.appendChild(probePage);

  const maxBodyHeight = probeBody.clientHeight - 2;
  const contentWidth = probeBody.clientWidth;

  const sourceHost = document.createElement("div");
  sourceHost.className = `md-body theme-${state.settings.theme}`;
  sourceHost.style.width = `${contentWidth}px`;
  measureSandbox.appendChild(sourceHost);

  // Images taller than one page body are shrunk to fit (see .md-body img in markdown.css)
  const imgMaxH = `${Math.floor(maxBodyHeight * 0.96)}px`;
  sourceHost.style.setProperty("--img-max-h", imgMaxH);
  pagesStage.style.setProperty("--img-max-h", imgMaxH);
  const pendingImages = [];

  // Render each non-space token with data-block-idx
  state.tokens.forEach((tok, idx) => {
    if (tok.type === "space") return;

    if (tok.type === "html" && /<!--\s*pagebreak\s*-->/i.test(tok.raw)) {
      const pb = document.createElement("div");
      pb.className = "manual-pagebreak";
      pb.dataset.blockIdx = String(idx);
      pb.dataset.blockType = "pagebreak";
      sourceHost.appendChild(pb);
      return;
    }

    const processed = preprocessBlockForRender(tok.raw, tok.type);
    const html = DOMPurify.sanitize(marked.parse(processed), {
      ADD_ATTR: ["disabled", "checked", "type", "class", "data-raw-math", "align"],
    });
    const temp = document.createElement("div");
    temp.innerHTML = html;
    pendingImages.push(...resolveImages(temp));
    const renderedEl = temp.firstElementChild;
    if (!renderedEl) return;

    renderedEl.dataset.blockIdx = String(idx);
    renderedEl.dataset.blockType = tok.type;

    if (tok.type === "code") {
      renderedEl.dataset.codeLang = tok.lang || "plaintext";
    }

    if (renderedEl.tagName === "TABLE") {
      const rows = renderedEl.querySelectorAll("tbody > tr, tfoot > tr");
      rows.forEach((tr, rIdx) => {
        tr.dataset.rowIndex = String(rIdx);
      });
    }

    sourceHost.appendChild(renderedEl);
  });

  // Style task lists & enable checkboxes when state.editMode is ON
  sourceHost.querySelectorAll('li > input[type="checkbox"]').forEach((cb) => {
    cb.disabled = !state.editMode;
    cb.parentElement.classList.add("task-item");
  });

  // Syntax highlighting
  if (state.settings.hljs && window.hljs) {
    sourceHost.querySelectorAll("pre code").forEach((block) => {
      hljs.highlightElement(block);
    });
  }

  const firstH1 = sourceHost.querySelector("h1");
  const docTitle = state.currentFileName || (firstH1 ? firstH1.textContent.trim() : "Document");

  // Optional TOC (read-only generated block)
  if (state.settings.toc) {
    const headings = sourceHost.querySelectorAll("h2, h3");
    if (headings.length > 0) {
      const tocBox = document.createElement("div");
      tocBox.className = "doc-toc";
      tocBox.dataset.generated = "true";
      const t = document.createElement("div");
      t.className = "doc-toc-title";
      t.textContent = "目錄";
      tocBox.appendChild(t);
      const ul = document.createElement("ul");
      headings.forEach((h, idx) => {
        h.id = `sec-${idx + 1}`;
        const li = document.createElement("li");
        li.className = h.tagName === "H3" ? "toc-h3" : "toc-h2";
        const a = document.createElement("a");
        a.href = `#${h.id}`;
        a.textContent = h.textContent;
        li.appendChild(a);
        ul.appendChild(li);
      });
      tocBox.appendChild(ul);
      if (firstH1 && firstH1.nextSibling) {
        sourceHost.insertBefore(tocBox, firstH1.nextSibling);
      } else {
        sourceHost.prepend(tocBox);
      }
    }
  }

  // Paginate blocks
  const wmStyle = getWatermarkStyle();
  const pagesData = [];
  probeBody.innerHTML = "";

  function commitCurrentPage() {
    pagesData.push(Array.from(probeBody.childNodes));
    probeBody.innerHTML = "";
  }

  const blocks = Array.from(sourceHost.children);
  for (let i = 0; i < blocks.length; i++) {
    const node = blocks[i];

    if (node.classList && node.classList.contains("manual-pagebreak")) {
      if (state.editMode) {
        const badge = document.createElement("div");
        badge.className = "manual-pagebreak-badge";
        badge.dataset.blockIdx = node.dataset.blockIdx;
        badge.dataset.blockType = "pagebreak";
        badge.innerHTML = "<span>─── 手動換頁（Page Break）───</span>";
        probeBody.appendChild(badge);
      }
      commitCurrentPage();
      continue;
    }

    if (node.tagName === "TABLE") {
      probeBody.appendChild(node);
      if (measureContentHeight(probeBody) <= maxBodyHeight) {
        continue;
      }
      probeBody.removeChild(node);

      const thead = node.querySelector("thead");
      const colgroup = node.querySelector(":scope > colgroup");
      const caption = node.querySelector(":scope > caption");
      // Rows joined by a merged cell stay on one page.
      const groups = [];
      let joined = 0;
      for (const row of node.querySelectorAll(":scope > tbody > tr, :scope > tfoot > tr")) {
        if (joined > 0) groups[groups.length - 1].push(row);
        else groups.push([row]);
        joined = Math.max(joined, ...Array.from(row.children, (c) => c.rowSpan || 1)) - 1;
      }

      function makeChunkTable() {
        const t = document.createElement("table");
        t.dataset.blockIdx = node.dataset.blockIdx;
        t.dataset.blockType = node.dataset.blockType;
        if (caption) t.appendChild(caption.cloneNode(true));
        if (colgroup) t.appendChild(colgroup.cloneNode(true));
        if (thead) t.appendChild(thead.cloneNode(true));
        const tb = document.createElement("tbody");
        t.appendChild(tb);
        return { t, tb };
      }

      let { t: chunkTable, tb: chunkBody } = makeChunkTable();
      probeBody.appendChild(chunkTable);

      for (const group of groups) {
        chunkBody.append(...group);
        if (measureContentHeight(probeBody) > maxBodyHeight) {
          group.forEach((row) => row.remove());
          if (chunkBody.children.length === 0) {
            probeBody.removeChild(chunkTable);
            if (probeBody.children.length > 0) commitCurrentPage();
          } else {
            commitCurrentPage();
          }
          ({ t: chunkTable, tb: chunkBody } = makeChunkTable());
          chunkBody.append(...group);
          probeBody.appendChild(chunkTable);
        }
      }
      continue;
    }

    probeBody.appendChild(node);
    if (measureContentHeight(probeBody) > maxBodyHeight && probeBody.children.length > 1) {
      probeBody.removeChild(node);
      commitCurrentPage();
      probeBody.appendChild(node);
    }

    if (/^H[1-4]$/.test(node.tagName) && i + 1 < blocks.length) {
      const nextPreview = blocks[i + 1].cloneNode(true);
      probeBody.appendChild(nextPreview);
      const overflows = measureContentHeight(probeBody) > maxBodyHeight;
      probeBody.removeChild(nextPreview);
      if (overflows && probeBody.children.length > 1) {
        probeBody.removeChild(node);
        commitCurrentPage();
        probeBody.appendChild(node);
      }
    }
  }

  if (probeBody.children.length > 0 || pagesData.length === 0) {
    commitCurrentPage();
  }

  // Assemble final pages
  const today = new Date().toISOString().slice(0, 10);
  const totalPages = pagesData.length;
  // Removing a focused block fires blur synchronously; sync.js ignores blur while this is set.
  state.rendering = true;
  try {
    pagesStage.innerHTML = "";
  } finally {
    state.rendering = false;
  }

  pagesData.forEach((nodes, idx) => {
    const ctx = {
      title: docTitle,
      date: today,
      page: idx + 1,
      pages: totalPages,
      watermark: state.settings.wmText.trim(),
    };
    const { page, body } = createEmptyPage(wmStyle);
    const hdr = createHeaderFooterEl("header", ctx);
    const ftr = createHeaderFooterEl("footer", ctx);
    if (hdr) page.insertBefore(hdr, body);
    nodes.forEach((n) => body.appendChild(n));
    if (ftr) page.appendChild(ftr);
    pagesStage.appendChild(page);
  });

  if (state.editMode) {
    attachEditableHandlers();
    const addBottomBtn = document.createElement("button");
    addBottomBtn.type = "button";
    addBottomBtn.className = "bottom-add-btn";
    addBottomBtn.textContent = "＋ 在文件末尾新增區塊（標題 / 表格 / 程式碼 / 清單）";
    addBottomBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openInsertMenu(-1, addBottomBtn.getBoundingClientRect());
    });
    pagesStage.appendChild(addBottomBtn);
  }

  refreshEmbed(raw);

  pageCountBadge.textContent = `共 ${totalPages} 頁`;
  fitPreviewZoom();
  restorePinnedBlockBar();
  reflowWhenLoaded(pendingImages, paginateAndRender);
  document.dispatchEvent(new CustomEvent("md:rendered"));
}

// ===== Zoom & Layout Helpers =====
export function fitPreviewZoom() {
  const firstPage = pagesStage.querySelector(".pdf-page");
  if (!firstPage) return;
  pagesStage.style.zoom = "1";
  const availW = previewPane.clientWidth - 40;
  const pageW = firstPage.offsetWidth;
  if (availW > 0 && pageW > availW) {
    const scale = Math.max(0.35, availW / pageW);
    pagesStage.style.zoom = String(scale.toFixed(3));
  }
}
