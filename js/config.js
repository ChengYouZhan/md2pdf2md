export const STORAGE_KEY = "md2pdf_settings_v3";

export const DEFAULTS = {
  theme: "blue",
  font: "jhenghei",
  fontsize: 10.5,
  lh: 1.6,
  wmText: "INTERNAL USE ONLY",
  wmStyle: "tiled",
  wmColor: "#64748b",
  wmOpacity: 0.10,
  wmSize: 20,
  wmAngle: -28,
  wmDensity: "normal",
  paper: "A4",
  orient: "portrait",
  margin: "15mm",
  hdrShow: true,
  hdrL: "{title}",
  hdrC: "",
  hdrR: "{date}",
  ftrShow: true,
  ftrL: "{watermark}",
  ftrC: "",
  ftrR: "Page {page} / {pages}",
  hfLine: true,
  toc: false,
  hljs: true,
  embedSource: true,
};

export const FONT_MAP = {
  jhenghei: '"Microsoft JhengHei", "Segoe UI", "PingFang TC", "Noto Sans TC", sans-serif',
  serif: '"PMingLiU", "Noto Serif TC", "Songti TC", Georgia, serif',
  system: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif',
};

export const PAPER_DIM = {
  A4: { w: "210mm", h: "297mm" },
  Letter: { w: "216mm", h: "279mm" },
  A5: { w: "148mm", h: "210mm" },
};

export const CODE_LANGS = [
  "plaintext", "bash", "python", "javascript", "typescript",
  "json", "diff", "c", "cpp", "html", "css", "sql", "yaml", "markdown",
];

export const INSERT_TEMPLATES = {
  h1: "# 新大標題\n",
  h2: "## 新中標題\n",
  h3: "### 新小標題\n",
  p: "請在此輸入內文文字。\n",
  table: "| 欄位 1 | 欄位 2 | 欄位 3 |\n| :--- | :---: | :--- |\n| 內容 A | 內容 B | 內容 C |\n| 內容 D | 內容 E | 內容 F |\n",
  code: "```bash\n# 在此輸入指令或程式碼\necho \"Hello MD2PDF2MD\"\n```\n",
  checklist: "- [ ] 待辦項目 1\n- [ ] 待辦項目 2\n",
  quote: "> 請在此輸入引用或注意事項。\n",
  hr: "---\n",
  pagebreak: "<!-- pagebreak -->\n",
};
