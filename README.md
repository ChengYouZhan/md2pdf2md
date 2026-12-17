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
- **True WYSIWYG Pagination**: Live preview splits content into exact physical pages (`A4` / `Letter` / `A5`, Portrait / Landscape) with headers, footers, page numbers, and watermarks matching the exported PDF 1:1.
- **Customizable Vector Watermarks**:
  - Styles: Tiled diagonal repeat, centered large text, bottom-right stamp, or disabled.
  - Controls: Text, color, opacity, font size, rotation angle, and tile density.
- **Rich Header & Footer**:
  - Independent Left / Center / Right slots for both Header and Footer, with optional divider lines.
  - Built-in variables: `{title}`, `{date}`, `{page}`, `{pages}`, `{watermark}`.
- **5 Built-in Document Themes**:
  - Tech Blue, Classic Mono, Executive Emerald, Warm Editorial, and Dark Dev (with matching syntax highlighting).
- **GitHub Flavored Markdown (GFM)**:
  - Tables (auto-split across pages with repeated header), task-list checkboxes (`- [x]` / `- [ ]`), strikethrough, syntax highlighting (`highlight.js`, including `diff`), simple inline math/unit symbols, auto-generated Table of Contents (TOC), and manual page breaks (`<!-- pagebreak -->`).
- **Zero Build Step**: Single `index.html` file — open locally or host directly on GitHub Pages.

---

## Quick Usage

1. Open [https://chengyouzhan.github.io/md2pdf2md/](https://chengyouzhan.github.io/md2pdf2md/) (or double-click `index.html` locally).
2. Drag & drop a `.md` file onto the window, click **開啟 .md**, or edit directly on the left pane.
3. Adjust theme, watermark, margins, and header/footer in the **⚙ 設定** panel (settings auto-save in `localStorage`).
4. Click **匯出 PDF** → choose **Save as PDF** → enable **Background graphics** (背景圖形) → Save.
