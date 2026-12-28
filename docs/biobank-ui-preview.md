# 人體生物資料庫第一階段 UI 預覽

## 入口與範圍

正式新版及本機預覽共用七類導覽、詳細頁模板及醫研部頁首、頁尾、登入入口。正式新版使用目前已公開的單位介紹、統計、成員、公告和文件。簡報示意內容與預覽編輯器僅供本機驗收，正式環境不提供預覽端點，靜態建置排除展示資料。

- 本機入口：[人體生物資料庫首頁](http://127.0.0.1:8786/medresearch/biobank-demo.html)
- 部署後原網址 `unit.html?unit=biobank` 導向正式新版 `biobank.html`，`unit-about.html?unit=biobank` 導向新版介紹。舊錨點如 `#biobank-flow`、`#biobank-fees`、`#unit-documents` 仍定位至對應詳細頁。
- 本機開啟 `BIOBANK_UI_PREVIEW` 後，原網址導向簡報版。預覽頁尾「比對舊版版型」可回到既有單位長頁。其他單位沿用原有入口。

### 啟動本機預覽

在專案根目錄開啟 PowerShell，並使用已安裝 `requirements.txt` 的 `.venv`。以下指令建立專用測試目錄，測試帳號及內容修改寫入該目錄。

```powershell
$previewDirectory = Join-Path (Get-Location) ("work/biobank-preview-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $previewDirectory -Force | Out-Null
$env:DATA_DIRECTORY = $previewDirectory
$env:BIOBANK_UI_PREVIEW = '1'
& ./.venv/Scripts/python.exe -m tests.serve_management_fixture --port 8786 --biobank-documents-preview --state-directory $previewDirectory
```

服務啟動後可開啟上方首頁。驗收管理功能時，可透過[本機生物資料庫測試帳號入口](http://127.0.0.1:8786/medresearch/__fixture_login/biobank)進入既有管理中心。

## 附件對照

| 簡報頁碼 | 可操作預覽 | 待提供或確認 |
| --- | --- | --- |
| 1–10 | 七大分類、介紹、宗旨及目標、組織實線與監督虛線、成員分組、委員統計 | 本庫形象圖、核定組織原圖、正式人員分組與院外版委員名單 |
| 11–19 | 檢體分類表、資料卡片、各類收案長條圖及統計日期 | 生物資料總數、CDM、科部明細與總數口徑 |
| 20–28 | 雙軌七步審查、出庫與結案、保留原入庫流程、收費及申請文件目錄 | 剩餘檢體處置、入庫流程放置位置、正式收費 PDF、匯款說明及 Word 表單 |
| 29–35 | 權益卡片、參與及退出步驟、可收合問答、共用寄送資訊 | 正式退出或變更同意申請單 |
| 36–46 | 年度堆疊長條圖及對照表、出庫分布、年度收合、論文卡片、回饋紀錄合計、分類法規連結 | 研究計畫完整明細、書目及年度口徑 |
| 47–52 | 最新及歷史公告、年度和分類篩選、電話、信箱及地址 | 聯絡地點與服務時段的正式確認 |

上表為本機簡報預覽的對照。正式新版首頁依核准的 Word 首頁示意圖採用 2026-11-19 統計摘要與生庫聯絡資訊。各卡片使用「更多資訊」開啟詳細頁，最新消息沿用目前已公開的公告。詳細頁保留原已公開的歷史統計、原圖、既有費用表、入庫及出庫說明、研究成果摘要及公開 PDF。附件中的雙軌審查、年度細目、新費率及其他正式文件仍待確認。

既有部署首次啟動會備份狀態檔，再更新生庫的電話、信箱、地址及首頁統計預設值。部署後可繼續透過單位資料修改聯絡資訊，服務重啟會保留修改。

## 維護分工

「本庫資源」的檢體與資料內頁、歷年收案內頁共用首頁統計摘要與截止日期。詳細項目由生庫管理員在「單位資料 → 人體生物資料庫 → 編輯 → 本庫資源」新增、修改或移除。明細預設為草稿，只有勾選「在正式頁顯示這組明細」並儲存後，正式頁才會讀取。隔離示範可預覽草稿，個人型研究計畫範例使用序號。

「關於本庫」的兩個內頁可從預覽首頁的「更多資訊」進入。介紹頁門牌取自 01-1 附件的門牌照片區域，頁面到核心價值為止。組織圖與統計使用網頁元件，附件的委員會數字標為示意。示範與公開頁的主管及成員均讀取目前可公開的成員紀錄，並沿用既有委員名單 PDF。

生庫管理員在「單位成員」新增或編輯成員時，可選擇「主管及成員分組」。舊資料預設依職稱歸類，指定分組後依儲存值顯示。每組內的順序沿用「單位成員」儲存的順序。

- 既有「單位資料」維護完整介紹、宗旨、目標與聯絡資訊，已保存的異動會帶入新版預覽。
- 既有「消息與發布」以及「單位文件與表單」維護對外公告及附件，預覽讀取相同資料及發布狀態。成員基本資料與圖片或 PDF 上傳仍可由現有「單位成員」及「共用檔案庫」操作。
- 預覽模式在本庫「單位資料」編輯表單新增統計日期、登錄人次、檢體總數及 FAQ。問答可新增、編輯、移除與上下移。儲存沿用單位權限、版本檢查、歷史與稽核，數據與問答由首頁及詳細頁共用。
- 後續待擴充專頁形象圖與組織圖選用、人員分組、其他統計明細、流程與費用表、參與者內容、研究計畫與論文、回饋紀錄及法規編輯。正式 Word 上傳與發布需擴充現有檔案驗證及下載規則。

## 檔案

| 檔案 | 用途 |
| --- | --- |
| [biobank.html](../biobank.html)、[biobank-demo.js](../assets/js/biobank-demo.js)、[biobank-demo.css](../assets/css/biobank-demo.css) | 共用頁殼、16 個詳細頁、首頁與響應式元件 |
| [biobank-navigation.json](../data/biobank-navigation.json)、[biobank-demo.json](../data/biobank-demo.json)、[biobank_preview.py](../backend/biobank_preview.py) | 共用導覽、隔離展示資料、預覽欄位驗證 |
| [main.py](../backend/main.py)、[management.py](../backend/management.py) | 預覽開關、舊網址、資料端點、既有管理 API |
| [biobank-preview-editor.js](../assets/js/biobank-preview-editor.js)、[management.js](../assets/js/management.js)、[management-views.js](../assets/js/management-views.js) | 管理表單及欄位稽核標籤 |
| [search.js](../assets/js/search.js)、[build-site.mjs](../scripts/build-site.mjs)、[serve_management_fixture.py](../tests/serve_management_fixture.py) | 預覽搜尋、正式靜態包排除規則、隔離測試服務 |

## 實際驗證

- 瀏覽器逐頁檢查首頁與 16 個詳細頁於 1440、768、320px 均無整頁水平捲動。
- 鍵盤操作手機次選單、FAQ、PDF 預覽及關閉後的焦點回復。確認手機雙軌轉單欄、收費表可區內橫捲、年度圖表的明細表可展開。
- 確認舊網址可到收費及下載頁、九份公開文件顯示、既有 PDF 可由下載 API 取得、歷史公告年度篩選、全站搜尋結果可進入新版，以及醫研部首頁、共同研究室與人工智慧中心可載入。
- 隔離 API 驗證生物資料庫管理員可儲存統計與 FAQ，跨單位寫入被拒，錯誤數值及舊版本被拒，操作紀錄及歷史版本可讀。欄位儲存後預覽 API 讀到更新，測試完成後已恢復示意值。
- 以隔離管理中心的表單儲存示意值，確認首頁、資源詳細頁及 FAQ 同步顯示後，恢復原始內容。
- JSON、JavaScript、CSS 及靜態連結檢查通過。關閉預覽模式時，原網站入口導向正式新版，簡報預覽頁與展示資料端點回傳 404。
