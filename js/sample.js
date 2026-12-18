export const SAMPLE_MD = `# MD2PDF2MD 雙向互動式 Markdown 範例

> **試試看直接點預覽畫面編輯！** 點擊任意文字、標題、表格儲存格或核取方塊即可修改並即時反哺回左側 Markdown；滑鼠移到區塊上可**新增區塊、加減表格行列、切換程式碼語言或上下移動**。

\`\`\`diff
- Upload confidential docs to a random online converter?
+ Convert locally in your browser — zero uploads, zero leaks!
\`\`\`

---

## 1. 文字樣式與行內元素

這是一段可直接點擊編輯的內文，支援 **粗體（Bold）**、*斜體（Italic）*、***粗斜體***、~~刪除線（Strikethrough）~~，以及行內程式碼 \`npm run build\` 與超連結 [Markdown Guide](https://www.markdownguide.org/)。反白文字還會彈出行內格式工具列！

也支援常見的數學與單位符號保留：容量 $\\ge 2\\text{GB}$、溫度範圍 $-20^\\circ\\text{C} \\sim 70^\\circ\\text{C}$、誤差 $\\pm 0.5\\%$、尺寸 $1920 \\times 1080$。

---

## 2. 互動式表格（點儲存格可改字、移入可加減行列）

| 編號 | 元件名稱 | 狀態 | 說明 |
| :---: | :--- | :---: | :--- |
| 1 | 所見即所得分頁 | 支援 | 預覽與 PDF 匯出完全一致，含頁首、頁尾與頁碼 |
| 2 | 互動表格編輯 | 支援 | 支援 \`Tab\` 切格、增刪行列與左／中／右對齊 |
| 3 | 程式碼高亮 | 支援 | 滑鼠移入程式碼可切換語言或直接編輯內容 |
| 4 | 滿版向量浮水印 | 支援 | SVG 渲染，每頁自動套用不失真 |

---

## 3. 清單與互動核取方塊（可直接勾選）

- [x] 點擊左側核取方塊，觀察左側 Markdown 的 \`[x]\` 即時同步
- [x] 調整佈景主題、頁首頁尾與滿版斜角浮水印
- [ ] 點擊預覽下方「+ 新增區塊」插入新表格或程式碼區塊
- [ ] 點擊右上角「匯出 PDF」→ 勾選「背景圖形」完成輸出

<!-- pagebreak -->

## 4. 程式碼區塊（移入右上角可切換語言／編輯）

\`\`\`bash
# 檢查版本並執行測試
python --version
./run_tests.sh --verbose --output ./report.log
\`\`\`

\`\`\`python
def summarize(scores: list[float]) -> dict[str, float]:
    """計算平均與最大值"""
    return {
        "avg": round(sum(scores) / len(scores), 2),
        "max": max(scores),
    }

print(summarize([92.5, 88.0, 96.5]))
\`\`\`

\`\`\`json
{
  "tool": "MD2PDF2MD",
  "mode": "WYSIWYG-Bidirectional",
  "watermark": "INTERNAL USE ONLY"
}
\`\`\`

---

## 5. 引用區塊與刪除標題

> **提示：** 可使用 \`Ctrl+Z\` / \`Ctrl+Y\`（或頂部 ↶ / ↷ 按鈕）復原與重做預覽中的編輯操作。

~~### 已停用章節範例（支援整行標題刪除線）~~
`;
