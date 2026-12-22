# MD2PDF2MD — Offline WYSIWYG Markdown ⇄ Watermarked PDF

> Pure client-side static web app that converts Markdown (`.md`) to paginated, watermarked PDFs directly in your browser. Zero backend, zero uploads.

```diff
- Upload confidential docs to a random online converter?
+ Convert locally in your browser — zero uploads, zero leaks!
```

**Live Demo:** https://chengyouzhan.github.io/md2pdf2md/

---

## Features

- **100% Client-Side & Privacy-First**: Runs entirely inside Chrome / Edge. Your Markdown files never leave your machine.
- **Bidirectional WYSIWYG Editing (Preview ↔ Markdown)**:
  - Click directly on headings, paragraphs, blockquotes, list items, or checkboxes in the preview to edit and sync back to Markdown in real time.
  - **Interactive Table Editor**: Edit cells inline, navigate with `Tab`/`Enter`, add/remove rows & columns, and switch column alignment (even for tables split across pages).
  - **Interactive Code Blocks**: Switch language syntax highlighting or double-click to edit raw code inline.
  - **Block Controls & Insert Menu**: Hover any block to insert new blocks (headings, tables, code blocks, checklists, quotes, page breaks), reorder, duplicate, or delete — with full `Ctrl+Z` / `Ctrl+Y` Undo/Redo support.
- **Images & `.mdproject` Packages**:
  - Insert images by pasting (screenshots), dragging onto the preview or editor, or from the **🖼 圖片** insert-menu entry. Large photos are downscaled automatically.
  - **🖼 資源** opens the asset library (`assets/`): thumbnails with size and usage count; insert, locate, copy syntax, delete (removes references, undoable), add images, or clear unused ones. Drag a thumbnail onto the preview or editor to insert it.
  - Align images left / center / right from the block toolbar. Left is plain `![alt](assets/…)`; center / right are stored as `<p align="center"><img src="assets/…" alt="…"></p>`, which GitHub and VS Code also render.
  - **儲存專案** packs the Markdown, its images and the document settings (theme, watermark, header/footer…) into one `.mdproject` file to share or keep editing later; open it with **開啟** or drag & drop.
- **True WYSIWYG Pagination**: Live preview splits content into exact physical pages (`A4` / `Letter` / `A5`, Portrait / Landscape) with headers, footers, page numbers, and watermarks matching the exported PDF 1:1.
- **Customizable Vector Watermarks**:
  - Styles: Tiled diagonal repeat, centered large text, bottom-right stamp, or disabled.
  - Controls: Text, color, opacity, font size, rotation angle, and tile density.
- **PDF → Markdown Import**:
  - **Lossless round trip**: PDFs exported by this tool carry the Markdown source (plus theme / watermark / header settings) as invisible text on page 1. Opening such a PDF restores the exact source. Toggle in **⚙ 設定 → PDF 內嵌原始碼**.
  - **Best-effort for any other PDF**: text is extracted with `pdf.js`, and structure is inferred from font size, weight, indentation and alignment — headings, paragraphs (re-joined across lines and pages), bullet / numbered / nested lists, blockquotes, code blocks, simple tables, bold / italic / inline code and links. Headers, footers, page numbers and rotated watermarks are removed.
  - **Images** are cropped from the page and placed near their original position; images side by side stay side by side, and overlapping ones become one picture. Pages without text are imported as page images. Slide decks keep one slide per page.
  - **Tables with borders** are rebuilt from the lines drawn in the PDF, so columns, wrapped cells, and pictures inside cells land in the right place. Tables with merged cells are written as HTML (Markdown has no merged cells): their text can be edited in the preview, but rows and columns can only be changed in the source. Tables without borders are still guessed from text alignment.
  - A report lists what was recovered, what was dropped (icons, backgrounds, colors, fonts, exact layout) and what needs checking (tables, multi-column layouts).
- **Rich Header & Footer**:
  - Independent Left / Center / Right slots for both Header and Footer, with optional divider lines.
  - Built-in variables: `{title}`, `{date}`, `{page}`, `{pages}`, `{watermark}`.
- **5 Built-in Document Themes**:
  - Tech Blue, Classic Mono, Executive Emerald, Warm Editorial, and Dark Dev (with matching syntax highlighting).
- **GitHub Flavored Markdown (GFM)**:
  - Tables (auto-split across pages with repeated header), task-list checkboxes (`- [x]` / `- [ ]`), strikethrough, syntax highlighting (`highlight.js`, including `diff`), simple inline math/unit symbols, auto-generated Table of Contents (TOC), and manual page breaks (`<!-- pagebreak -->`).
- **Zero Build Step**: Plain HTML + CSS + native ES Modules — no bundler, host directly on GitHub Pages.

---

## Quick Usage

1. Open [https://chengyouzhan.github.io/md2pdf2md/](https://chengyouzhan.github.io/md2pdf2md/), or run it locally (see [Local Development](#local-development)).
2. Drag & drop a `.md` / `.mdproject` / `.pdf` file onto the window, click **開啟**, or edit directly on the left pane. Paste or drop images to insert them.
3. Adjust theme, watermark, margins, and header/footer in the **⚙ 設定** panel (settings auto-save in `localStorage`).
4. Click **匯出 PDF** → choose **Save as PDF** → enable **Background graphics** (背景圖形) → Save.

---

## Local Development

The app uses native ES Modules, which browsers refuse to load from `file://`. Double-clicking `index.html` no longer works — serve the folder over HTTP instead:

```bash
python -m http.server 8765
# then open http://localhost:8765/
```

(`npx serve` or any other static server works too.)

### Project Structure

```
index.html              Page markup; links css/ and loads js/main.js
css/                    Styles, split by area (base, themes, toolbar, layout, page, wysiwyg, markdown, print …)
js/
  main.js               Entry point: initializes modules and renders the sample doc
  config.js             Defaults, fonts, paper sizes, insert templates
  state.js              Shared mutable state + settings persistence (localStorage)
  dom.js                Cached DOM element references
  history.js            Undo / redo stack
  assets.js             In-memory image store (content-hashed paths, downscaling, blob URLs)
  sample.js             Built-in sample Markdown
  utils.js              Small helpers (escapeXml, hexToRgba)
  render/               Theme & watermark, Markdown pre-processing, pagination
  editor/               WYSIWYG editing: serializer, sync, block bar, tables, code blocks, insert menu
  pdf/                  PDF import: embed.js (hidden source), extract.js (pdf.js), tables.js (borders → cells), heuristics.js (layout → Markdown), import.js
  project/              .mdproject packing / unpacking
  ui/                   Settings panel, toolbar, file open / save / drag & drop, import report dialog
```

### `.mdproject` Format

A `.mdproject` file is a ZIP archive — rename it to `.zip` and extract to get plain Markdown plus an image folder that GitHub or VS Code render as-is:

```
manifest.json   {"format": "mdproject", "version": 1, "title", "modified", "settings": {…}, "assets": [...]}
document.md     Markdown; images referenced as assets/<sha256-prefix>.<ext>
assets/         PNG / JPEG / GIF / WebP / SVG files
```

- `manifest.json` also keeps each image's original file name (shown in the asset panel).
- Only images referenced by `document.md` are packed; images are named by content hash, so duplicates are stored once.
- When opening, only `document.md`, `manifest.json` and image files under `assets/` are read; size limits guard against zip bombs, and unknown settings are ignored.
- Opening a plain `.md` that references `assets/…` shows a dashed placeholder for each missing image; the link is kept.
- Images are kept in memory only — save the project before closing the tab.

Third-party libraries (`marked`, `DOMPurify`, `highlight.js`; `fflate` is loaded only when saving/opening a project and `pdf.js` only when a PDF is opened) come from jsDelivr with pinned versions.
