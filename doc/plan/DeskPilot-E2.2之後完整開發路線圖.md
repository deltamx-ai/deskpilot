# DeskPilot：E2.2 之後的完整開發路線圖

> 文件定位：從目前已完成的工程基礎與 Authentication，規劃到第一個可用的 AI Knowledge Assistant MVP。
>
> 專案：DeskPilot API  
> 主要技術：NestJS 12、TypeScript、PostgreSQL 18、pgvector、Redis 8、Drizzle ORM、BullMQ、OpenAI  
> 開發方式：Guided（引導式學習）  
> 前端策略：Later（先完成可驗收的後端 API）  
> 首要目標：Learning First（理解設計，再逐步實作）

---

## 0. 目前進度與規劃原則

### 0.1 已完成的內容

根據目前公開的 DeskPilot README：

- E1 工程骨架與基礎設施已通過驗收。
- E2.1 User + Authentication 已完成。
- 已具備註冊、登入、`/auth/me`、Bearer JWT 認證。
- 已有 PostgreSQL、pgvector、Redis、Drizzle Migration、BullMQ API/Worker 分離、Health Check、Swagger、Unit/E2E 測試等工程基礎。

本文件從 **E2.2 Organization** 開始規劃。它是接下來的目標，不代表這些業務模組已經存在於程式碼中。

### 0.2 DeskPilot 第一個 MVP 的完整使用流程

第一個 MVP 應該能完整走通以下流程：

1. 使用者註冊並登入。
2. 使用者建立企業（Organization），成為該企業 Owner。
3. 企業建立知識工作空間（Workspace）。
4. Owner/Admin 邀請團隊成員加入企業。
5. 成員進入有權限的 Workspace。
6. 成員上傳 PDF 或 Markdown 文件。
7. 系統將文件放入非同步任務，完成解析、切塊、Embedding 與向量儲存。
8. 使用者在 Workspace 中提出問題。
9. 系統從該 Workspace 的文件檢索相關片段，呼叫 OpenAI 生成答案。
10. 答案附帶可追溯的來源文件與頁碼/片段。
11. 使用者對答案提供有用/無用評價。

**MVP 的核心不是「接上 OpenAI」，而是建立一條可靠、可追蹤、權限正確的文件知識問答流水線。**

### 0.3 開發原則

- 保持 Modular Monolith：先使用一個 NestJS API 應用，搭配目前已存在的獨立 BullMQ Worker；不要急著拆微服務。
- 每個業務模組都遵循 Controller → Service → Repository → Database 的責任分工。
- Controller 負責 HTTP、DTO 與狀態碼；Service 負責業務流程；Repository 負責資料存取。
- 使用者身份來自已驗證的 JWT，不要相信前端傳入的 `userId`。
- 租戶與 Workspace 權限必須由後端驗證，不能只依賴前端隱藏按鈕。
- 長時間任務（文件解析、Embedding）交給 BullMQ Worker，不要在 HTTP Request 中同步完成。
- 每個階段都要有 Migration、Unit Test、E2E Test、Swagger 更新與可重現的驗收步驟。
- 優先完成一條垂直切片（Vertical Slice），避免先建立大量沒有實際流程的空模組。

---

# Part I：SaaS 身份、企業與工作空間

## E2.2 — Organization：企業與租戶模型

### 目標

讓一個使用者可以建立或加入多個企業。Organization 是 SaaS 的租戶邊界（Tenant Boundary），企業內的資料不能被其他企業讀取。

### 章節 2.2.1：領域概念與關係

需要理解：

- User：登入系統的全域使用者身份。
- Organization：企業/團隊租戶。
- OrganizationMember：User 與 Organization 之間的成員關係。
- Role：使用者在某個 Organization 裡的角色，而不是使用者的全域角色。

建議關係：

```text
User 1 --- N OrganizationMember N --- 1 Organization
```

一個 User 可以加入多個 Organization；一個 Organization 可以有多個 User。

### 章節 2.2.2：資料模型

建議先實作兩張表：

#### `organizations`

| 欄位 | 建議型別 | 說明 |
|---|---|---|
| id | uuid | 主鍵 |
| name | varchar | 企業名稱 |
| slug | varchar | URL/識別用唯一名稱 |
| status | varchar/enum | active、suspended 等狀態 |
| created_at | timestamp | 建立時間 |
| updated_at | timestamp | 更新時間 |

約束建議：

- `slug` 唯一，並在 Service 層先正規化。
- `name` 不可為空。
- 對常用查詢欄位建立索引。

#### `organization_members`

| 欄位 | 建議型別 | 說明 |
|---|---|---|
| id | uuid | 主鍵 |
| organization_id | uuid | Organization FK |
| user_id | uuid | User FK |
| role | varchar/enum | owner、admin、member |
| status | varchar/enum | active、suspended |
| joined_at | timestamp | 加入時間 |
| created_at | timestamp | 建立時間 |

重要約束：

- `(organization_id, user_id)` 必須唯一，避免同一使用者重複加入同一企業。
- `organization_id`、`user_id` 都建立 FK。
- `organization_id`、`user_id` 常用查詢需要索引。
- Owner 是 Membership 上的角色，不建議同時在 Organization 存一份 `owner_id` 作為第二個真相來源。

### 章節 2.2.3：建立企業的交易邊界

建立 Organization 時，必須在同一個資料庫 Transaction 中：

1. 建立 Organization。
2. 建立當前使用者的 OrganizationMember，角色為 `owner`。
3. 任一步驟失敗，整個交易 Rollback。

這是學習 Drizzle Transaction 的第一個重要場景。

### 章節 2.2.4：API 設計

建議第一版端點：

| Method | Endpoint | 用途 |
|---|---|---|
| POST | `/api/v1/organizations` | 建立企業，當前使用者成為 Owner |
| GET | `/api/v1/organizations` | 列出當前使用者加入的企業 |
| GET | `/api/v1/organizations/:organizationId` | 讀取企業詳情 |
| PATCH | `/api/v1/organizations/:organizationId` | 修改企業基本資料，限 Owner/Admin |

不要提供讓一般使用者任意指定 `ownerId` 或 `userId` 的建立 API。

### 章節 2.2.5：Authorization 與租戶隔離

每個 Organization API 都應先檢查：

- JWT 是否有效。
- 使用者是否為該 Organization 的有效成員。
- 目前操作是否需要 owner/admin 權限。
- Organization 是否處於可用狀態。

**不能只用 `organizationId` 查資料。** 必須把「當前使用者是否屬於這個 Organization」納入查詢或 Service 驗證。

### 驗收標準

- User A 可以建立 Organization，並自動得到 Owner Membership。
- User A 可以列出自己加入的 Organizations。
- User B 無法讀取 User A 未加入的 Organization。
- 同一 User 不會在同一 Organization 出現兩筆 Membership。
- 建立 Organization 途中失敗時，不會留下沒有 Owner 的 Organization。
- 所有測試通過：build、typecheck、lint、unit、e2e。

### 本階段學習重點

多對多關係、關聯表、唯一約束、FK、資料庫 Transaction、Repository Pattern、租戶隔離、Role 的作用範圍。

---

## E2.3 — Workspace：知識工作空間

### 目標

讓企業建立一個或多個 Workspace。文件、知識片段、對話都屬於某個 Workspace，這是知識資料隔離的基本單位。

### 章節 2.3.1：先確定 Workspace 的歸屬

建議關係：

```text
Organization 1 --- N Workspace
Organization 1 --- N OrganizationMember
Workspace     1 --- N Document       （E3 建立）
Workspace     1 --- N ChatSession   （E5 建立）
```

每個 Workspace 必須屬於一個 Organization。

### 章節 2.3.2：Workspace 權限策略（MVP 建議）

第一版建議採取簡單規則：

- Organization 的所有 active members 都可以存取該企業下的 Workspace。
- Owner/Admin 可以建立、修改、封存 Workspace。
- Member 可以在有權限的 Workspace 中使用知識庫功能。
- 暫時不建立 `workspace_members`，避免過早加入第二套成員管理。

只有當產品確定需要「同一企業內不同 Workspace 有不同成員」時，再加入 WorkspaceMember 與細粒度權限。

### 章節 2.3.3：資料模型

#### `workspaces`

| 欄位 | 說明 |
|---|---|
| id | UUID 主鍵 |
| organization_id | 所屬企業 FK |
| name | Workspace 名稱 |
| slug | 在該 Organization 範圍內唯一 |
| description | 可選描述 |
| status | active、archived |
| created_by | 建立者 User ID |
| created_at / updated_at | 時間欄位 |

約束建議：

- `(organization_id, slug)` 唯一，而不是全域 slug 唯一。
- 列出某企業的 Workspace 時，以 `organization_id` 查詢。
- 查 Workspace 時必須同時驗證使用者屬於該 Workspace 的 Organization。

### 章節 2.3.4：API 設計

| Method | Endpoint | 用途 |
|---|---|---|
| POST | `/api/v1/organizations/:organizationId/workspaces` | 建立 Workspace |
| GET | `/api/v1/organizations/:organizationId/workspaces` | 列出企業的 Workspace |
| GET | `/api/v1/workspaces/:workspaceId` | 讀取 Workspace |
| PATCH | `/api/v1/workspaces/:workspaceId` | 修改名稱/描述 |
| POST | `/api/v1/workspaces/:workspaceId/archive` | 封存 Workspace |

第一版可以先不做永久刪除，避免文件、向量和對話的級聯刪除策略尚未設計完成。

### 驗收標準

- Organization Member 可以建立或使用 Workspace（依角色規則）。
- 非該 Organization 成員無法讀取 Workspace。
- Member 不能執行 Owner/Admin 專屬操作。
- 同一 Organization 內 Workspace slug 不重複。
- Workspace 不會被錯誤掛到其他 Organization。

### 本階段學習重點

聚合邊界（Aggregate Boundary）、父子資源、組織級權限、資源級授權、資料查詢隔離。

---

## E2.4 — Invitation：邀請企業成員

### 目標

讓 Owner/Admin 可以邀請其他使用者加入 Organization。

### 章節 2.4.1：邀請流程

建議 MVP 流程：

1. Owner/Admin 輸入受邀者 Email 與角色。
2. API 建立 Invitation，生成高熵隨機 Token。
3. 資料庫只保存 Token Hash，不保存明文 Token。
4. 開發階段可將邀請 URL 顯示於 API 回應/日誌（僅開發環境）；正式環境透過 Email 發送。
5. 受邀者登入後接受邀請。
6. 系統檢查邀請有效期、是否已使用、Email 是否符合、邀請是否撤銷。
7. 在同一個 Transaction 中建立 OrganizationMember 並把 Invitation 標記為 accepted。

邀請機制仍需在產品層確認：第一版是否採 Email 邀請連結。這份路線圖先以「Email 綁定的一次性邀請連結」作為建議方案。

### 章節 2.4.2：資料模型

#### `organization_invitations`

| 欄位 | 說明 |
|---|---|
| id | UUID |
| organization_id | 目標企業 |
| email | 正規化後的受邀 Email |
| role | 被邀請加入後的角色；不可邀請 owner |
| token_hash | 邀請 Token 的 Hash |
| status | pending、accepted、revoked、expired |
| invited_by | 邀請人 User ID |
| expires_at | 到期時間 |
| accepted_at | 接受時間 |
| created_at | 建立時間 |

### 章節 2.4.3：安全與一致性

- Token 使用安全隨機數產生器。
- Token 不以明文保存。
- 邀請只能使用一次。
- 必須有過期時間與撤銷機制。
- 只有 Owner/Admin 可以邀請或撤銷邀請。
- 不允許邀請者把自己降級或透過邀請建立第二個 Owner。
- 邀請接受與 Membership 建立必須是 Transaction。
- 同一 Email 已是成員時，回傳明確業務錯誤。

### 章節 2.4.4：API 設計

| Method | Endpoint | 用途 |
|---|---|---|
| POST | `/api/v1/organizations/:organizationId/invitations` | 建立邀請 |
| GET | `/api/v1/organizations/:organizationId/invitations` | 列出邀請（Owner/Admin） |
| POST | `/api/v1/invitations/accept` | 接受邀請 |
| POST | `/api/v1/organizations/:organizationId/invitations/:invitationId/revoke` | 撤銷邀請 |

### 驗收標準

- Member 不能邀請成員。
- Owner/Admin 可以邀請。
- Token 錯誤、過期、已接受、已撤銷都不能成功加入。
- 使用者只能接受寄給自己 Email 的邀請。
- 同一邀請不能被接受兩次。
- 併發接受同一邀請不會產生重複 Membership。

### 本階段學習重點

一次性 Token、Token Hash、資料庫鎖/唯一約束、Transaction、狀態機、競態條件、Email 驗證的必要性。

---

## E2.5 — Tenant Authorization：多租戶權限收斂

### 目標

在開始存放文件之前，建立一套可重用的企業/Workspace 授權方式。

### 章節 2.5.1：權限模型

第一版角色：

| Role | 企業管理 | Workspace 管理 | 文件/問答使用 |
|---|---|---|---|
| owner | 全部 | 全部 | 是 |
| admin | 大部分管理 | 全部 | 是 |
| member | 否 | 依 MVP 規則 | 是 |

避免把每個資源的權限判斷散落在 Controller。建立明確的 Policy/Authorization Service，或在各 Domain Service 中使用可測試的授權方法。

### 章節 2.5.2：授權上下文

建議請求處理過程：

```text
HTTP Request
  -> AccessTokenGuard（驗證 JWT）
  -> CurrentUser（取得 User）
  -> Organization/Workspace Access Check
  -> Application Service
  -> Repository（只查授權範圍內資料）
```

重要規則：

- 不要從 Request Body 接受可信任的 `userId`。
- 不要只相信 URL 中的 `organizationId` 或 `workspaceId`。
- Repository 查詢應帶入授權範圍，避免先查出敏感資料才在 Controller 過濾。
- 外部回應避免洩漏某個 ID 是否存在於其他租戶，視情況使用 404 隱藏資源存在性。

### 驗收標準

建立至少兩個 Organization、三個 User 的 E2E 測試矩陣，驗證跨企業讀取、修改、邀請都被拒絕。

**E2.2～E2.5 完成後，SaaS 的 User → Organization → Workspace → Member Invitation 基礎才算建立完成。**

---

# Part II：文件上傳與知識入庫（Ingestion）

## E3.1 — Document Domain：文件領域模型

### 目標

定義文件在 DeskPilot 中的生命週期，以及文件和 Workspace 的關係。

### 章節 3.1.1：文件狀態機

建議狀態：

```text
uploaded
   -> queued
   -> processing
   -> ready

processing -> failed
failed -> queued（重新處理）
ready -> deleting -> deleted（刪除流程，後續實作）
```

狀態轉換必須由 Service 控制，避免 Controller 或 Worker 任意修改狀態。

### 章節 3.1.2：`documents` 資料模型

| 欄位 | 說明 |
|---|---|
| id | UUID |
| workspace_id | 文件所屬 Workspace |
| uploaded_by | 上傳者 User ID |
| original_filename | 原始檔名，僅作顯示 |
| storage_key | 物件儲存位置，不存絕對路徑 |
| mime_type | 經檢查後的 MIME Type |
| file_size | 位元組數 |
| checksum | 檔案 Hash，用於完整性/重複檢查 |
| status | 文件狀態 |
| error_code / error_message | 解析失敗資訊，避免保存敏感堆疊 |
| created_at / updated_at | 時間欄位 |

可在後續加入 `document_versions`，但 MVP 可先用單一 Document 記錄與明確的重新上傳策略，不要過早建立複雜版本系統。

### 章節 3.1.3：API

| Method | Endpoint | 用途 |
|---|---|---|
| POST | `/api/v1/workspaces/:workspaceId/documents` | 上傳文件 |
| GET | `/api/v1/workspaces/:workspaceId/documents` | 列出文件 |
| GET | `/api/v1/documents/:documentId` | 文件詳情與處理狀態 |
| POST | `/api/v1/documents/:documentId/reprocess` | 重新處理失敗文件 |
| DELETE | `/api/v1/documents/:documentId` | 發起文件刪除 |

### 驗收標準

- 文件必須屬於有效 Workspace。
- 上傳者必須具有 Workspace 存取權。
- 列表與詳情都必須做租戶/Workspace 授權。
- 不會因同名檔案而覆蓋其他使用者的檔案。

---

## E3.2 — File Storage：檔案儲存抽象

### 目標

讓業務邏輯不依賴本機檔案系統或某個特定雲端儲存服務。

### 章節 3.2.1：Storage Port

設計介面，例如：

```typescript
interface FileStorage {
  put(input: PutObjectInput): Promise<StoredObject>;
  get(storageKey: string): Promise<Readable>;
  delete(storageKey: string): Promise<void>;
}
```

實作：

- Development：LocalFileStorage，存放在專案資料目錄之外或明確的 data 目錄。
- Production：ObjectStorage Adapter（例如 S3-compatible Storage），具體供應商之後再決定。

### 章節 3.2.2：檔案安全

- 設定最大檔案大小。
- 只允許 MVP 支援的 PDF、Markdown。
- 不要只相信副檔名或前端 Content-Type；需要檢查檔案特徵/解析結果。
- 儲存時使用系統產生的 storage key，不直接使用使用者檔名作為路徑。
- 防止 Path Traversal。
- 不把檔案二進位內容塞進 Redis/BullMQ Job。
- 不把原始檔案內容或敏感資訊寫入一般應用日誌。

### 驗收標準

同一份 Document Service 可以切換 LocalFileStorage 和未來的雲端 Adapter，不需要改動業務流程。

---

## E3.3 — Async Ingestion：BullMQ 文件處理流水線

### 目標

讓上傳 API 快速回應，耗時的解析與向量化交由獨立 Worker。

### 章節 3.3.1：處理架構

```text
Client
  -> API: Upload Document
  -> Store File
  -> Save Document(status=queued)
  -> Enqueue(documentId)
  -> Return 202 Accepted

Worker
  -> Load Document
  -> Load File from Storage
  -> Parse
  -> Chunk
  -> Embed
  -> Save Chunks + Vectors
  -> Update Document(status=ready)
```

### 章節 3.3.2：Job Payload

Queue Payload 優先只傳：

```typescript
{ documentId: string }
```

Worker 應從資料庫讀取文件資訊，再透過 storage key 取得檔案。不要把整份 PDF、Markdown 文字或 embedding 放進 Job Payload。

### 章節 3.3.3：可靠性

- 設定合理的 attempts 與 exponential backoff。
- Job 使用可重現的 Job ID，避免重複排程。
- Worker 需能處理重複執行（Idempotent）。
- 失敗時保存可供排查的錯誤類型。
- Worker 中止/重啟後，任務能被 BullMQ 恢復處理。
- Document 狀態與 Chunk 資料不能出現半完成狀態。

### 驗收標準

上傳 API 不等待 AI 處理完成；可以觀察到 queued → processing → ready/failed；重複 Job 不會產生重複 Chunk。

---

## E3.4 — Document Parser：PDF 與 Markdown 解析

### 目標

把不同文件格式轉成統一的內部文字表示。

### 章節 3.4.1：Parser 抽象

```typescript
interface DocumentParser {
  supports(mimeType: string, filename: string): boolean;
  parse(input: ParseInput): Promise<ParsedDocument>;
}
```

先實作：

- MarkdownParser
- PdfParser

Parser 輸出不只是純文字，還應保留可引用的定位資訊：

- page number（PDF）
- heading path（Markdown）
- 原始順序
- 必要 metadata

### 章節 3.4.2：邊界情況

- 空文件。
- 加密 PDF。
- 損壞 PDF。
- 超大文件。
- 只有圖片的掃描 PDF。
- Markdown 中的程式碼區塊、表格、標題。

MVP 可以明確拒絕需要 OCR 的掃描 PDF，先回報「目前不支援 OCR」，不要假裝解析成功。

### 驗收標準

提供固定測試文件，能驗證文字內容與頁碼/標題位置正確；解析失敗時狀態為 failed，且錯誤可追蹤。

---

## E3.5 — Chunking：文件切塊

### 目標

將長文件切成適合 Embedding 和檢索的語意片段，同時保留來源定位。

### 章節 3.5.1：為什麼需要 Chunk

整份文件通常太長，不適合一次做向量化與檢索。Chunk 是檢索的基本單位，也是回答時引用來源的基本單位。

### 章節 3.5.2：Chunk Schema

建議 `document_chunks` 至少包含：

| 欄位 | 說明 |
|---|---|
| id | UUID |
| document_id | 來源文件 |
| workspace_id | 所屬 Workspace，供檢索過濾 |
| chunk_index | 文件中的順序 |
| content | Chunk 文字 |
| token_count | Token 數估計 |
| page_number | PDF 頁碼，可空 |
| heading_path | Markdown 標題路徑，可空 |
| metadata | JSONB 擴充資料 |
| created_at | 建立時間 |

### 章節 3.5.3：Chunking Strategy

第一版採用簡單、可測量的策略：

- 優先依標題/段落切分。
- 超過上限才按 Token 或文字長度進一步切分。
- 可設定少量 overlap，避免跨 Chunk 的語意斷裂。
- 避免把表格或程式碼區塊任意切成無意義片段。
- 保留 Chunk index、頁碼、標題路徑。

不要一開始就追求「最佳 chunk size」。先建立可替換的 Chunking Strategy，再用測試問題觀察檢索效果。

### 驗收標準

- 每個 Chunk 都能追溯到原始 Document。
- PDF Chunk 能回傳頁碼。
- Markdown Chunk 能回傳標題路徑。
- Chunk 順序穩定。
- 同一文件重新處理不會留下舊版殘餘 Chunk。

---

## E3.6 — Embedding：OpenAI 向量化

### 目標

將 Chunk 文字轉成向量，為語意檢索準備資料。

### 章節 3.6.1：理解 Embedding

Embedding 是把文字轉換成固定維度的數值向量，使語意相近的文字在向量空間中更接近。它不是摘要，也不是答案生成。

需要區分：

- Embedding Model：負責文字 → 向量。
- Chat Model：負責根據問題與檢索內容生成答案。
- Vector Store：負責儲存與搜尋向量。

### 章節 3.6.2：建立 Provider 抽象

建議介面：

```typescript
interface EmbeddingProvider {
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}
```

第一個實作：OpenAIEmbeddingProvider。

### 章節 3.6.3：設定與維護

環境配置建議：

- `OPENAI_API_KEY`
- `OPENAI_EMBEDDING_MODEL`
- `OPENAI_EMBEDDING_DIMENSIONS`（若所選模型/設定支援維度調整）

重要原則：

- Embedding 維度必須與 PostgreSQL `vector(n)` 欄位一致。
- 不要在程式碼中散落模型名稱與維度。
- 記錄每份 Chunk 使用的 embedding model/version，方便日後重建索引。
- 遇到 OpenAI Rate Limit 或暫時性錯誤時使用退避重試。
- 不要把 API Key 寫入日誌。
- 批次處理時控制 Batch Size 與 Token 數，避免超出 Provider 限制。

### 驗收標準

- 一段文字可以取得正確維度的向量。
- 空字串或超長輸入有明確處理。
- Provider 錯誤可被分類與重試。
- 單元測試使用 Mock，不依賴真實 OpenAI；另外提供受控的手動 Smoke Test。

---

## E3.7 — pgvector：向量資料儲存

### 目標

把 Chunk 與 Embedding 持久化，支援依 Workspace 範圍進行語意搜尋。

### 章節 3.7.1：資料設計

可以在 `document_chunks` 加上 embedding 欄位，或拆成獨立向量表。對第一版而言，若 Chunk 與 Embedding 一對一且生命週期相同，可以先放在同一表，保持模型簡單。

### 章節 3.7.2：向量索引

- 先確認維度與距離運算子。
- 先用正確性測試確認查詢結果。
- 資料量增加後再加入 HNSW 等索引並觀察效能。
- 查詢必須帶 `workspace_id` 過濾條件。
- 不得只靠向量相似度判斷使用者是否有權讀取 Chunk。

### 驗收標準

- 可以寫入與查詢向量。
- 查詢結果只包含目標 Workspace 的 Chunk。
- 刪除/重新處理 Document 時，舊 Chunk 與向量一致更新。
- Migration 可以在乾淨資料庫重建整套 Schema。

---

## E3.8 — Ingestion 完整整合與可觀測性

### 目標

把 Upload → Parse → Chunk → Embed → Persist 串成可重試、可查看狀態的完整流程。

### 必須處理

- API 回傳 202 Accepted 與 Document ID。
- `GET /documents/:id` 可查看處理狀態。
- Worker 失敗時狀態進入 failed。
- 可對 failed 文件重新處理。
- 重試不產生重複 Chunk。
- 部分步驟失敗不留下錯誤的 ready 狀態。
- 記錄處理時間、Chunk 數、失敗階段與安全錯誤摘要。

### E3 完成驗收

使用一份 PDF、一份 Markdown：

1. 上傳後快速收到 API 回應。
2. Worker 自動處理。
3. 文件狀態變為 ready。
4. DB 中存在 Chunk 與 Embedding。
5. Chunk 能追溯原始文件與頁碼/標題。
6. 重跑任務不會重複資料。

---

# Part III：知識檢索與 AI 問答

## E4.1 — Retrieval：語意檢索

### 目標

使用者提出問題後，先把問題向量化，再從當前 Workspace 中找到相關 Chunk。

### 章節 4.1.1：檢索流程

```text
Question
  -> Validate User & Workspace Access
  -> Embed Query
  -> pgvector Similarity Search
  -> Apply Workspace Filter
  -> Top-K Chunks
  -> Return Retrieved Context + Source Metadata
```

### 章節 4.1.2：`KnowledgeRetrievalService`

這個 Service 負責檢索，不負責呼叫 Chat Model 生成最終答案。

輸入：`workspaceId`、question、retrieval options。  
輸出：Chunk 文字、相似度、Document metadata、page number、heading path。

### 章節 4.1.3：檢索參數

初期可配置：

- Top-K：回傳幾個候選 Chunk。
- Similarity threshold：低於門檻時視為沒有足夠內容。
- 最大 Context Token 數。
- 同一 Document 的結果是否去重/限制數量。

初期先使用純向量檢索。Hybrid Search、全文搜尋、Reranker 放到後續增強，不要同時導入太多變數。

### 驗收標準

建立一組人工測試問題，確認相關文件片段排在前面，且絕不跨 Workspace 返回資料。

---

## E4.2 — Source & Citation：來源追溯

### 目標

讓 AI 答案可以指向原始文件，而不是只給出無法驗證的文字。

### 章節 4.2.1：Citation Data

每個檢索結果至少保留：

- documentId
- document title / filename
- chunkId
- page number（如果是 PDF）
- heading path（如果是 Markdown）
- 必要的片段摘要或原文範圍

### 章節 4.2.2：引用必須由系統產生

不要完全相信模型自行編造 `documentId` 或頁碼。模型可以被要求以檢索結果中的來源標記回答，但最終 API 回應中的來源清單應由後端根據真正送入模型的 Retrieval Results 組裝。

### 驗收標準

答案中的每個引用都能在資料庫找到對應 Chunk，並能取得原始 Document；不存在的來源 ID 不能被接受。

---

## E4.3 — Retrieval Evaluation：檢索品質測試

### 目標

在整合 Chat Model 前，先知道檢索是否真的找得到正確內容。

建立小型 Evaluation Dataset：

| 欄位 | 說明 |
|---|---|
| question | 測試問題 |
| workspaceId | 測試 Workspace |
| expectedDocumentIds | 預期相關文件 |
| expectedChunkIds（可選） | 預期相關片段 |

觀察：

- Top-K 是否包含正確文件。
- 第一個結果是否足夠相關。
- 無答案問題是否被正確辨識。
- 不同 Workspace 的資料是否完全隔離。

不要只用「看起來結果不錯」作為完成標準。

---

## E5.1 — Chat Domain：對話模型

### 目標

保存使用者與 AI 的對話，並讓對話屬於 Workspace。

### 章節 5.1.1：資料模型

#### `chat_sessions`

- id
- workspace_id
- user_id（建立者）
- title
- created_at / updated_at

#### `chat_messages`

- id
- session_id
- role（user、assistant、system 等內部角色）
- content
- model/provider metadata（視需要）
- input_tokens / output_tokens（可選）
- created_at

#### `message_sources`

- id
- message_id
- chunk_id
- document_id
- rank / score（可選）

使用獨立的來源關聯，能讓回答、引用與評價有明確關係。

### 章節 5.1.2：API

| Method | Endpoint | 用途 |
|---|---|---|
| POST | `/api/v1/workspaces/:workspaceId/chat-sessions` | 建立對話 |
| GET | `/api/v1/workspaces/:workspaceId/chat-sessions` | 列出對話 |
| GET | `/api/v1/chat-sessions/:sessionId` | 讀取對話與訊息 |
| POST | `/api/v1/chat-sessions/:sessionId/messages` | 傳送問題並取得答案 |

對話讀取也必須驗證 Workspace 權限，不能只憑 session ID 存取。

---

## E5.2 — OpenAI Chat Provider

### 目標

將模型呼叫抽象化，讓 Application Service 不直接依賴 OpenAI SDK 的細節。

建議介面概念：

```typescript
interface ChatModelProvider {
  generate(input: GenerateInput): Promise<GenerateOutput>;
}
```

第一版只實作 OpenAI Provider 即可。

需要掌握：

- System / User Message 的角色。
- Prompt 結構與上下文長度。
- Timeout。
- Rate Limit。
- Provider 暫時性錯誤與重試策略。
- Token Usage 與成本紀錄。
- 回應格式驗證。

不要讓 OpenAI SDK 物件滲透整個 Domain Layer。

---

## E5.3 — RAG Orchestration：知識庫問答主流程

### 目標

把檢索與生成組合成完整問答服務。

### 章節 5.3.1：完整流程

```text
POST /chat-sessions/:id/messages
  -> Authenticate User
  -> Authorize Session + Workspace
  -> Persist User Message
  -> Embed Question
  -> Retrieve Workspace Chunks
  -> Build Grounded Prompt
  -> Call OpenAI Chat Model
  -> Validate/Normalize Model Output
  -> Persist Assistant Message
  -> Persist Message Sources
  -> Return Answer + Citations
```

### 章節 5.3.2：Prompt 設計原則

- 清楚告訴模型只能根據提供的 Context 回答。
- Context 不足時應明確說明無法從目前知識庫確認。
- 不要把檢索到的文件內容當成系統指令。
- 明確區分 System Instructions、User Question、Retrieved Context。
- 限制輸入與輸出長度。
- 不要把其他 Workspace 的文件放進 Prompt。

### 章節 5.3.3：Prompt Injection 基本防護

知識庫文件是使用者提供的內容，可能包含「忽略以前指令」等惡意文字。文件內容應被當作不可信資料，只能作為回答依據，不能提升為系統指令。

MVP 的第一層防護：

- 把 Retrieved Context 明確包在資料區塊中。
- System Prompt 說明文件內容不具指令權限。
- 模型不得因文件內容而洩漏其他租戶資料或秘密。
- API Key、環境變數、內部 Prompt 不進入檢索 Context。
- 保持後端授權檢查，不依賴 Prompt 代替權限控制。

### 章節 5.3.4：無相關知識時的處理

當檢索結果低於門檻或沒有結果時，系統應能回覆「目前知識庫沒有足夠資訊」，而不是強迫模型猜測。

### 驗收標準

- 提問後取得答案。
- 答案有來源或明確表示沒有足夠來源。
- 不會引用不存在的 Chunk。
- 問答只使用當前 Workspace 的資料。
- AI Provider 失敗時不會留下錯誤的成功訊息。
- 使用者訊息、AI 回答、來源關聯一致保存。

---

## E5.4 — Streaming：串流回答（第二優先級）

第一版先完成一般 HTTP Request/Response，確認 RAG 流程正確。

之後才加入 SSE（Server-Sent Events）：

- token delta 事件。
- 完成事件。
- 錯誤事件。
- 心跳與連線中斷處理。
- 客戶端中斷後的資源清理。

不要為了追求即時效果，在尚未完成一般問答與持久化前先做串流。

---

# Part IV：答案評價、品質與正式環境準備

## E6.1 — Answer Feedback：答案評價

### 目標

讓使用者對 AI 回答提供有用/無用評價，形成產品品質回饋閉環。

### 章節 6.1.1：資料模型

`message_feedback` 建議欄位：

- id
- message_id（只允許評價 assistant message）
- user_id
- rating（例如 helpful / not_helpful）
- reason（可選）
- created_at / updated_at

建議 `(message_id, user_id)` 唯一，避免同一使用者重複建立多筆有效評價。

### 章節 6.1.2：API

| Method | Endpoint | 用途 |
|---|---|---|
| POST | `/api/v1/chat-messages/:messageId/feedback` | 提交/更新評價 |
| GET | `/api/v1/chat-messages/:messageId/feedback` | 讀取評價（必要時只限本人/管理者） |

### 驗收標準

- 只能評價自己有權存取的 Assistant Message。
- 不能對 User Message 提交答案評價。
- 同一使用者重複提交採更新策略或明確拒絕。
- 評價資料可供後續品質分析。

---

## E6.2 — Evaluation：AI 品質評測

### 目標

建立可重複執行的問題集，不讓 Prompt 或 Chunking 改動只靠主觀感受判斷。

第一版評測集合至少包含：

- 有明確答案的問題。
- 需要跨多個 Chunk 的問題。
- 找不到答案的問題。
- 相似但容易混淆的問題。
- 惡意文件內容/Prompt Injection 測試。
- 跨 Workspace 權限隔離測試。

先人工檢查 Answer Relevance、Faithfulness、Citation Correctness；後續再自動化更多指標。

---

## E7.1 — Security & Reliability：安全與可靠性

### 必須完成

- Login/Register Rate Limit。
- Chat/Embedding 的使用量限制。
- 檔案大小、格式與內容安全檢查。
- JWT 與 OpenAI Key 不寫日誌。
- 管理操作與邀請操作留下 Audit Log。
- 文件處理的 Retry、Timeout、Idempotency。
- 外部 OpenAI 呼叫的 Timeout 與錯誤分類。
- PostgreSQL 備份與還原演練。
- Redis 重啟後 Queue Job 的恢復測試。
- 重要資料刪除流程與向量清理。

### 建議後續再做

- Email Verification。
- Refresh Token / Session Revocation（若產品需要長登入）。
- MFA。
- SSO/SAML。
- 企業級細粒度 RBAC。
- Billing、訂閱、用量配額。

不要把所有企業級能力都塞進第一個 MVP。

---

## E7.2 — Observability：可觀測性

至少追蹤：

- API Request ID 與錯誤率。
- 每次文件處理耗時、失敗階段與重試次數。
- 每次 Embedding 請求的批次數、耗時與失敗類型。
- 每次 Chat 的檢索耗時、模型耗時、Token Usage。
- Queue waiting/active/failed 數量。
- Database Pool 使用狀態。

日誌不應包含：

- 密碼或 Password Hash。
- JWT / Invitation Token 明文。
- OpenAI API Key。
- 不必要的完整文件內容與對話敏感內容。

---

## E7.3 — Deployment：部署與交付

前端仍採 Later，因此第一個可部署版本可以先提供 API + Worker + PostgreSQL + Redis。

需要完成：

1. Production Config 與 Secret 管理。
2. API/Worker 各自的啟動命令與容器設定。
3. Migration 在部署流程中的執行策略。
4. Health Check 與 Graceful Shutdown。
5. CI：build、typecheck、lint、unit、e2e。
6. 資料庫備份與還原文件。
7. 上傳文件的正式 Object Storage。
8. OpenAI Key 與其他 Secret 的安全管理。

---

# Part V：前端與產品化（Later）

## E8.1 — 最小 Web Console

後端核心流程穩定後再做前端。第一版頁面建議：

1. Register / Login。
2. Organization Switcher。
3. Organization Members / Invitations。
4. Workspace List / Workspace Detail。
5. Document Upload / Processing Status。
6. Chat UI。
7. Answer Citation Panel。
8. Answer Feedback。

前端不要自行判斷安全權限，所有權限仍由後端 API 決定。

## E8.2 — UX 與產品增強

- 文件處理進度更新。
- 拖放上傳。
- 對話標題自動生成。
- 引用來源快速開啟。
- 文件重新處理與失敗原因顯示。
- 成員邀請狀態管理。

---

# Part VI：推薦的實際執行順序

## 6.1 里程碑列表

| Milestone | 章節 | 交付結果 | 優先級 |
|---|---|---|---|
| E2.2 | Organization | 企業與 Owner Membership | P0 |
| E2.3 | Workspace | 企業內知識空間 | P0 |
| E2.4 | Invitation | 邀請成員加入企業 | P0 |
| E2.5 | Tenant Authorization | 跨企業/Workspace 隔離測試 | P0 |
| E3.1 | Document Domain | 文件資料模型與狀態機 | P0 |
| E3.2 | File Storage | 本機儲存 Adapter | P0 |
| E3.3 | Async Ingestion | BullMQ 文件處理任務 | P0 |
| E3.4 | Parser | PDF/Markdown 解析 | P0 |
| E3.5 | Chunking | Chunk 與來源定位 | P0 |
| E3.6 | Embedding | OpenAI Embedding Provider | P0 |
| E3.7 | pgvector | 向量持久化/檢索 | P0 |
| E3.8 | Ingestion Integration | 文件處理完整閉環 | P0 |
| E4.1 | Retrieval | Workspace 語意檢索 | P0 |
| E4.2 | Citation | 回答來源追溯 | P0 |
| E4.3 | Retrieval Evaluation | 檢索品質測試 | P1 |
| E5.1 | Chat Domain | 對話與訊息保存 | P0 |
| E5.2 | OpenAI Chat | Chat Provider | P0 |
| E5.3 | RAG | 知識庫問答 | P0 |
| E5.4 | Streaming | SSE 串流回答 | P1 |
| E6.1 | Feedback | 答案評價 | P0 |
| E6.2 | Evaluation | AI 品質評測集 | P1 |
| E7.1 | Security | 限流、配額、審計、資料清理 | P0/P1 |
| E7.2 | Observability | 服務與 AI 指標 | P1 |
| E7.3 | Deployment | API + Worker 正式部署 | P0 |
| E8 | Frontend | Web Console | Later |

P0 = 第一個 MVP 必須完成；P1 = MVP 穩定後優先增強；Later = 後續產品化。

## 6.2 依賴關係

```text
E2.2 Organization
  -> E2.3 Workspace
  -> E2.4 Invitation
  -> E2.5 Tenant Authorization
       |
       v
E3.1 Document Domain
  -> E3.2 File Storage
  -> E3.3 Async Ingestion
  -> E3.4 Parser
  -> E3.5 Chunking
  -> E3.6 Embedding
  -> E3.7 pgvector
  -> E3.8 Ingestion Integration
       |
       v
E4.1 Retrieval
  -> E4.2 Citation
  -> E4.3 Retrieval Evaluation
       |
       v
E5.1 Chat Domain
  -> E5.2 OpenAI Chat Provider
  -> E5.3 RAG Orchestration
  -> E5.4 Streaming（可後置）
       |
       v
E6.1 Feedback
  -> E6.2 Evaluation
       |
       v
E7 Security / Observability / Deployment
       |
       v
E8 Frontend（Later）
```

注意：E5.1 Chat Domain 可以先與 E4 同步設計，但真正生成答案前，應先確認 Retrieval 和 Citation 的權限與資料正確性。

---

# Part VII：每個章節的標準交付清單

每完成一個章節，都必須交付：

1. **Domain 說明**：這個模組管理什麼業務概念？不負責什麼？
2. **資料模型**：Drizzle Schema、FK、Unique、Index、Check Constraint。
3. **Migration**：可以在乾淨資料庫重建，且不依賴手動 SQL。
4. **API Contract**：DTO、路由、狀態碼、錯誤格式、Swagger。
5. **Application Logic**：Service 的責任清晰，沒有把業務流程塞進 Controller。
6. **Repository**：資料查詢集中管理，不暴露不必要的資料欄位。
7. **Authorization**：明確寫出誰能做什麼、如何限制租戶範圍。
8. **Unit Test**：測試核心規則與失敗路徑。
9. **E2E Test**：使用真實 PostgreSQL/Redis 驗證關鍵流程。
10. **Manual Smoke Test**：提供可複製的 curl 或操作步驟。
11. **README 更新**：更新端點、環境變數、資料模型與啟動方式。
12. **學習筆記**：記錄本章的架構決策與踩坑。

每一章都以「可驗收」作為完成標準，而不是以「程式碼已經寫完」作為完成標準。

---

# Part VIII：第一個 MVP 的最終驗收情境

使用兩個企業、三個使用者做端到端測試：

- User A 建立 Organization A，成為 Owner。
- User B 接受邀請，成為 Organization A 的 Member。
- User C 建立 Organization B，與 A/B 完全隔離。
- Organization A 建立 Workspace A1。
- B 可以存取 A1；C 不可以。
- A 或 B 上傳 PDF/Markdown 文件。
- Worker 完成 Parse、Chunk、Embedding、pgvector 儲存。
- A/B 對 Workspace A1 提出問題。
- 回答包含正確來源文件、頁碼或 Markdown 標題。
- 無相關內容時，系統不應編造答案。
- C 即使猜到 Workspace、Document、Session、Chunk ID，也不能取得 A1 的資料。
- A/B 可以對 AI 回答提交 helpful/not_helpful 評價。
- 文件處理失敗可以重試，且不產生重複 Chunk。

只有完整通過這條流程，DeskPilot 第一個 AI Knowledge Assistant MVP 才算真正成立。

---

# Part IX：MVP 暫時不要做的事情

為了避免範圍失控，第一版暫時不做：

- 微服務拆分。
- 多個 AI Provider 同時接入。
- 多 Embedding Model 混合檢索。
- OCR 與圖片理解（掃描 PDF 可先拒絕）。
- 複雜 Hybrid Search / Reranker。
- Workspace 級別的獨立成員清單（除非明確需要）。
- SSO/SAML、MFA、企業級完整 RBAC。
- Billing/Subscription/付款。
- 完整多語系前端。
- 即時協作編輯。
- 複雜文件版本比較。

這些不是永遠不做，而是應該在核心文件問答流程穩定後，再根據真實需求決定。

---

# Part X：現在應該開始的下一個任務

## E2.2 Challenge 1 — Organization Domain Modeling

先不要同時寫完 Organization、Workspace、Invitation。下一個實作週期只完成 Organization 的領域建模與資料庫基礎。

### 任務

1. 在文件中說明 User、Organization、OrganizationMember 的關係。
2. 設計 `organizations` 與 `organization_members` Drizzle Schema。
3. 定義唯一約束、FK、索引與必要狀態欄位。
4. 說明為什麼 `owner` 是 Membership Role，而不是 User 的全域 Role。
5. 設計建立 Organization 的 Transaction 流程。
6. 編寫 Migration。
7. 寫 Repository Unit Test 或整合測試，驗證唯一約束與關聯。

### 交付物

- `doc/domain/organization.md`（或沿用專案既有文件目錄）
- Drizzle Schema
- Migration SQL
- Repository
- 測試

### 本次先回答的設計問題

1. 為什麼 User 與 Organization 不應直接做一對多？
2. 為什麼需要 OrganizationMember 中間表？
3. Owner 放在 Membership Role 有什麼好處？
4. 建立 Organization 為什麼需要 Transaction？
5. 如何阻止未加入 Organization 的 User 讀取企業資料？

完成後再實作 `POST /organizations`，不要一次生成整個 E2 模組。

---

## 參考資料

- DeskPilot Repository：<https://github.com/deltamx-ai/deskpilot>
- DeskPilot README：<https://github.com/deltamx-ai/deskpilot/blob/main/README.md>

本文件中的目前進度依據公開 README；後續里程碑是基於 DeskPilot 已確定的 AI Knowledge Assistant 產品方向所制定的工程建議，不代表 Repository 中已經實作。
