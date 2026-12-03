# DeskPilot 專案審查報告

- 審查對象:https://github.com/deltamx-ai/deskpilot
- 審查日期:2026-12-01
- 審查範圍:**僅限 README 與根目錄檔案清單**。審查時 GitHub 抓取遭限流,未能閱讀原始碼(`src/`、`docker-compose.yml`、`.env.example`、`package.json` 等)。以下結論不等同於程式碼審查。

---

## 總體評價

沒有結構性的大問題。以下做法值得肯定:

- 全域 `AccessTokenGuard` 預設拒絕,公開路由必須明確標註 `@Public()`
- 使用 Argon2id 雜湊密碼
- 啟動時以 Zod 驗證環境變數,缺少必填項即快速失敗
- Liveness 與 Readiness 分離,Readiness 檢查 PostgreSQL 與 Redis
- API 與 BullMQ worker 進程分離,消費者只在 worker 註冊
- 5xx 對外只回通用訊息,日誌不記錄請求體、密碼與 Token
- 資料庫層有 Email 唯一約束與規範化約束
- 有 `AGENTS.md`、單元測試與 E2E 測試

---

## 需要處理的問題

### 1. 安全預設值偏鬆

| 問題 | 說明 | 建議 |
| --- | --- | --- |
| Swagger 預設開啟 | `SWAGGER_ENABLED` 預設為 `true`,生產環境會暴露 `/api/v1/docs` 與 `/api/v1/docs-json` | 預設改為 `false`,或在 `NODE_ENV=production` 時強制關閉 |
| 未見 rate limiting | `/auth/login`、`/auth/register` 可被暴力破解或灌註冊 | 引入 `@nestjs/throttler`,對認證端點設置更嚴格的限制 |
| 未見 helmet / CORS / body size 限制 | README 未提及 | 在 `app.setup.ts` 中統一配置,並讓 E2E 共用 |

### 2. 認證機制僅達最小可用

- 只有 15 分鐘的 Access Token,沒有 Refresh Token、登出或撤銷機制
- 單一 HS256 密鑰,無密鑰輪換
- E2.1 階段可以接受,但在進入 E2.2(Organization / Workspace / Membership)之前,建議先決定 Token 是否攜帶 workspace 上下文,避免之後大範圍改動

### 3. README 內部不一致

- 預設資料庫名為 `deskpilot`,但 pgvector 驗證指令使用 `deskpilot_dev`
- 容器名 `deskpilot_postgres_1` 是 podman-compose 的命名;Docker Compose v2 為 `deskpilot-postgres-1`
- 「當前倉庫的本地 `.env` 已按現有開發資料卷配置」對其他協作者沒有意義,因為 `.env` 已被 gitignore

### 4. README 混入決策紀錄

「沒有升級主版本」「本次沿用該工程配置」等敘述屬於決策紀錄,建議移至 `doc/design/`,README 只保留可操作的內容。

### 5. 缺少 CI 與部署方案

- 根目錄沒有 `.github/`,但專案已有 lint、typecheck、單元測試與需要真實 PG/Redis 的 E2E,適合用 GitHub Actions 搭配 service containers 執行
- 沒有 Dockerfile,目前 compose 只負責依賴服務,部署方式尚無定義

### 6. 需要查證:E2E 測試的資料庫隔離

E2E 會連接真實 PostgreSQL。請確認使用的是獨立的測試資料庫,而不是開發庫,否則測試會污染開發資料,或被開發資料影響結果。

---

## 小問題

- 同時使用 `class-validator` 與 Zod 兩套驗證,建議在 `AGENTS.md` 明確分工:環境變數用 Zod,DTO 用 class-validator
- 註冊時回報「重複郵箱」會洩漏帳號是否存在,屬常見取捨,建議有意識地決定
- 缺少 LICENSE、repo description 與 topics
- README 列出的主要依賴版本(NestJS 12、TypeScript 6、pnpm 12 等)未能逐一核實,建議確認 lockfile 與 README 一致
- 本地開發綁定 Podman,README 可補充 Docker Compose 的等價指令

---

## 建議的處理順序

1. 關閉 Swagger 預設值,加入 throttler 與 helmet / CORS(小改動,收益最大)
2. 確認 E2E 使用獨立測試資料庫
3. 修正 README 的不一致之處,並把決策敘述移到 `doc/design/`
4. 加入 GitHub Actions CI
5. 在開始 E2.2 前,先設計 Token 與 workspace 上下文的關係,並評估 Refresh Token

---

## 後續建議的深入審查範圍

以下位置最容易出現實質問題,建議下一輪重點檢查:

- `src/auth/`:JWT 驗證細節(算法白名單、`iss` / `aud` 校驗、過期處理)、禁用用戶的檢查時機
- `src/security/`:Argon2id 參數設定
- `src/database/schema/`:索引、約束與外鍵
- `docker-compose.yml`、`.env.example`:預設密碼、埠綁定
- `test/`:資料清理與資料庫隔離方式
