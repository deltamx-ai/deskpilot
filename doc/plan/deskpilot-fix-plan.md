# DeskPilot 修復計劃

對應文件:`deskpilot-review.md`
日期:2026-12-01

## 前提與假設

- 審查只基於 README 與根目錄清單,**未讀原始碼**。下文提到的檔案路徑(如 `app.setup.ts`、`config/env.ts`)是根據 NestJS 慣例的推測,動手前需先對照實際結構。
- 程式碼片段是方向性的草稿,不是可直接貼上的最終實作。
- 技術棧假設:NestJS、PostgreSQL + pgvector、Drizzle、Redis + BullMQ、pnpm。

## 總覽

| 階段 | 主題 | 預估工時 | 風險 |
| --- | --- | --- | --- |
| P0 | 安全預設值(Swagger、throttler、helmet、CORS、body limit) | 0.5 天 | 低 |
| P1 | E2E 測試資料庫隔離 | 0.5 天 | 低 |
| P2 | README 與文件整理 | 0.5 天 | 無 |
| P3 | GitHub Actions CI | 0.5 天 | 低 |
| P4 | Dockerfile 與部署基線 | 1 天 | 中 |
| P5 | 認證演進(Refresh Token、JWT 加固、workspace 上下文) | 2 到 3 天 | 中高 |
| P6 | 雜項(驗證分工、LICENSE、帳號列舉決策) | 0.5 天 | 無 |

建議每個階段一個 PR,按順序合併。P0 到 P3 互相獨立,可以並行。P5 必須在 E2.2(Organization / Workspace)開始前完成設計決策。

---

## P0:安全預設值

### 目標

讓預設配置在生產環境下安全,而不是依賴部署者記得去關。

### 步驟

**1. Swagger 預設關閉,生產環境強制關閉**

在環境變數 schema(Zod)中:

```ts
SWAGGER_ENABLED: z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true'),
```

並在 schema 末尾加一條跨欄位規則:`NODE_ENV === 'production'` 且 `SWAGGER_ENABLED === true` 時啟動失敗,或直接覆蓋為 `false` 並打警告日誌。傾向「啟動失敗」,因為這是明確的錯誤配置。

同步更新 `.env.example`(`SWAGGER_ENABLED=true` 只在開發範例中保留)與 README。

**2. Rate limiting**

```ts
ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 100 }])
```

- 註冊 `ThrottlerGuard` 為全域 guard,**順序必須在 `AccessTokenGuard` 之前**,這樣未認證的請求也會被限流。
- 對 `login` 與 `register` 加更嚴格限制,例如每個 IP 每分鐘 5 次:`@Throttle({ default: { limit: 5, ttl: 60_000 } })`。
- 登入限流除 IP 外,考慮再按規範化後的 email 限流,防止分散式暴力破解單一帳號。
- 多實例部署時,throttler 的儲存需改用 Redis(專案已有 Redis),否則每個實例各自計數。
- `/health/*` 用 `@SkipThrottle()`。
- 如果前面有反向代理,設定 `trust proxy`,否則所有請求的 IP 會是代理的 IP。

**3. helmet、CORS、body limit**

在統一的 app setup 函數中(E2E 與正式啟動共用,避免測試環境與生產環境行為不一致):

```ts
app.use(helmet());
app.enableCors({
  origin: env.CORS_ORIGINS,   // 逗號分隔白名單,預設空陣列即不允許跨域
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
});
app.useBodyParser('json', { limit: '100kb' });
```

注意:Swagger 開啟時 helmet 預設的 CSP 可能讓文檔頁面無法載入,開發環境下可對 `/docs` 路徑放寬 CSP,不要為此整體關閉 helmet。

### 驗收標準

- `NODE_ENV=production` 且 `SWAGGER_ENABLED=true` 時,應用拒絕啟動
- 連續 6 次錯誤登入,第 6 次回 429
- 非白名單 Origin 的預檢請求不帶 CORS 允許標頭
- 超過 100kb 的請求體回 413
- 新增對應 E2E 測試

---

## P1:E2E 測試資料庫隔離

### 目標

測試絕不碰開發庫,且測試之間互不影響。

### 步驟

1. 新增 `DATABASE_URL_TEST`(或沿用同一連線但資料庫名固定為 `deskpilot_test`)。
2. Jest / Vitest 的 `globalSetup`:
   - 若 `deskpilot_test` 不存在則建立
   - 對它執行 `CREATE EXTENSION IF NOT EXISTS vector` 與全部 migration
3. **防呆**:測試啟動時檢查連線的資料庫名,若不以 `_test` 結尾,直接拋錯退出。這一條最重要,能防止設定錯誤時清空開發庫。
4. 每個測試檔案(或每個測試)之後 `TRUNCATE ... RESTART IDENTITY CASCADE` 相關表,或用交易回滾。表少時 truncate 最簡單。
5. 測試用的 Redis 使用獨立 DB 編號,或給 BullMQ 設定測試專用前綴。

### 驗收標準

- 在開發庫已有資料的情況下執行 `pnpm test:e2e`,開發庫資料不變
- 把 `DATABASE_URL_TEST` 故意指向開發庫,測試立即拒絕執行

---

## P2:README 與文件整理

### 步驟

1. **統一資料庫名**:全文使用同一個預設名,pgvector 驗證指令改為引用 `.env` 變數或同名資料庫。
2. **容器名不寫死**:改用 compose 服務名執行,例如 `podman compose exec postgres psql ...`(Docker 用戶替換為 `docker compose`),同時補上 Docker 等價指令。
3. **刪除「當前倉庫的本地 `.env`…」這類句子**。`.env.example` 才是對外的事實來源。
4. **決策類敘述搬家**:「沒有升級主版本」「本次沿用…」這類內容移到 `doc/design/decisions.md`,用「日期 / 決策 / 原因」的簡單格式。README 只留:是什麼、怎麼跑、怎麼測、目錄結構、文檔索引。
5. **依賴版本表**:要麼刪掉(以 `package.json` 與 lockfile 為準),要麼加一條 CI 檢查比對。避免 README 與實際版本漂移。

### 驗收標準

找一個沒看過專案的人(或一個乾淨的容器),只照 README 從 clone 到 `pnpm test` 通過,中途不需要問任何問題。

---

## P3:GitHub Actions CI

### 目標

每個 PR 自動跑 lint、typecheck、單元測試、E2E。

### 草稿

```yaml
name: ci
on:
  pull_request:
  push:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: pgvector/pgvector:<與 README 一致的 PG 主版本 tag>
        env:
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: deskpilot_test
        ports: ['5432:5432']
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 5s --health-timeout 5s --health-retries 10
      redis:
        image: redis:<與 README 一致的主版本>
        ports: ['6379:6379']
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 5s --health-timeout 5s --health-retries 10
    env:
      DATABASE_URL_TEST: postgres://postgres:postgres@localhost:5432/deskpilot_test
      REDIS_URL: redis://localhost:6379
      JWT_SECRET: ci-only-secret-at-least-32-characters-long
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc      # 或 package.json 的 engines
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm db:migrate
      - run: pnpm test:e2e
```

另外加一個獨立 job 跑 `pnpm audit --prod`(先設為不阻塞,觀察一段時間再決定是否阻塞),並開啟 Dependabot 或 Renovate。Action 版本號以當時最新的主版本為準,上面只是示意。

### 驗收標準

PR 頁面上出現必過的 check;故意提交一個 lint 錯誤,CI 會變紅。之後在分支保護規則裡把它設為必要檢查。

---

## P4:Dockerfile 與部署基線

### 步驟

1. 多階段 Dockerfile:`deps` → `build` → `runtime`。runtime 階段只含生產依賴與 `dist/`,使用非 root 使用者,不複製 `.env`。
2. API 與 worker 共用同一個映像,以不同的啟動命令區分(與現有進程分離的設計一致)。
3. 加 `.dockerignore`(`node_modules`、`.env*`、`doc/`、`test/`、`.git`)。
4. Migration 不要在應用啟動時自動執行。把它做成獨立的一次性步驟(部署流程中的 job),避免多實例同時遷移。
5. 加映像層面的 `HEALTHCHECK`,指向 liveness 端點。
6. 在 `doc/` 補一頁最小部署說明:必填環境變數、遷移順序、需要的 Postgres 擴展權限(`vector` 在託管資料庫上可能需要特定角色或在控制台啟用)。

### 驗收標準

`docker build` 成功;以非 root 運行;空資料庫上依序執行遷移、啟動 API 與 worker 後 readiness 回 200。

---

## P5:認證演進

這一階段改動最大,**先做設計決策,再寫程式**。

### 5.1 決策:workspace 上下文放在哪裡

兩個選項:

- **A. Token 內帶 workspace**:每次切換 workspace 要重新簽發 Token;Token 過期前,成員資格變更不會即時生效。
- **B. Token 只代表使用者,workspace 由請求帶入**(路徑參數 `/workspaces/:id/...` 或標頭),每個請求由 guard 查詢成員資格與角色。

建議 **B**。成員資格與角色的變更能即時生效,不需要處理 Token 失效問題,也不用重新簽發。代價是每個請求多一次成員資格查詢,可以用短 TTL 的 Redis 快取緩解,等到實測有瓶頸再加。

決定後把結論寫進 `doc/design/decisions.md`,E2.2 的設計就依此展開。

### 5.2 Refresh Token(不透明令牌 + 輪換)

資料表 `refresh_tokens`:

| 欄位 | 說明 |
| --- | --- |
| `id` | 主鍵 |
| `user_id` | 外鍵 |
| `family_id` | 同一次登入產生的令牌家族 |
| `token_hash` | 令牌的 SHA-256 雜湊,**不存明文** |
| `expires_at` | 例如 30 天 |
| `revoked_at` | 可為空 |
| `replaced_by` | 輪換後的新令牌 id |
| `created_at`、`user_agent`、`ip` | 審計用 |

流程:

- `login`:回傳 access token(15 分鐘)與 refresh token(隨機 32 位元組以上,以 HttpOnly + Secure + SameSite cookie 或回應體傳遞,視客戶端類型決定)
- `refresh`:驗證雜湊與未過期、未撤銷 → 簽發新的一對,舊令牌標記為已替換
- **重用偵測**:若一個已被替換的令牌再次出現,視為被盜,撤銷整個 `family_id`
- `logout`:撤銷當前 family
- 使用者被禁用或改密碼時:撤銷該使用者全部 family
- 定期清理過期記錄(BullMQ 已有,可加一個定時任務)

### 5.3 JWT 加固

- 驗證時**固定算法白名單**:`algorithms: ['HS256']`
- 簽發與驗證都帶 `iss`、`aud`,驗證時比對
- 加入 `jti`(為日後做撤銷或審計留口)
- 金鑰輪換:JWT header 帶 `kid`,設定支援「當前金鑰 + 舊金鑰列表」,驗證時按 `kid` 選金鑰。短期內不必實作,但設定結構現在就留好
- 確認 `JWT_SECRET` 長度檢查在 env schema 中(至少 32 字元)

### 5.4 驗收標準

- 單元測試涵蓋:輪換成功、重用偵測撤銷整個 family、過期、被撤銷、使用者被禁用後 refresh 失敗
- E2E:登入 → refresh → 舊 refresh token 再用 → 401 且新令牌也失效
- 以 `alg: none` 與錯誤 `aud` 偽造的 Token 被拒絕

---

## P6:雜項

1. **驗證分工**:在 `AGENTS.md` 寫明環境變數用 Zod,HTTP DTO 用 class-validator,不混用。
2. **帳號列舉**:有兩種做法,選一種並記入決策文件。
   - 維持現狀:註冊時明確提示郵箱已存在(體驗好,可被列舉,靠 P0 的限流緩解)
   - 改為不洩漏:一律回「已發送驗證郵件」,需要郵件驗證流程支撐。目前沒有郵件能力,建議先維持現狀。
3. **LICENSE 與 repo 資訊**:加 LICENSE(依專案意圖選擇),補 description 與 topics。
4. **Argon2id 參數**:在程式碼中明確指定 memory / time / parallelism 並記錄原因,不依賴函式庫預設值。

---

## 執行順序與合併策略

1. PR 1:P0(安全預設值)
2. PR 2:P1(測試隔離)
3. PR 3:P2(README)
4. PR 4:P3(CI)。此時 PR 1 到 3 的測試都能在 CI 中驗證,建議最先合併 PR 4 的骨架,之後的 PR 就自動受益
5. PR 5:P4(Dockerfile)
6. PR 6:P5.1 設計決策文件(純文檔),審視後再開 PR 7 實作 P5.2 與 P5.3
7. PR 8:P6

## 風險與回滾

- **Rate limiting 誤傷**:上線前在預發環境確認反向代理後的真實 IP 讀取正確(`trust proxy`),否則所有使用者共用一個計數器。限流參數放進環境變數,出問題可以不改程式碼就調整。
- **CORS 白名單過嚴**:前端網域變更時會被擋。把白名單放環境變數,並在 README 說明。
- **Refresh Token 遷移**:現有只有 access token 的客戶端不受影響(新端點是新增的);登入回應多了欄位,需確認客戶端容忍額外欄位。
- **資料庫遷移**:`refresh_tokens` 是新表,可直接回滾;不要和既有表的修改放在同一個遷移檔。

## 待確認事項(動手前)

1. 實際的目錄結構與檔名,與本文假設是否一致
2. 目前 E2E 實際連的是哪個資料庫
3. 預期的客戶端類型(瀏覽器 / 原生 / 服務端),決定 refresh token 用 cookie 還是回應體
4. 是否有反向代理,以及真實 IP 如何傳遞
5. 計劃的部署環境(自管 VM / 容器平台 / 託管服務),影響 P4 的細節
