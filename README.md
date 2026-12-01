# 醫學研究部多單位網站平台

2026-11-26 使用者已確認並授權提交、推送：組織架構依新版附件呈現，加入圖上單位連結、滑鼠拖曳及手機文字導覽；七個單位共用附件輪廓 SVG。純 HTML／SVG 整圖重建尚未完成，保留原圖以維持設計。完整檔案與驗證見 [架構圖修改說明](docs/organization-reference.md)。未部署正式站。

確認後已套用至一般入口：`content-page.html?page=department-about` 使用寬鬆單位卡片，`content-page.html?page=governance` 提供七個督導單位及共用介紹頁；全站導覽與搜尋同步。舊示範參數仍可瀏覽，但不再顯示示範標示。督導單位的摘要、介紹及主要任務可在管理中心授權編輯，操作見 [正式管理指南](docs/management-guide.md)。

正式網站採原生 HTML、CSS、JavaScript、JSON 與 FastAPI，透過院方 OAuth2 登入。公開網站、管理中心共用資料來源；正式管理資料儲存在伺服器私有目錄，不使用瀏覽器角色切換或 localStorage。

## 啟動與部署

1. 安裝 `requirements.txt`，複製 `.env.example` 為 `.env`，填入院方 Client、Callback、Session Secret 及 APP_BASE_URL。
2. 使用 `uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1` 啟動。
3. 開啟網站，從「院內人員登入」完成院方登入；登入成功返回原本瀏覽頁面；管理者可由頁首「管理中心」直接進入後台。
4. 依 [首次授權說明](docs/login-authorization.md) 確認經院方驗證的員工識別欄位，設定第一位系統管理員。
5. 管理員進入 `/admin`，使用「人員權限」指定員編、角色與單位。

正式環境使用 HTTPS；Docker 與既有反向代理的 `/medresearch/` 部署見 [部署文件](docs/docker-deployment.md)。只使用一個 worker、一個容器實例。Session 保存在記憶體，重啟後需重新登入。

## 管理功能

醫學研究部本部可作為單位管理員的獨立授權範圍，介紹及九位公開人員整合至既有部門介紹頁，不混入八個隸屬單位。操作及升級見 [本部整合說明](docs/department-integration.md)。本機確認後已獲授權提交、推送；未部署正式站。

- 單位管理員：管理自己被授權單位的介紹、服務、聯絡資訊、成員、消息、附件與歷史版本。
- 醫研部總管理員：跨單位內容管理、單位排序、首頁服務與推薦消息、網站資訊；新增／停用單位管理員。
- 系統管理員：包含以上全部功能，另可任命高階管理員及調整共用主色與版面寬度，不需要兼任其他角色。
- 每次 API 操作重新檢查伺服器授權；修改授權立即生效。禁止前端指定內容擁有者、跨單位寫入、高階角色越權與停用最後一位系統管理員。
- 內容支援草稿、發布、到期、下架、歷史檢視與回復；儲存有版本衝突檢查。
- 舊版瀏覽器消息可由「匯入舊消息」預覽並保存為伺服器草稿；正式編輯與發布全程寫入後端，不寫 localStorage。
- 工作台瀏覽摘要與「瀏覽統計」：近 7／30 日、單位範圍、每日趨勢、頁面／消息／文件下載排行；後端每日累計，管理者操作排除，單位角色只看授權單位。詳見 [統計口徑](docs/analytics.md)。
- PNG、JPEG、PDF 上傳上限 15 MB；未發布引用的檔案只有授權管理員能讀取。院內消息只透過登入後 API 提供。

操作與限制詳見 [正式管理指南](docs/management-guide.md) 及 [角色矩陣](docs/role-permission-matrix.md)。

操作紀錄支援「姓名（員編）」及舊紀錄相容；姓名僅讀取已設定的可信 OAuth 欄位，不影響授權。院方 unique_name 的值仍待確認，OIDC_NAME_CLAIM 範例預設留空。詳見 [本機修改與驗證紀錄](docs/audit-identity-review.md)。

單位成員可拖曳／上下移後儲存順序並同步前台；人員權限依單位與原有角色排序，兩頁均支援確認範圍後刪除。詳見 [成員與授權管理](docs/personnel-management.md)。

## 資料與備份

`data/` 是初始公開資料。`DATA_DIRECTORY` 預設 `var/`，私有 `state.json` 保存授權、內容覆寫、版本、稽核及附件索引；附件亦存於同目錄。Git 忽略此目錄，後端不提供目錄靜態存取。Docker 使用 `medresearch-data` 持久化資料卷。更新 Git 不會覆蓋管理中心的正式內容；備份與還原須涵蓋整個目錄／資料卷。

後端 `/data/*.json` 先過濾內部、草稿、待確認及封存資料，公開頁不會收到這些內容。首頁排除過期消息，推薦消息優先。所有單位使用 `unit.html?unit={id}`；AI 中心保留原本跨域整合主視覺。

`npm run build` 只產生公開靜態資源，不能作為正式管理系統；正式運作需啟動 FastAPI。正式管理網址為 `/admin`；舊 `/admin-demo/` 與其內頁以 HTTP 308 轉址至 `/admin`，網址列同步更新，不提供角色預覽。

## 驗證

人體生物資料庫：`unit.html?unit=biobank`。沿用單位共用版型，來源、附件、資料整合及實測紀錄見 [整合說明](docs/biobank-integration.md)。
九份辦法與表單已統一至「單位文件與表單」後台及單位文件下載區；原始 PDF 與舊入口保留，見 [文件整合紀錄](docs/biobank-documents-management.md)。
六份初始示範文件及 HTML 素材已移除；既有私有資料於更新啟動時備份並清理示範項目，保留已換成正式檔案的項目及歷史紀錄。
共用檔案庫一併列出九份原始匯入 PDF、原官網來源及目前對應文件，直接讀取既有檔案，不會重複上傳或建立副本。

- `python -m tests.check_backend`
- `python -m tests.check_biobank`
- `python -m tests.check_biobank_documents`
- `python -m tests.check_document_retirement`
- `python -m tests.check_imported_file_library`
- `python -m tests.check_personnel`
- `node tests/check_personnel_sort.mjs`
- `node tests/check_biobank_search.mjs`
- `python -m tests.check_oauth_login`
- `python -m tests.check_audit_identity`
- `node tests/check_audit_display.mjs`
- `python -m tests.check_portal`
- `python -m tests.check_management`
- `python -m tests.check_analytics`
- `python -m tests.check_documents`
- `python -m tests.check_resources`
- `node tests/check_resource_search.mjs`
- `python -m tests.check_docker_deployment`
- `python -m tests.check_compose_integration /path/to/server/docker-compose.yml`（需 Docker CLI 與實際主 Compose）
- `node scripts/check-navigation-search.mjs --static-only`

院方真實登入與正式伺服器部署必須在院方環境驗證。線上洽詢寄信仍未啟用；上傳未整合防毒服務；稽核為應用層紀錄，並非外部不可竄改保全。未確認院方資訊繼續標示待確認，不移除必要的來源說明。

本部九位個人介紹與論文成果管理：[操作、欄位限制與來源紀錄](docs/member-profiles.md)。

正式成員內容拆分已保留上線後資料，程式加入精確版本比對、完整私有狀態備份與不覆蓋規則，見 [正式資料拆分的升級說明](docs/confirmed-live-profile-repair.md)。

2026-11-25 本機更新：榮譽／專利拆分、研究成果年份排序、作者加粗及粗體／底線貼上，見 [操作與修改說明](docs/profile-research-editing.md)。使用者確認後已授權連同移除自動項目符號提交與推送。
