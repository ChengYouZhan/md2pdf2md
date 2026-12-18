import { mdInput } from "./dom.js";
import { initBlockBar } from "./editor/block-bar.js";
import { initImageInsert } from "./editor/image-insert.js";
import { initImageResize } from "./editor/image-resize.js";
import { initInsertMenu } from "./editor/blocks.js";
import { initGapInsert } from "./editor/gap-insert.js";
import { initInlineBar } from "./editor/inline-bar.js";
import { initJumpFlash } from "./editor/jump.js";
import { pushHistory } from "./history.js";
import { SAMPLE_MD } from "./sample.js";
import { initAssetsPanel } from "./ui/assets-panel.js";
import { initFileIO } from "./ui/file-io.js";
import { initImportReport } from "./ui/import-report.js";
import { initPdfProgress } from "./ui/pdf-progress.js";
import { applyAll, initSettingsPanel, setDrawerOpen, syncInputsFromSettings } from "./ui/settings-panel.js";
import { initToolbar } from "./ui/toolbar.js";

// Entry point: wires up all modules and renders the initial document.
marked.setOptions({ gfm: true, breaks: false });

initJumpFlash();
initBlockBar();
initInsertMenu();
initGapInsert();
initImageInsert();
initImageResize();
initInlineBar();
initToolbar();
initSettingsPanel();
initFileIO();
initAssetsPanel();
initImportReport();
initPdfProgress();

// Init
if (window.innerWidth <= 768) {
  setDrawerOpen(false);
}
mdInput.value = SAMPLE_MD;
pushHistory(SAMPLE_MD);
syncInputsFromSettings();
applyAll();
