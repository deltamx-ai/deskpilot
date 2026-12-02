# DeskPilot API 接口设计与工程实施计划

> **产品：** DeskPilot — AI Knowledge Assistant  
> **文档类型：** REST API 契约 / NestJS 工程实施计划  
> **版本：** 1.0  
> **状态：** V1 开发基线（实现前需按本文件执行接口评审）  
> **后端：** NestJS + TypeScript + Drizzle ORM  
> **数据：** PostgreSQL + pgvector  
> **异步：** Redis + BullMQ  
> **AI：** OpenAI Embeddings API + Responses API（通过 Provider 封装）  
> **前端策略：** 本阶段先完成后端，前端后置  
> **开发方式：** Guided，逐阶段挑战、实现、测试和验收

---

## 目录

1. [文档目的与设计原则](#1-文档目的与设计原则)
2. [V1 范围与非目标](#2-v1-范围与非目标)
3. [系统上下文与模块边界](#3-系统上下文与模块边界)
4. [API 全局规范](#4-api-全局规范)
5. [认证与会话 API](#5-认证与会话-api)
6. [Workspace 与成员 API](#6-workspace-与成员-api)
7. [Knowledge Base API](#7-knowledge-base-api)
8. [Document 与 Ingestion API](#8-document-与-ingestion-api)
9. [Conversation、Message 与 RAG API](#9-conversationmessage-与-rag-api)
10. [Feedback API](#10-feedback-api)
11. [Usage、Health 与运维 API](#11-usagehealth-与运维-api)
12. [权限矩阵与授权规则](#12-权限矩阵与授权规则)
13. [统一 DTO 与数据结构](#13-统一-dto-与数据结构)
14. [错误码与 HTTP 状态码](#14-错误码与-http-状态码)
15. [分页、过滤、排序与幂等](#15-分页过滤排序与幂等)
16. [文件上传、异步任务与状态查询](#16-文件上传异步任务与状态查询)
17. [AI 问答契约与 OpenAI 集成边界](#17-ai-问答契约与-openai-集成边界)
18. [安全与多租户隔离](#18-安全与多租户隔离)
19. [NestJS 模块与代码目录](#19-nestjs-模块与代码目录)
20. [API 与数据库映射](#20-api-与数据库映射)
21. [测试与验收计划](#21-测试与验收计划)
22. [Guided 工程实施路线](#22-guided-工程实施路线)
23. [开发约定与 Definition of Done](#23-开发约定与-definition-of-done)
24. [待确认决策与风险](#24-待确认决策与风险)
25. [官方技术资料](#25-官方技术资料)

---

# 1. 文档目的与设计原则

## 1.1 文档目的

本文件把 DeskPilot 已确定的业务领域、数据库设计和 AI Knowledge Assistant 实施方案转化为可实现、可测试的 HTTP API 契约。它规定：

- 前端或 API 客户端可以调用哪些资源和操作；
- 每个接口需要什么身份、角色和资源权限；
- Request DTO、Response DTO、状态码和错误码是什么；
- 文件上传后如何创建文档版本和异步处理任务；
- AI 问答如何检索知识、返回真实来源并记录用量；
- 每个 API 如何映射到 NestJS Module、Service、Repository 和数据库表；
- 按什么顺序实现以及如何验收。

本文件是 V1 的接口基线。实现过程中如果需要改变接口，应同步更新 DTO、OpenAPI、测试和本文档，不允许只改 Controller 而不更新契约。

## 1.2 继承的业务决策

以下决策沿用既有《业务领域设计与业务规则文档》《数据库设计文档》和《AI Knowledge Assistant 从 0 到 1 实施指南》：

1. DeskPilot V1 是企业知识库与 AI 知识助手，不是完整客服工单系统。
2. 一个 User 可以加入多个 Workspace；角色属于 Membership，不属于 User 全局账户。
3. V1 角色为 `OWNER`、`ADMIN`、`KNOWLEDGE_MANAGER`、`MEMBER`。
4. Workspace 是租户与主要数据隔离边界。
5. Knowledge Base 属于 Workspace；V1 一个 Document 归属一个 Knowledge Base。
6. Document 与 Document Version 分离；新版本处理期间旧的已发布版本继续可检索。
7. 只有已发布的文档版本可以参与新检索。
8. 文档入库流程为：上传 → 解析 → 清洗 → 切分 → Embedding → 保存索引 → 待审核 → 发布。
9. RAG 回答必须基于当前用户有权访问的知识，并显示后端验证过的真实来源。
10. 资料不足、冲突或无法确认时，系统必须说明限制，不允许编造确定答案。
11. V1 不执行退款、改订单、删除企业数据等有业务副作用的 Agent 工具操作。
12. OpenAI 是 V1 默认模型供应商，但通过内部 Provider 抽象隔离，不让 OpenAI SDK 类型渗透到业务层。

## 1.3 API 设计原则

- **Resource-oriented：** 使用资源和标准 HTTP 方法，不把所有操作设计成 RPC 风格接口。
- **Tenant-scoped：** Workspace 业务资源优先使用 `/workspaces/:workspaceId/...` 路径表达归属。
- **Authorization-first：** 先验证当前用户和资源权限，再查询或检索数据。
- **Explicit lifecycle：** 文档处理、发布、归档和 AI 回答均有明确状态。
- **Traceable answers：** 来源由服务端根据数据库记录生成和验证。
- **Idempotent where needed：** 上传、邀请接受、任务重试和消息生成需考虑重复提交。
- **Stable contract：** API 不直接暴露 Drizzle Record、数据库列名或 OpenAI SDK Response。
- **Learning-friendly：** V1 优先非流式 JSON API，先掌握完整请求链；SSE 流式响应放入后续迭代。

---

# 2. V1 范围与非目标

## 2.1 V1 必须提供的 API 能力

| 领域 | V1 能力 | 主要接口 |
|---|---|---|
| Auth | 注册、登录、刷新、退出、当前用户 | `/auth/*` |
| Workspace | 创建、列表、详情、基本更新 | `/workspaces/*` |
| Membership | 成员列表、角色调整、移除 | `/workspaces/:id/members*` |
| Invitation | 创建、接受、撤销、列表 | `/workspaces/:id/invitations*`、`/invitations/accept` |
| Knowledge Base | 创建、列表、详情、更新、归档 | `/workspaces/:id/knowledge-bases*` |
| Document | 上传、列表、详情、版本、处理状态、重试、发布、归档 | `/workspaces/:id/knowledge-bases/:kbId/documents*` |
| Ingestion | 查询每次处理运行的状态与错误 | `/ingestion-runs/:runId` |
| Conversation | 创建、列表、详情、消息历史 | `/workspaces/:id/conversations*` |
| RAG Message | 提问、返回 AI 回答与来源 | `/workspaces/:id/conversations/:id/messages` |
| Source | 读取具体来源片段 | `/messages/:id/sources/:sourceId` |
| Feedback | 对回答点赞/点踩、修改评价 | `/messages/:id/feedback` |
| Usage | Workspace 基础用量汇总 | `/workspaces/:id/usage` |
| Health | Liveness / Readiness | `/health/*` |

## 2.2 V1 不做

- 客户门户、客服 Inbox、Ticket、SLA 和多渠道接入（V2）。
- AI 自动向最终客户发送答案。
- AI Agent 自主执行退款、修改订阅或其他有副作用的工具调用。
- SSO、SCIM、自定义角色和复杂 ABAC。
- 多币种计费、支付网关、完整订阅管理。
- DOCX、PPTX、图片、音频、视频和复杂扫描 PDF 的全面支持。
- 默认启用 OCR；V1 仅支持可提取文本的 PDF 与 Markdown，扫描 PDF 明确返回不支持或后续接入 OCR。
- SSE/WebSocket 流式 Chat（V1 先使用非流式 JSON）。
- Reranker、Hybrid Search、Semantic Chunking（预留扩展，不作为首个交付阻塞项）。

---

# 3. 系统上下文与模块边界

## 3.1 系统上下文

```mermaid
flowchart TB
    Client["API Client / 后续 Web 前端"] --> API["NestJS REST API"]
    API --> Auth["Auth / Workspace / Membership"]
    API --> Knowledge["Knowledge Base / Documents"]
    API --> Chat["Conversation / AI Chat"]
    API --> Feedback["Feedback / Usage"]

    Knowledge --> ObjectStore[("S3-compatible Object Storage")]
    Knowledge --> Queue["BullMQ Queue"]
    Queue --> Redis[("Redis")]
    Queue --> Worker["Document Worker"]
    Worker --> Parser["Parser / Normalizer / Chunker"]
    Parser --> Embedding["OpenAI Embeddings API"]
    Embedding --> DB[("PostgreSQL + pgvector")]

    Chat --> Retrieval["Retrieval Service"]
    Retrieval --> DB
    Chat --> LLM["OpenAI Responses API"]
    Chat --> DB
    Feedback --> DB
```

## 3.2 NestJS 模块边界

| Module | 对外职责 | 不应该承担的工作 |
|---|---|---|
| `AuthModule` | 注册、登录、刷新、注销、身份解析 | 不负责 Workspace 角色判断 |
| `WorkspacesModule` | Workspace 创建、读取、更新 | 不直接解析文档 |
| `MembershipsModule` | 成员、角色、邀请接受和撤销 | 不在 User 表保存 Workspace 角色 |
| `KnowledgeBasesModule` | 知识库 CRUD、归档 | 不直接调用 LLM |
| `DocumentsModule` | 上传、文档和版本管理 | 不在 HTTP 请求中执行整份 PDF 向量化 |
| `IngestionModule` | 入库任务编排和状态转换 | 不承担用户认证 |
| `EmbeddingsModule` | 文本向量化 Provider | 不负责业务权限和文档发布 |
| `RetrievalModule` | 限定权限范围的 Chunk 检索 | 不让客户端指定任意 SQL 过滤条件 |
| `AIChatModule` | 对话、上下文构建、LLM 生成、回答保存 | 不直接解析文件、不自行决定访问租户 |
| `FeedbackModule` | 回答评价 | 不把评价自动用于模型训练 |
| `UsageModule` | Token、调用次数和成本记录 | 不修改原始模型响应作为账单依据 |
| `AuditModule` | 记录关键管理和安全事件 | 不保存密码、明文 Token 或 API Key |

## 3.3 API 版本策略

V1 使用 URI 版本：

```text
/api/v1/...
```

未来有不兼容变更时新增 `/api/v2`，不要静默改变已有字段含义。NestJS 可以使用 `setGlobalPrefix('api')` 配合 URI Versioning，或在项目初期直接设置统一的 `api/v1` 前缀；团队应选择一种方式并保持一致。

---

# 4. API 全局规范

## 4.1 Base URL

开发环境：

```text
http://localhost:3000/api/v1
```

生产环境示例：

```text
https://api.deskpilot.example/api/v1
```

生产域名仅为示意，部署时替换为实际域名。

## 4.2 HTTP 与 JSON 约定

- 默认请求与响应使用 `application/json`。
- 文件上传使用 `multipart/form-data`。
- 时间统一使用 ISO 8601 UTC，例如 `2026-11-24T03:00:00.000Z`。
- ID 使用 UUID 字符串；客户端不得依赖 ID 的内部生成方式。
- 金额类字段若未来出现，使用字符串或精确数值方案，避免浮点精度问题。
- Enum 使用大写字符串，例如 `OWNER`、`PUBLISHED`。
- Request DTO 严格校验，未知字段默认拒绝（`whitelist + forbidNonWhitelisted`）。

## 4.3 成功响应格式

单资源：

```json
{
  "data": {
    "id": "uuid",
    "name": "Acme Support"
  },
  "meta": {
    "requestId": "req_01J..."
  }
}
```

列表：

```json
{
  "data": [
    { "id": "uuid", "name": "Support KB" }
  ],
  "meta": {
    "requestId": "req_01J...",
    "page": {
      "nextCursor": null,
      "hasMore": false,
      "limit": 20
    }
  }
}
```

创建异步资源时使用 HTTP `202 Accepted`，响应中返回新资源 ID 和当前状态。

删除或无响应体的操作可使用 `204 No Content`。不要在 204 响应中再返回 JSON。

## 4.4 错误响应格式

统一错误格式：

```json
{
  "error": {
    "code": "DOCUMENT_NOT_READY",
    "message": "The document version is not ready for publishing.",
    "details": {
      "currentStatus": "PROCESSING"
    },
    "requestId": "req_01J..."
  }
}
```

约定：

- `code` 是稳定的机器可读代码，不应因文案修改而变化。
- `message` 是便于开发者或用户理解的描述。
- `details` 可选，不得包含 Secret、SQL、Stack Trace 或其他敏感信息。
- `requestId` 用于关联服务端日志。
- 生产环境不向客户端返回原始异常堆栈。

## 4.5 常用 HTTP 状态码

| 状态码 | 用途 |
|---:|---|
| `200 OK` | 查询、更新、登录、刷新成功 |
| `201 Created` | 同步创建资源成功 |
| `202 Accepted` | 文件处理、异步重试任务已接受 |
| `204 No Content` | 删除、撤销等无响应体操作 |
| `400 Bad Request` | DTO 校验失败、参数格式不正确 |
| `401 Unauthorized` | 未登录、Access Token 无效或过期 |
| `403 Forbidden` | 已认证但缺少权限 |
| `404 Not Found` | 资源不存在，或按防枚举策略隐藏无权访问资源 |
| `409 Conflict` | 资源状态冲突、重复成员、重复操作 |
| `413 Payload Too Large` | 上传文件超过限制 |
| `415 Unsupported Media Type` | 文件类型不支持 |
| `422 Unprocessable Entity` | 格式正确但业务规则不允许 |
| `429 Too Many Requests` | 速率或配额限制 |
| `500 Internal Server Error` | 未预期的服务端错误 |
| `502 Bad Gateway` | 上游 AI 服务返回异常响应 |
| `503 Service Unavailable` | 数据库、Redis、对象存储或 AI 上游暂时不可用 |
| `504 Gateway Timeout` | 上游处理超时 |

## 4.6 请求追踪头

服务端为每个请求生成 `X-Request-Id`，若允许客户端提交该头，应限制长度与字符集并避免信任任意追踪值。响应返回 `X-Request-Id`，并在 JSON `meta` 或 `error` 中包含相同 ID。

---

# 5. 认证与会话 API

认证接口不要求 Workspace Membership，但除注册、登录、刷新和接受邀请外，其余业务接口默认要求有效 Access Token。

## 5.1 接口总览

| 方法 | 路径 | 说明 | 身份 |
|---|---|---|---|
| `POST` | `/auth/register` | 注册账户 | 公开 |
| `POST` | `/auth/login` | 登录 | 公开 |
| `POST` | `/auth/refresh` | 刷新 Access Token | Refresh Cookie |
| `POST` | `/auth/logout` | 当前会话退出 | Access Token + Refresh Cookie |
| `GET` | `/auth/me` | 获取当前用户 | 已登录 |

## 5.2 注册

`POST /auth/register`

Request：

```json
{
  "email": "alice@example.com",
  "password": "A-long-unique-password",
  "displayName": "Alice"
}
```

Response `201`：

```json
{
  "data": {
    "user": {
      "id": "uuid",
      "email": "alice@example.com",
      "displayName": "Alice",
      "status": "ACTIVE",
      "createdAt": "2026-11-24T03:00:00.000Z"
    }
  }
}
```

规则：

- 邮箱统一规范化（trim + lowercase）后进行唯一性校验。
- 密码仅保存 Argon2id 或经安全评估的密码哈希，不保存明文。
- V1 注册后尚未自动创建 Workspace；用户登录后单独调用创建 Workspace API。
- 若产品要求邮箱验证，应增加 `PENDING_VERIFICATION` 状态和验证流程；V1 可先不阻塞本地开发，但生产开放注册前必须确定策略。

## 5.3 登录

`POST /auth/login`

Request：

```json
{
  "email": "alice@example.com",
  "password": "A-long-unique-password"
}
```

Response `200`：

```json
{
  "data": {
    "accessToken": "<jwt>",
    "tokenType": "Bearer",
    "expiresIn": 900,
    "user": {
      "id": "uuid",
      "email": "alice@example.com",
      "displayName": "Alice"
    }
  }
}
```

同时通过 `HttpOnly`、`Secure`（生产环境）、适当 `SameSite` 和受限 `Path` 的 Cookie 设置 Refresh Token。不要将 Refresh Token 放在可被普通 JavaScript 读取的长期存储中。

## 5.4 刷新 Access Token

`POST /auth/refresh`

- 从 Refresh Cookie 读取凭证。
- 服务端查找 Refresh Session，校验哈希、过期时间、撤销状态和用户状态。
- 执行 Refresh Token Rotation：旧 Token 标记为已使用/撤销，发放新的 Refresh Token。
- 对重放的旧 Token 采取撤销整个相关会话族或其他明确的重放应对策略。
- Cookie 型 Refresh Token 需要评估 CSRF；使用严格 Origin 校验和适当 CSRF 防护，不能仅依赖 SameSite 作为所有场景的唯一防线。

Response `200` 返回新的 Access Token，并更新 Refresh Cookie。

## 5.5 退出登录

`POST /auth/logout`

- 撤销当前 Refresh Session。
- 清除 Refresh Cookie。
- Access Token 可自然过期；若需要立即撤销 Access Token，需另行设计 Token Denylist 或短期 Session 检查，不在 V1 默认实现。

Response：`204 No Content`。

## 5.6 当前用户

`GET /auth/me`

Response：当前用户的安全资料，不返回 passwordHash、Refresh Token、内部 Secret 或认证凭据。

---

# 6. Workspace 与成员 API

所有路径参数中的 `workspaceId` 只是资源定位符，不能作为权限凭据。每次请求都必须根据 JWT 中的用户身份查询有效 Membership。

## 6.1 Workspace 接口总览

| 方法 | 路径 | 说明 | 最低角色 |
|---|---|---|---|
| `POST` | `/workspaces` | 创建 Workspace | 已登录 |
| `GET` | `/workspaces` | 列出当前用户加入的 Workspace | 已登录 |
| `GET` | `/workspaces/:workspaceId` | Workspace 详情 | 有效成员 |
| `PATCH` | `/workspaces/:workspaceId` | 修改 Workspace 基本资料 | OWNER / ADMIN |
| `GET` | `/workspaces/:workspaceId/members` | 成员列表 | 有效成员；可按隐私策略缩减字段 |
| `PATCH` | `/workspaces/:workspaceId/members/:membershipId` | 修改成员角色/状态 | OWNER；ADMIN 受限 |
| `DELETE` | `/workspaces/:workspaceId/members/:membershipId` | 移除成员 | OWNER / ADMIN（不能破坏 Owner 规则） |
| `POST` | `/workspaces/:workspaceId/leave` | 当前用户离开 Workspace | 有效成员 |

## 6.2 创建 Workspace

`POST /workspaces`

Request：

```json
{
  "name": "Acme Support",
  "slug": "acme-support"
}
```

Response `201`：

```json
{
  "data": {
    "workspace": {
      "id": "uuid",
      "name": "Acme Support",
      "slug": "acme-support",
      "status": "ACTIVE",
      "createdAt": "2026-11-24T03:00:00.000Z"
    },
    "membership": {
      "id": "uuid",
      "role": "OWNER",
      "status": "ACTIVE"
    }
  }
}
```

业务事务：创建 Workspace 与创建 Owner Membership 必须在同一个 PostgreSQL Transaction 中完成。

## 6.3 列出当前用户的 Workspace

`GET /workspaces?limit=20&cursor=...`

只返回当前用户 Membership 有效的 Workspace。不要接受 `userId` 查询参数来列出任意用户的 Workspace。

## 6.4 更新 Workspace

`PATCH /workspaces/:workspaceId`

Request：

```json
{
  "name": "Acme Customer Support"
}
```

V1 只开放明确允许修改的字段；角色、Owner、状态和系统级设置不能通过通用 PATCH 任意更新。

## 6.5 成员列表

`GET /workspaces/:workspaceId/members?limit=20&cursor=...`

Response 中返回 `userId`、`displayName`、`email`（仅在用户有权查看时）、`role`、`status`、`joinedAt`。禁止返回认证敏感数据。

## 6.6 修改成员角色

`PATCH /workspaces/:workspaceId/members/:membershipId`

Request：

```json
{
  "role": "KNOWLEDGE_MANAGER"
}
```

规则：

- 角色必须属于固定 Enum。
- 只有 Owner 可以授予、转移或移除 Owner 身份。
- Admin 不得提升自己或他人成为 Owner。
- 不得把最后一个有效 Owner 降级、移除或设为离开状态。
- 每次角色变化写入 Audit Log。

## 6.7 移除成员 / 离开 Workspace

移除他人：`DELETE /workspaces/:workspaceId/members/:membershipId`。当前用户离开：`POST /workspaces/:workspaceId/leave`。

不得允许最后一个 Owner 离开；必须先完成 Owner Transfer。Membership 移除或停用后，后续 API 请求立即失去访问权限。

---

# 7. Invitation API

## 7.1 接口总览

| 方法 | 路径 | 说明 | 权限 |
|---|---|---|---|
| `POST` | `/workspaces/:workspaceId/invitations` | 创建邀请 | OWNER / ADMIN |
| `GET` | `/workspaces/:workspaceId/invitations` | 邀请列表 | OWNER / ADMIN |
| `POST` | `/invitations/accept` | 接受邀请 | 已登录 |
| `POST` | `/workspaces/:workspaceId/invitations/:invitationId/revoke` | 撤销邀请 | OWNER / ADMIN |

## 7.2 创建邀请

`POST /workspaces/:workspaceId/invitations`

Request：

```json
{
  "targetEmail": "bob@example.com",
  "role": "MEMBER",
  "expiresInHours": 72
}
```

规则：

- `expiresInHours` 在服务端限制允许范围，例如 1～168 小时；不要允许客户端创建永不过期邀请。
- 生成密码学安全随机 Token，数据库只保存 Token Hash。
- 邀请 URL 仅在创建成功响应中返回一次；列表接口不返回明文 Token。
- 如果指定 `targetEmail`，接受者账户邮箱必须匹配。
- V1 允许先返回邀请 URL 供管理员复制；邮件发送可后续接入，不阻塞核心邀请流程。

Response `201`：

```json
{
  "data": {
    "invitation": {
      "id": "uuid",
      "targetEmail": "bob@example.com",
      "role": "MEMBER",
      "status": "PENDING",
      "expiresAt": "2026-11-27T03:00:00.000Z"
    },
    "inviteUrl": "https://app.example/invite?token=<one-time-token>"
  }
}
```

## 7.3 接受邀请

`POST /invitations/accept`

Request：

```json
{
  "token": "<one-time-token>"
}
```

Response `200`：返回加入的 Workspace 与 Membership 摘要。

业务事务：校验 Token Hash、有效期、撤销/接受状态、邮箱约束、Workspace 状态；创建 Membership；标记 Invitation 已接受。整个操作必须在事务内完成，防止并发重复接受。

## 7.4 撤销邀请

`POST /workspaces/:workspaceId/invitations/:invitationId/revoke`

仅 PENDING 邀请可撤销；已接受或已过期邀请返回 `409 INVITATION_NOT_PENDING` 或相应的稳定错误码。

---

# 8. Knowledge Base API

## 8.1 接口总览

| 方法 | 路径 | 说明 | 最低角色 |
|---|---|---|---|
| `POST` | `/workspaces/:workspaceId/knowledge-bases` | 创建知识库 | OWNER / ADMIN / KNOWLEDGE_MANAGER |
| `GET` | `/workspaces/:workspaceId/knowledge-bases` | 知识库列表 | 有效成员 |
| `GET` | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId` | 知识库详情 | 有效成员 |
| `PATCH` | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId` | 更新名称/描述 | OWNER / ADMIN / KNOWLEDGE_MANAGER |
| `DELETE` | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId` | 归档知识库 | OWNER / ADMIN |

V1 暂不实现每个 Knowledge Base 独立的成员 ACL；当前 Workspace 有效成员均可查询处于 ACTIVE 状态的知识库。若未来增加单库授权，应扩展权限模型和检索过滤，不要只在前端隐藏入口。

## 8.2 创建知识库

Request：

```json
{
  "name": "Product Support",
  "description": "Product manuals, FAQ and support policies"
}
```

Response `201`：返回 `id`、`workspaceId`、`name`、`description`、`status`、`createdAt`。

## 8.3 列表与详情

列表支持 `limit`、`cursor`、`status`。服务端自动约束 Workspace，不接受客户端传入任意 `workspaceId` 过滤条件覆盖当前路由上下文。

## 8.4 归档

`DELETE /workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId`

V1 的 DELETE 表示软归档，而非同步硬删除。归档后该知识库不参与新的 Retrieval；历史对话及引用按数据保留策略管理。

---

# 9. Document 与 Ingestion API

## 9.1 接口总览

| 方法 | 路径 | 说明 | 最低角色 |
|---|---|---|---|
| `POST` | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId/documents` | 上传新逻辑文档 | OWNER / ADMIN / KNOWLEDGE_MANAGER |
| `GET` | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId/documents` | 文档列表 | 有效成员（字段按权限裁剪） |
| `GET` | `/workspaces/:workspaceId/documents/:documentId` | 文档详情及当前版本 | 有效成员 |
| `GET` | `/workspaces/:workspaceId/documents/:documentId/versions` | 版本列表 | 有效成员 |
| `POST` | `/workspaces/:workspaceId/documents/:documentId/versions` | 上传新版本 | OWNER / ADMIN / KNOWLEDGE_MANAGER |
| `GET` | `/workspaces/:workspaceId/documents/:documentId/versions/:versionId` | 版本详情 | 有效成员 |
| `POST` | `/workspaces/:workspaceId/documents/:documentId/versions/:versionId/retry` | 重试失败的入库运行 | OWNER / ADMIN / KNOWLEDGE_MANAGER |
| `POST` | `/workspaces/:workspaceId/documents/:documentId/versions/:versionId/publish` | 发布已处理版本 | OWNER / ADMIN / KNOWLEDGE_MANAGER |
| `POST` | `/workspaces/:workspaceId/documents/:documentId/archive` | 归档逻辑文档 | OWNER / ADMIN / KNOWLEDGE_MANAGER |
| `GET` | `/workspaces/:workspaceId/documents/:documentId/versions/:versionId/chunks` | 预览 Chunk | OWNER / ADMIN / KNOWLEDGE_MANAGER |
| `GET` | `/workspaces/:workspaceId/ingestion-runs/:runId` | 查询处理任务 | 有效成员；按文档访问权限校验 |

## 9.2 上传首个版本

`POST /workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId/documents`

Content-Type：`multipart/form-data`

表单字段：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| `file` | binary | 是 | PDF 或 Markdown |
| `title` | string | 否 | 逻辑文档标题；未提供时可从文件名推导 |
| `description` | string | 否 | 简短说明 |

建议初始限制：单文件最大 20 MiB（这是 V1 工程配置建议，不是业务不可变规则）；支持 `application/pdf` 与允许的 Markdown MIME/扩展组合。服务端同时检查文件内容签名，不得只信任扩展名或客户端 MIME。

成功后返回 `202 Accepted`：

```json
{
  "data": {
    "document": {
      "id": "uuid",
      "knowledgeBaseId": "uuid",
      "title": "Refund Policy",
      "status": "QUEUED"
    },
    "version": {
      "id": "uuid",
      "versionNumber": 1,
      "status": "QUEUED"
    },
    "ingestionRun": {
      "id": "uuid",
      "status": "QUEUED"
    }
  },
  "meta": {
    "requestId": "req_..."
  }
}
```

接口只负责安全接收文件、保存对象存储、创建数据库记录并提交异步处理任务，不在 HTTP 请求内完成 PDF 解析和 Embedding。

## 9.3 上传新版本

`POST /workspaces/:workspaceId/documents/:documentId/versions`

使用同样的 multipart 字段。新版本创建后，旧的已发布版本继续参与 Retrieval，直到新版本处理成功并被发布。

如果文件哈希与当前版本相同，服务端可返回 `409 DOCUMENT_CONTENT_UNCHANGED`，或按幂等策略返回已有版本。团队需选择一种一致行为。

## 9.4 查询文档详情

`GET /workspaces/:workspaceId/documents/:documentId`

Response 要包括：

- Document ID、标题、文件名、归属 Knowledge Base；
- 当前逻辑状态；
- 当前发布版本号（如果存在）；
- 最近处理版本和状态；
- 创建人、创建时间、更新时间；
- 不返回对象存储内部 Secret 或可预测的私有 Bucket 路径。

## 9.5 查询 Ingestion Run

`GET /workspaces/:workspaceId/ingestion-runs/:runId`

Response 示例：

```json
{
  "data": {
    "id": "uuid",
    "documentVersionId": "uuid",
    "status": "EMBEDDING",
    "stage": "EMBEDDING",
    "progress": {
      "completed": 12,
      "total": 20,
      "unit": "chunks"
    },
    "error": null,
    "startedAt": "2026-11-24T03:00:00.000Z",
    "finishedAt": null
  }
}
```

`progress` 可以在 V1 作为尽力而为的观测信息；若不能准确计算百分比，应返回阶段和计数，不要制造虚假的进度百分比。

## 9.6 重试处理任务

`POST /workspaces/:workspaceId/documents/:documentId/versions/:versionId/retry`

- 只有失败或明确允许重试的状态可以重试。
- 每次重试创建新的 `ingestion_run`，保留历史失败记录。
- 同一时间不允许同一版本创建多个有效的并行入库运行，除非实现了安全的并行版本隔离。
- 返回 `202 Accepted` 与新的 `ingestionRunId`。

## 9.7 发布版本

`POST /workspaces/:workspaceId/documents/:documentId/versions/:versionId/publish`

只有 `READY_FOR_REVIEW` 状态允许发布。

Response `200` 返回当前发布版本信息。

业务事务：

1. 锁定或并发安全地读取 Document 当前版本状态；
2. 验证目标 Version 的 Chunk/Embedding 数量与处理结果；
3. 将目标 Version 标记为 PUBLISHED；
4. 将旧发布版本设为非当前发布（如状态模型要求）；
5. 更新 Document 当前发布版本指针；
6. 写入 Audit Log；
7. 事务提交。

检索必须只选择当前有效发布版本，不能简单查询所有历史 Chunk。

## 9.8 Chunk 预览

`GET /workspaces/:workspaceId/documents/:documentId/versions/:versionId/chunks?limit=20&cursor=...`

仅对有文档管理权限的角色开放。返回 `content`、`chunkIndex`、`tokenCount`、`pageStart`、`pageEnd`、`headingPath`，不返回完整向量数组。预览数据用于验证切分结果，不是公共检索接口。

---

# 10. Conversation、Message 与 RAG API

## 10.1 接口总览

| 方法 | 路径 | 说明 | 权限 |
|---|---|---|---|
| `POST` | `/workspaces/:workspaceId/conversations` | 创建会话 | Workspace 有效成员 |
| `GET` | `/workspaces/:workspaceId/conversations` | 当前用户会话列表 | 有效成员，仅列出其有权读取的会话 |
| `GET` | `/workspaces/:workspaceId/conversations/:conversationId` | 会话详情 | 会话访问权限 |
| `GET` | `/workspaces/:workspaceId/conversations/:conversationId/messages` | 消息历史 | 会话访问权限 |
| `POST` | `/workspaces/:workspaceId/conversations/:conversationId/messages` | 提问并生成回答 | 会话访问权限 |
| `GET` | `/workspaces/:workspaceId/messages/:messageId/sources/:sourceId` | 获取引用来源片段 | Message 与来源访问权限 |

## 10.2 V1 对话访问策略

为避免员工之间默认互相查看私人提问，V1 采用最小权限策略：

- Conversation 默认由创建者访问。
- 同一 Workspace 的其他 Member 不因属于同一 Workspace 就自动获得会话内容访问权。
- V1 Owner/Admin 不默认读取成员私人对话；若未来需要管理审计或质检，应增加明确的 Workspace 设置、单独权限和审计记录。
- 被移除的成员不能继续读取 Workspace 资源；其历史对话保留与删除策略按 Workspace 保留规则执行。

这是为了 API 实现明确而补充的 V1 默认决策；若业务访谈要求共享对话，应在正式开发前调整该规则。

## 10.3 创建 Conversation

`POST /workspaces/:workspaceId/conversations`

Request：

```json
{
  "knowledgeBaseId": "uuid",
  "title": "Refund policy questions"
}
```

V1 一个 Conversation 绑定一个 Knowledge Base，以减少检索范围歧义。后续如支持多个 Knowledge Base，应修改请求 DTO 和检索授权逻辑。

Response `201`：返回会话 ID、Workspace ID、Knowledge Base ID、标题、创建时间。

## 10.4 提问并生成回答

`POST /workspaces/:workspaceId/conversations/:conversationId/messages`

Request：

```json
{
  "content": "Can Enterprise customers request a refund?"
}
```

Headers：

```text
Authorization: Bearer <access-token>
Idempotency-Key: <unique-client-generated-key>
```

V1 使用非流式 JSON 请求。服务端内部执行：

1. 验证用户身份、Workspace Membership、Conversation 所有者和 Knowledge Base；
2. 保存用户 Message；
3. 调用 Query Embedding；
4. 仅检索当前知识库和当前发布版本中允许访问的 Chunk；
5. 检查相关性和证据是否足够；
6. 构建受限 Context 和 Source ID；
7. 调用 OpenAI Responses API；
8. 校验结构化输出和 Source ID；
9. 保存 Assistant Message、Message Sources 和 AI Usage Event；
10. 返回回答。

成功响应 `201`：

```json
{
  "data": {
    "userMessage": {
      "id": "uuid",
      "role": "USER",
      "content": "Can Enterprise customers request a refund?",
      "createdAt": "2026-11-24T03:00:00.000Z"
    },
    "assistantMessage": {
      "id": "uuid",
      "role": "ASSISTANT",
      "content": "Enterprise plan refunds may require manual review...",
      "answerStatus": "ANSWERED",
      "createdAt": "2026-11-24T03:00:02.000Z"
    },
    "sources": [
      {
        "id": "uuid",
        "sourceOrder": 1,
        "documentId": "uuid",
        "documentVersionId": "uuid",
        "documentTitle": "Refund Policy",
        "filename": "refund-policy.pdf",
        "pageStart": 3,
        "pageEnd": 3,
        "headingPath": ["Refund Policy", "Enterprise Plans"],
        "excerpt": "Enterprise plan refunds may require manual review..."
      }
    ],
    "usage": {
      "model": "<configured-model-id>",
      "inputTokens": 1200,
      "outputTokens": 180
    }
  },
  "meta": {
    "requestId": "req_..."
  }
}
```

`answerStatus` 枚举：

| 值 | 含义 |
|---|---|
| `ANSWERED` | 有足够证据，生成回答 |
| `INSUFFICIENT_EVIDENCE` | 无足够资料，明确告知用户 |
| `NEEDS_HUMAN_REVIEW` | 资料冲突或问题需要人工判断 |
| `FAILED` | 模型/系统调用失败；用于持久化失败状态，不应伪装成正常答案 |

AI 未找到足够证据时，仍可返回 `201` 和 `INSUFFICIENT_EVIDENCE` 的 Assistant Message，但 `sources` 应为空或只包含明确标注为非支持性参考的资料（V1 推荐为空）。

若上游调用失败，系统应记录失败状态和可追踪的错误类别。接口可返回 `502`/`503`，并在错误 `details` 中仅返回已保存的 `userMessageId` 或 `assistantMessageId`（若已创建），不得返回供应商原始错误体。客户端以同一个 `Idempotency-Key` 重试时不能重复扣费或重复创建用户消息。

## 10.5 消息历史

`GET /workspaces/:workspaceId/conversations/:conversationId/messages?limit=30&cursor=...`

- 返回按时间排序的消息分页；明确排序方向，建议默认 `createdAt ASC` 用于完整历史，cursor 内部按 `(created_at, id)` 稳定分页。
- Assistant Message 的 Sources 可以一并返回，也可以只返回 Source Summary 并通过来源接口获取详情。
- 不返回 Provider Secret、内部 Prompt 或隐藏的安全判定链。

## 10.6 获取来源片段

`GET /workspaces/:workspaceId/messages/:messageId/sources/:sourceId`

- 必须验证 Message 对应 Conversation 的访问权。
- 必须验证 Source 关联的 Chunk 和 Document Version。
- 若原文已归档/删除，根据数据保留策略返回可展示的历史引用摘要，或返回 `410 SOURCE_NO_LONGER_AVAILABLE`；不能重新开放当前无权限的原文。
- 来源 URL 应由服务端生成短期签名链接或通过受控下载 API 提供，不暴露对象存储永久公开地址。

## 10.7 V1 暂不启用 SSE

V1 先返回完整 JSON，便于学习和验证 RAG 的每个步骤。后续若增加流式回答：

- 使用 SSE（Server-Sent Events）或明确选择的流式协议；
- 流式事件定义 `message.started`、`text.delta`、`source.added`、`message.completed`、`message.failed`；
- 不能在生成完成前把未验证的引用直接当成最终引用；
- 客户端断开连接时需定义模型取消、持久化和费用记账行为。

---

# 11. Feedback、Usage 与 Health API

## 11.1 Feedback

| 方法 | 路径 | 说明 |
|---|---|---|
| `PUT` | `/workspaces/:workspaceId/messages/:messageId/feedback` | 创建或更新当前用户对该回答的评价 |
| `GET` | `/workspaces/:workspaceId/messages/:messageId/feedback/me` | 查询当前用户评价 |

`PUT` 使用幂等语义，满足 `(message_id, user_id)` 唯一关系。

Request：

```json
{
  "rating": "NEGATIVE",
  "reason": "SOURCE_OUTDATED",
  "comment": "This policy was replaced last month."
}
```

`rating`：`POSITIVE | NEGATIVE`。

`reason`（可选）：`ANSWER_INCORRECT | SOURCE_IRRELEVANT | SOURCE_OUTDATED | MISSING_INFORMATION | ANSWER_UNCLEAR | OTHER`。

权限：只能评价自己有权访问的 Assistant Message。禁止评价 User Message。

## 11.2 Usage 汇总

`GET /workspaces/:workspaceId/usage?from=2026-11-01&to=2026-11-30`

最低角色：OWNER / ADMIN；KNOWLEDGE_MANAGER 是否能查看由业务策略决定，V1 默认不开放全 Workspace 成本详情。

返回：

- `embeddingInputTokens`；
- `generationInputTokens`；
- `generationOutputTokens`；
- `embeddingRequests`；
- `generationRequests`；
- `documentCount`；
- `storageBytes`；
- `costAmount` 与 `costCurrency`（若当前有可靠价格快照）。

成本必须基于调用发生时记录的模型和价格快照；不能用未来价格重新计算历史消费。

## 11.3 Health

| 方法 | 路径 | 用途 | 是否需要认证 |
|---|---|---|---|
| `GET` | `/health/live` | 进程是否存活 | 否（可由网络层限制） |
| `GET` | `/health/ready` | DB、Redis 等关键依赖是否可服务 | 否（可由网络层限制） |

Health 响应不要泄露连接字符串、内部主机名、Secret 或完整异常。Liveness 与 Readiness 应分开，避免数据库暂时不可用导致进程反复重启。

---

# 12. 权限矩阵与授权规则

## 12.1 V1 角色矩阵

| 操作 | OWNER | ADMIN | KNOWLEDGE_MANAGER | MEMBER |
|---|:---:|:---:|:---:|:---:|
| 查看 Workspace | ✓ | ✓ | ✓ | ✓ |
| 修改 Workspace | ✓ | ✓ | — | — |
| 创建/撤销邀请 | ✓ | ✓ | — | — |
| 管理 Owner 身份 | ✓ | — | — | — |
| 移除普通成员 | ✓ | ✓ | — | — |
| 创建/编辑/归档 Knowledge Base | ✓ | ✓ | ✓ | — |
| 上传/更新文档 | ✓ | ✓ | ✓ | — |
| 查看文档处理状态 | ✓ | ✓ | ✓ | △ |
| 发布文档 | ✓ | ✓ | ✓ | — |
| 创建和提问 | ✓ | ✓ | ✓ | ✓ |
| 查看自己的 Conversation | ✓ | ✓ | ✓ | ✓ |
| 查看他人 Conversation | 默认不允许 | 默认不允许 | — | — |
| 查看来源 | ✓ | ✓ | ✓ | ✓（限自身会话） |
| 提交回答反馈 | ✓ | ✓ | ✓ | ✓ |
| 查看 Workspace Usage | ✓ | ✓ | — | — |

## 12.2 授权执行顺序

```mermaid
flowchart TD
    A[HTTP Request] --> B[验证 Access Token]
    B --> C[获取 currentUser]
    C --> D[加载 Workspace Membership]
    D --> E{Membership Active?}
    E -->|否| X[拒绝 403 / 404]
    E -->|是| F[检查角色权限]
    F --> G[校验目标资源归属 Workspace]
    G --> H[检查资源状态与所有者规则]
    H --> I[执行 Service Use Case]
    I --> J[Repository 强制追加 Workspace Filter]
```

注意：Guard 可完成路由级粗粒度角色检查，但 Repository/Service 必须再次确保资源归属和租户过滤。不能把所有权限安全寄托在前端或 Controller 路由装饰器上。

## 12.3 防止 IDOR

禁止以下写法：

```typescript
// 错误示例：只根据客户端传来的 ID 查资源
const document = await repository.findById(documentId);
```

推荐：

```typescript
// 示意：查询条件始终包含已验证的 Workspace
const document = await repository.findByIdInWorkspace({
  workspaceId: membership.workspaceId,
  documentId,
});
```

如果资源 ID 存在但不属于当前 Workspace，可按产品安全策略返回 `404`，避免泄露其他租户资源是否存在。

---

# 13. 统一 DTO 与数据结构

## 13.1 Enum 基线

```typescript
export enum WorkspaceRole {
  OWNER = 'OWNER',
  ADMIN = 'ADMIN',
  KNOWLEDGE_MANAGER = 'KNOWLEDGE_MANAGER',
  MEMBER = 'MEMBER',
}

export enum ResourceStatus {
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
  SUSPENDED = 'SUSPENDED',
}

export enum DocumentVersionStatus {
  UPLOADED = 'UPLOADED',
  QUEUED = 'QUEUED',
  PROCESSING = 'PROCESSING',
  READY_FOR_REVIEW = 'READY_FOR_REVIEW',
  PUBLISHED = 'PUBLISHED',
  FAILED = 'FAILED',
  ARCHIVED = 'ARCHIVED',
  DELETED = 'DELETED',
}

export enum AnswerStatus {
  ANSWERED = 'ANSWERED',
  INSUFFICIENT_EVIDENCE = 'INSUFFICIENT_EVIDENCE',
  NEEDS_HUMAN_REVIEW = 'NEEDS_HUMAN_REVIEW',
  FAILED = 'FAILED',
}
```

实际项目可使用 Drizzle 共享枚举或 TypeScript `as const`，避免手写两份不一致的 Enum。API 序列化值固定为大写字符串。

## 13.2 DTO 示例：创建 Workspace

```typescript
import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class CreateWorkspaceDto {
  @IsString()
  @Length(2, 80)
  name!: string;

  @IsOptional()
  @IsString()
  @Length(3, 48)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;
}
```

## 13.3 DTO 示例：提问

```typescript
import { IsString, Length } from 'class-validator';

export class CreateMessageDto {
  @IsString()
  @Length(1, 8000)
  content!: string;
}
```

问题长度限制是 V1 API 防滥用基线，实际还要在 Service 中按 Token 预算和模型上下文窗口二次检查。

## 13.4 DTO 示例：反馈

```typescript
import { IsEnum, IsOptional, IsString, Length } from 'class-validator';

export enum FeedbackRating {
  POSITIVE = 'POSITIVE',
  NEGATIVE = 'NEGATIVE',
}

export class UpsertFeedbackDto {
  @IsEnum(FeedbackRating)
  rating!: FeedbackRating;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  comment?: string;
}
```

## 13.5 DTO 设计要求

- 不把 Drizzle Schema 类型直接作为 Request DTO。
- 不允许客户端设置 `workspaceId`、`createdBy`、`role`（在不允许修改角色的接口中）、`status`、`embedding`、Token 用量或成本等服务端控制字段。
- 用 `ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true })` 校验输入。
- Response DTO 明确字段白名单，不直接序列化数据库行。
- 所有可选字段明确 `null` 与缺省值的区别。

---

# 14. 错误码与 HTTP 状态码

错误码建议按业务域命名，保持稳定。

| 错误码 | HTTP | 说明 |
|---|---:|---|
| `VALIDATION_FAILED` | 400 | DTO 校验失败 |
| `AUTH_INVALID_CREDENTIALS` | 401 | 邮箱或密码错误 |
| `AUTH_TOKEN_EXPIRED` | 401 | Access Token 过期 |
| `AUTH_REFRESH_INVALID` | 401 | Refresh Token 无效/过期/已撤销 |
| `WORKSPACE_NOT_FOUND` | 404 | Workspace 不存在或不可见 |
| `WORKSPACE_SLUG_TAKEN` | 409 | Slug 重复 |
| `MEMBERSHIP_ALREADY_EXISTS` | 409 | 已是 Workspace 成员 |
| `LAST_OWNER_PROTECTED` | 409 | 不允许移除最后一个 Owner |
| `INVITATION_EXPIRED` | 410 | 邀请已过期 |
| `INVITATION_REVOKED` | 410 | 邀请已撤销 |
| `INVITATION_ALREADY_ACCEPTED` | 409 | 邀请已被接受 |
| `KNOWLEDGE_BASE_NOT_FOUND` | 404 | 知识库不存在或不可见 |
| `DOCUMENT_NOT_FOUND` | 404 | 文档不存在或不可见 |
| `DOCUMENT_FILE_TOO_LARGE` | 413 | 文件超过限制 |
| `DOCUMENT_FILE_TYPE_NOT_SUPPORTED` | 415 | 文件类型不支持 |
| `DOCUMENT_PARSE_FAILED` | 422 | 文档解析失败 |
| `DOCUMENT_NOT_READY` | 409 | 文档状态不允许该操作 |
| `DOCUMENT_CONTENT_UNCHANGED` | 409 | 文件内容未改变 |
| `INGESTION_ALREADY_RUNNING` | 409 | 已有处理任务运行 |
| `INGESTION_RETRY_NOT_ALLOWED` | 409 | 当前状态不允许重试 |
| `CONVERSATION_NOT_FOUND` | 404 | 会话不存在或无权访问 |
| `MESSAGE_NOT_FOUND` | 404 | 消息不存在或无权访问 |
| `RAG_INSUFFICIENT_EVIDENCE` | 业务状态 | 无足够知识证据，不视为服务器异常 |
| `AI_PROVIDER_UNAVAILABLE` | 503 | AI 上游暂不可用 |
| `AI_PROVIDER_TIMEOUT` | 504 | AI 上游超时 |
| `AI_OUTPUT_INVALID` | 502 | 模型输出不符合结构要求 |
| `SOURCE_NOT_FOUND` | 404 | 来源不存在或无权访问 |
| `SOURCE_NO_LONGER_AVAILABLE` | 410 | 原始来源已不可用 |
| `FEEDBACK_NOT_ALLOWED` | 403/404 | 不允许评价该消息 |
| `RATE_LIMIT_EXCEEDED` | 429 | 达到速率限制 |
| `USAGE_QUOTA_EXCEEDED` | 429 | 超出产品使用配额（配额系统启用后） |
| `IDEMPOTENCY_KEY_CONFLICT` | 409 | 同一个幂等键对应不同请求体 |

`INSUFFICIENT_EVIDENCE` 是正常业务结果，不应该用 HTTP 500 或 503 表示。

---

# 15. 分页、过滤、排序与幂等

## 15.1 分页

普通列表使用 Cursor Pagination：

```text
GET /api/v1/workspaces?limit=20&cursor=<opaque-cursor>
```

约定：

- 默认 `limit=20`，最大 `limit=100`。
- Cursor 不透明，由服务端生成；客户端不得解析或自行拼装。
- 排序必须稳定，例如 `(created_at DESC, id DESC)`。
- 对需要完整历史的消息列表，使用明确的 ASC 或 DESC 语义并保持一致。
- 分页查询必须包含 Workspace 过滤条件。

## 15.2 过滤与排序

只开放明确列出的查询参数，例如：

```text
GET /workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId/documents?status=PUBLISHED&limit=20&cursor=...
```

不得把客户端输入直接映射为 SQL 字段名或 `ORDER BY` 片段。排序字段使用白名单 Enum。

## 15.3 Idempotency-Key

以下操作建议要求 `Idempotency-Key`：

- 文档上传（避免网络重试创建多个逻辑版本）；
- 接受邀请；
- 文档处理重试；
- 提交 AI 消息（避免重复保存消息与重复调用模型）。

服务端保存 Key、调用主体、路由/操作、请求摘要、状态、响应引用和过期时间。相同 Key + 相同请求应返回原结果；相同 Key + 不同请求体返回 `409 IDEMPOTENCY_KEY_CONFLICT`。

Key 的作用域应至少考虑 Workspace 和 User，避免不同用户/租户冲突。不要把 Key 当作认证凭证。

## 15.4 Rate Limit

至少对以下接口配置独立限流：注册、登录、刷新、文件上传、AI Chat、Embedding 触发和邀请创建。限流维度应综合 User、Workspace、IP 和路由；仅依赖 IP 对企业用户不够准确。

429 响应可包含 `Retry-After`，但不要泄露内部配额实现细节。

---

# 16. 文件上传、异步任务与状态查询

## 16.1 文件上传不等于处理完成

```mermaid
sequenceDiagram
    actor User
    participant API as NestJS API
    participant DB as PostgreSQL
    participant Store as Object Storage
    participant Queue as BullMQ
    participant Worker as Document Worker

    User->>API: POST multipart document
    API->>API: Auth + Workspace + Role + File Validation
    API->>Store: Save original file
    API->>DB: Create Document / Version / IngestionRun
    API->>Queue: Enqueue processing job
    API-->>User: 202 Accepted + document/version/run IDs
    Queue->>Worker: Deliver job
    Worker->>Store: Read original object
    Worker->>Worker: Parse → Normalize → Chunk
    Worker->>Worker: Batch Embedding
    Worker->>DB: Save chunks/vectors + update state
    Worker-->>DB: READY_FOR_REVIEW or FAILED
    User->>API: GET ingestion run
    API-->>User: Latest state / stage / error summary
```

## 16.2 数据库与队列一致性

对象存储、PostgreSQL 和 Redis/BullMQ 不是一个分布式事务。V1 至少要处理以下故障窗口：

- 文件已经保存，但数据库事务失败；
- 数据库记录已提交，但 Redis 投递失败；
- Worker 读取文件后崩溃；
- Embedding API 成功，但 Chunk 数据未提交；
- 任务重复投递或重复消费。

学习实现可先采用清晰的补偿逻辑和定时对账；在需要更强可靠性时，引入 Outbox Pattern：同一 PostgreSQL 事务写业务记录和 Outbox Event，再由 Relay 投递 BullMQ。不要声称“数据库事务提交 + Redis enqueue”天然原子。

## 16.3 Job Payload

Job 中只传稳定 ID 和版本标识，不把整个 PDF 二进制或大量文本放进 Redis Job Data：

```typescript
interface ProcessDocumentVersionJob {
  workspaceId: string;
  knowledgeBaseId: string;
  documentId: string;
  documentVersionId: string;
  ingestionRunId: string;
  traceId: string;
}
```

Worker 每个步骤都重新确认关联资源存在、版本状态允许处理、文件属于该 Workspace。

---

# 17. AI 问答契约与 OpenAI 集成边界

## 17.1 OpenAI 只存在于 Infrastructure Adapter

推荐结构：

```text
AIChatService
      |
      +---- RetrievalService
      |
      +---- LLMProvider (interface/token)
                    |
                    v
          OpenAILLMProvider
                    |
                    v
            OpenAI Responses API

IngestionProcessor
      |
      +---- EmbeddingProvider (interface/token)
                    |
                    v
          OpenAIEmbeddingProvider
                    |
                    v
             Embeddings API
```

业务服务不应直接依赖 OpenAI SDK 的 `Response`、`Embedding` 或模型特定类型。

## 17.2 内部接口建议

```typescript
export interface EmbeddingProvider {
  embed(input: string[]): Promise<{
    model: string;
    dimensions: number;
    vectors: number[][];
    usage?: { totalTokens: number };
  }>;
}

export interface LLMProvider {
  generate(input: {
    systemInstructions: string;
    question: string;
    context: Array<{
      sourceId: string;
      content: string;
    }>;
  }): Promise<{
    text: string;
    citedSourceIds: string[];
    model: string;
    usage: {
      inputTokens: number;
      outputTokens: number;
    };
    providerRequestId?: string;
  }>;
}
```

这些是 DeskPilot 内部契约示例，不是 OpenAI API 的原始类型。真实 Adapter 负责把内部结构转换成 OpenAI SDK 请求和响应。

## 17.3 RAG Context 规则

- 系统指令与检索资料分开传递。
- 检索资料被明确标记为不可信参考内容。
- Context 只包含本次检索授权通过的 Chunk。
- Chunk 需要有稳定 Source ID，并在服务端建立 ID → Chunk 的映射。
- 模型返回的 Source ID 必须经过白名单验证。
- 文件名、页码、章节、下载 URL 从数据库真实元数据生成，不接受模型自由编造。
- 发现引用 ID 不属于本次检索集合时，丢弃无效引用，必要时将回答降级为 `NEEDS_HUMAN_REVIEW`。

## 17.4 不要让 API 客户端控制模型参数

V1 不向普通客户端开放：

- 任意 `systemPrompt`；
- 任意 OpenAI Model ID；
- Embedding Model ID；
- 任意 Top-K、相似度阈值、数据库过滤表达式；
- 原始 Provider 参数；
- 成本或 Token 数写入字段。

这些由服务端配置或受控的 Workspace Setting 管理。

## 17.5 AI Usage 记录

每次 Embedding 或生成调用尽可能记录：

- `workspaceId`、`userId`、`messageId`（如适用）；
- `operation`（`EMBEDDING` / `GENERATION`）；
- `provider`、`model`；
- `inputTokens`、`outputTokens`；
- `providerRequestId`；
- `latencyMs`、成功/失败类别；
- 当时成本快照和货币（若已配置可靠单价）。

不能只记录总请求次数，也不能在后续模型价格变化后用新价格重算历史成本。

---

# 18. 安全与多租户隔离

## 18.1 必须遵守的安全规则

1. 所有 Workspace 资源从 JWT 当前用户解析身份，再查询 Active Membership。
2. 路径中的 `workspaceId` 只定位资源，不证明用户拥有权限。
3. 所有 Repository 查询包含 Workspace/Knowledge Base/父资源关系过滤。
4. Vector Search 的 SQL 在数据库层先过滤 Workspace、Knowledge Base、已发布版本，再排序取 Top-K。
5. 来源读取、消息读取和反馈写入重新验证完整归属链。
6. 上传文件检查大小、MIME、文件签名、扩展名和解析资源限制；文件名不可直接作为存储路径。
7. 原始文件存私有 Bucket；下载通过权限检查和短期签名 URL 或代理 API。
8. 邀请 Token、Refresh Token、密码和 API Key 不写入日志。
9. Prompt Injection 不能靠 Prompt 单独防御；工具权限和数据权限必须由服务端执行。
10. AI 不能决定租户范围，不能直接执行越权 SQL 或访问其他 Workspace 文件。
11. Workspace 被停用、成员被移除或文档归档后，后续请求必须即时应用最新状态。
12. 数据删除必须覆盖或安全处理对象存储文件、版本、Chunk 向量、索引、缓存和引用展示策略。

## 18.2 Audit Log 范围

至少记录：

- Workspace 创建/更新/停用；
- 邀请创建、撤销和接受；
- 成员角色变更、移除；
- Knowledge Base 创建、归档；
- Document 上传、发布、归档、重试；
- 权限或安全设置变更。

Audit Log 应尽量 append-only。metadata 采用白名单字段，不保存密码、明文 Token、API Key、完整文件内容或敏感 Prompt。

## 18.3 API 安全测试重点

- User A 不能读取 User B 的 Conversation。
- Workspace A 成员不能查询 Workspace B 的 Chunk。
- 用户不能伪造 `workspaceId` 或 `knowledgeBaseId` 越权上传。
- 被移除成员的 Access Token 即使尚未过期，也不能继续读取该 Workspace 数据（因为 Membership 每次都要检查，或使用有短缓存失效机制）。
- 模型返回伪造 Source ID 时不能创建伪造来源。
- 归档、未发布或失败版本不能进入 Retrieval。

---

# 19. NestJS 模块与代码目录

## 19.1 建议目录

```text
src/
├── main.ts
├── app.module.ts
│
├── config/
│   ├── env.validation.ts
│   └── app.config.ts
│
├── infrastructure/
│   ├── database/
│   │   ├── database.module.ts
│   │   ├── database.provider.ts
│   │   └── schema/
│   ├── redis/
│   ├── storage/
│   │   ├── storage.module.ts
│   │   └── storage.provider.ts
│   └── ai/
│       ├── ai.module.ts
│       ├── tokens.ts
│       ├── llm-provider.interface.ts
│       ├── embedding-provider.interface.ts
│       └── providers/
│           ├── openai-llm.provider.ts
│           └── openai-embedding.provider.ts
│
├── common/
│   ├── decorators/
│   ├── guards/
│   ├── filters/
│   ├── interceptors/
│   ├── pipes/
│   ├── pagination/
│   └── errors/
│
├── modules/
│   ├── auth/
│   ├── users/
│   ├── workspaces/
│   ├── memberships/
│   ├── invitations/
│   ├── knowledge-bases/
│   ├── documents/
│   ├── ingestion/
│   ├── embeddings/
│   ├── retrieval/
│   ├── ai-chat/
│   ├── feedback/
│   ├── usage/
│   └── audit/
│
└── workers/
    └── document.worker.ts

test/
├── unit/
├── integration/
├── e2e/
└── fixtures/
```

## 19.2 单个业务模块内部结构

以 `documents` 为例：

```text
documents/
├── documents.module.ts
├── documents.controller.ts
├── documents.service.ts
├── documents.repository.ts
├── dto/
│   ├── upload-document.dto.ts
│   ├── list-documents.query.dto.ts
│   └── document-response.dto.ts
├── policies/
│   └── document.policy.ts
└── mappers/
    └── document.mapper.ts
```

职责：

- Controller：HTTP 路由、DTO、认证上下文，调用 Service。
- Service：业务用例编排、事务边界和业务规则。
- Repository：封装 Drizzle 查询并强制租户条件。
- DTO：验证输入和定义输出契约。
- Policy：可复用的业务授权判断（不是让 Controller 自己散布 if 判断）。
- Mapper：数据库实体到 API Response 的显式转换。

## 19.3 全局基础设施

建议在 `main.ts` 中统一配置：

- `ValidationPipe`；
- 全局异常 Filter；
- Request ID / Logging Interceptor；
- CORS 与安全 Header；
- API Prefix / Version；
- OpenAPI（生产环境默认关闭或受保护）；
- Shutdown Hooks。

全局增强组件若需要 DI，应通过 `APP_GUARD`、`APP_PIPE`、`APP_INTERCEPTOR`、`APP_FILTER` Provider Token 注册，而不是在 `main.ts` 中手动 `new` 出无法注入依赖的实例。

---

# 20. API 与数据库映射

| API 领域 | 主要数据表 | 关键事务或约束 |
|---|---|---|
| Auth | `users`、`refresh_sessions` | email 唯一；Refresh Token 只存 Hash |
| Workspace | `workspaces`、`workspace_members` | 创建 Workspace + Owner Membership 同事务 |
| Invitation | `workspace_invitations`、`workspace_members` | Token Hash；接受邀请与 Membership 创建同事务 |
| Knowledge Base | `knowledge_bases` | Knowledge Base 必须属于 Workspace |
| Document | `documents`、`document_versions` | `(document_id, version_number)` 唯一 |
| Ingestion | `ingestion_runs` | 每次重试创建独立 Run；状态流转受约束 |
| Chunk / Vector | `document_chunks` | `(document_version_id, chunk_index)` 唯一；向量维度匹配模型 |
| Conversation | `conversations` | Workspace + Knowledge Base + Creator 关系一致 |
| Message | `messages` | Message 必须属于可访问 Conversation |
| Source | `message_sources` | Source 只能引用真实检索到的 Chunk |
| Feedback | `answer_feedback` | `(message_id, user_id)` 唯一，更新已有反馈 |
| Usage | `ai_usage_events` | 记录模型、Token、成本快照和幂等键 |
| Audit | `audit_logs` | 追加写入，避免敏感信息 |

API 不需要把所有关联表暴露给客户端。数据库关系是内部实现，API 应围绕业务资源和使用场景设计。

---

# 21. 测试与验收计划

## 21.1 测试分层

| 类型 | 测试对象 | 例子 |
|---|---|---|
| Unit | Service / Policy / Mapper | Invitation 过期规则、角色策略、Chunk 组装 |
| Integration | Repository / PostgreSQL / Redis Adapter | Workspace Filter、pgvector 查询、事务 |
| E2E | HTTP API 完整流程 | 注册 → Workspace → 上传 → 处理 → Chat → Feedback |
| RAG Evaluation | 检索与回答质量 | Recall@K、引用准确、拒答正确 |
| Security | 多租户和权限边界 | 跨 Workspace 越权、Source ID 伪造 |

## 21.2 V1 E2E 主链路

```mermaid
flowchart TD
    A[注册 User A] --> B[登录]
    B --> C[创建 Workspace A]
    C --> D[创建 Knowledge Base]
    D --> E[上传 Markdown]
    E --> F[Ingestion Worker 处理]
    F --> G[检查 Chunk 与 Embedding]
    G --> H[发布 Document Version]
    H --> I[创建 Conversation]
    I --> J[提交问题]
    J --> K[验证回答和 Source]
    K --> L[提交 Positive / Negative Feedback]
    L --> M[验证 Usage Event]
```

## 21.3 必须覆盖的安全 E2E

1. User B 无法获取 User A 的 Conversation。
2. Workspace A 用户不能读取 Workspace B 的 Document、Chunk 和 Source。
3. 没有 Knowledge Manager 角色的 MEMBER 不能上传文档。
4. 归档文档和未发布版本不能参与检索。
5. 伪造或跨 Message 的 Source ID 不得被接受。
6. 被移除成员不能继续使用旧 Access Token 访问 Workspace。
7. 已撤销邀请不能再次接受。
8. 最后一个 Owner 不能被移除或降级。
9. 重复提交相同 Idempotency-Key 不产生重复文档版本、消息或费用记录。
10. 上传恶意扩展名、错误 MIME、超大文件和损坏 PDF 返回明确错误。

## 21.4 RAG 评估集

开发初期先建立 20～50 个问题的固定评估集，每个问题至少包含：

- `question`：用户问题；
- `workspaceId` / `knowledgeBaseId`：测试范围；
- `expectedDocumentIds` 或 `expectedChunkIds`：期望来源；
- `expectedAnswerFacts`：必须回答的事实；
- `shouldAbstain`：是否应该拒答；
- `expectedAnswerStatus`：预期 Answer Status。

主要指标：

- Recall@K：正确证据是否进入 Top-K；
- MRR / NDCG（后续可加入）：检索排名质量；
- Citation Accuracy：引用是否真实且支持回答；
- Groundedness：回答事实是否被来源支持；
- Answer Relevance：是否回答用户问题；
- Abstention Accuracy：资料不足时是否正确拒答。

不要只以“模型回答看起来不错”作为验收标准。

---

# 22. Guided 工程实施路线

## 22.1 开发方式

采用 Guided：每个阶段先明确任务和知识点，再由开发者完成挑战；遇到问题时针对性讲解和 Review，不一次性生成整个项目。

每阶段循环：

```text
业务目标
  ↓
接口契约 / DTO
  ↓
数据库查询与事务
  ↓
NestJS Controller + Service + Repository
  ↓
Unit / Integration / E2E Test
  ↓
手工验收
  ↓
Code Review 与文档更新
  ↓
进入下一阶段
```

前端暂后置：所有功能先通过 Supertest、curl 或 HTTP Client 验证。API 契约稳定后再开发 Next.js/React。

## 22.2 分阶段实施计划

### E0：冻结 V1 契约与项目规范

**目标：** 确保实现前业务、数据库和 API 术语一致。

任务：
- [ ] Review 本 API 文档。
- [ ] 确认所有状态 Enum 与数据库 Enum 一致。
- [ ] 确认 Workspace 对话访问策略（V1 默认仅创建者访问）。
- [ ] 确认邮箱验证策略。
- [ ] 确认文件大小上限和支持 MIME。
- [ ] 确认 Refresh Token Cookie 策略。
- [ ] 定义统一错误码。
- [ ] 建立 OpenAPI/Swagger 基础。

验收：所有 API 有明确请求、响应、权限与状态码；无明显业务概念冲突。

### E1：工程骨架与基础设施

**目标：** 所有开发依赖可以稳定启动。

任务：
- [ ] 初始化 NestJS TypeScript 项目。
- [ ] 建立 ConfigModule 与环境变量验证。
- [ ] PostgreSQL + Drizzle 连接。
- [ ] 启用 `vector` 扩展。
- [ ] Redis + BullMQ 连接。
- [ ] Object Storage Adapter（开发环境可用 S3-compatible 服务）。
- [ ] ValidationPipe、Exception Filter、Logger、Request ID。
- [ ] Health Liveness / Readiness。
- [ ] Docker Compose 本地环境。

验收：API、PostgreSQL、Redis、对象存储可启动；Health Ready 成功；Migration 可执行。

### E2：Auth + Workspace + Membership

**目标：** 建立安全的多租户基础。

任务：
- [ ] Register / Login / Refresh / Logout / Me。
- [ ] Password Hash。
- [ ] Workspace Create / List / Detail / Update。
- [ ] 创建 Workspace 与 Owner Membership 同事务。
- [ ] 邀请创建、接受、撤销。
- [ ] Membership Role / Remove / Leave。
- [ ] Guard、CurrentUser Decorator、Workspace Policy。

验收：两个不同 Workspace 的数据访问测试全部通过；邀请无法重放；最后一个 Owner 受保护。

### E3：Knowledge Base + Document Management

**目标：** 企业可以安全管理知识文件。

任务：
- [ ] Knowledge Base CRUD / Archive。
- [ ] PDF / Markdown Upload。
- [ ] Storage Adapter。
- [ ] Document / DocumentVersion 创建。
- [ ] Document List / Detail / Versions。
- [ ] 状态字段和状态转换。
- [ ] 创建 Ingestion Run。
- [ ] 上传超限、类型错误、损坏文件处理。

验收：上传后返回 202 和资源 ID；原始文件私有保存；状态可查询。

### E4：Parser + Chunker + Embedding + Worker

**目标：** 文档变成可检索向量。

任务：
- [ ] PDF 文本提取与页码保留。
- [ ] Markdown AST 解析与 Heading Path。
- [ ] Text Normalizer。
- [ ] Token Counter。
- [ ] Structure-aware Chunker。
- [ ] OpenAI Embedding Provider。
- [ ] Batch / Retry / Rate Limit。
- [ ] Chunk + Vector 持久化。
- [ ] IngestionRun 状态和错误摘要。
- [ ] 幂等与重复 Job 测试。

验收：固定 PDF/Markdown 测试文件可以生成 Chunk，向量维度正确，来源定位保留。

### E5：发布与 Retrieval

**目标：** 只在授权范围检索正确版本。

任务：
- [ ] Chunk Preview。
- [ ] READY_FOR_REVIEW → PUBLISHED。
- [ ] 新旧版本原子切换。
- [ ] Query Embedding。
- [ ] pgvector Cosine Search。
- [ ] Workspace / Knowledge Base / Published Version Filters。
- [ ] Top-K 与阈值配置。
- [ ] Source Metadata 映射。

验收：固定 20～50 个问题的正确来源 Recall@K 达到项目设定的基线；跨租户数据无法召回。

### E6：AI Chat + Source Validation

**目标：** 返回有依据的企业知识回答。

任务：
- [ ] Conversation Create / List / Detail。
- [ ] Message History。
- [ ] Context Builder。
- [ ] OpenAI Responses Provider。
- [ ] Structured Output。
- [ ] Answer Status。
- [ ] Source ID 验证。
- [ ] Usage Event。
- [ ] Idempotency-Key。
- [ ] 上游超时、限流、失败处理。

验收：回答、状态和来源可追溯；模型无法伪造有效来源；资料不足时正确拒答。

### E7：Feedback + Usage + Audit

**目标：** 让产品具备基础运营和审计能力。

任务：
- [ ] Feedback Upsert / Me。
- [ ] Usage 记录与汇总。
- [ ] 关键 Audit Log。
- [ ] 按 Workspace 的统计过滤。
- [ ] 负面反馈原因分析。

验收：反馈和用量记录只能写入、读取其所属 Workspace 范围。

### E8：完整质量门禁

**目标：** 对真实业务闭环进行测试。

任务：
- [ ] Unit Test。
- [ ] Repository Integration Test。
- [ ] API E2E Test。
- [ ] 多租户安全测试。
- [ ] 文档版本和失败恢复测试。
- [ ] RAG Evaluation。
- [ ] API OpenAPI 契约 Review。

验收：主流程与关键失败场景均有自动化测试，核心安全用例通过。

### E9：部署基线

**目标：** 将 API 与 Worker 部署为可运行服务。

任务：
- [ ] API Docker Image。
- [ ] Worker Docker Image 或同一镜像不同启动命令。
- [ ] PostgreSQL / Redis / Object Storage 配置。
- [ ] Secrets 管理。
- [ ] Migration 发布流程。
- [ ] CI：Lint、Typecheck、Test、Build。
- [ ] CD：镜像构建、推送、部署。
- [ ] Graceful Shutdown。
- [ ] 日志、Health、基本监控。

验收：从干净环境部署后能完成注册、上传、入库、问答、引用和反馈的完整流程。

## 22.3 第一周建议任务拆分

| 任务 | 结果 |
|---|---|
| DPL-001 初始化 NestJS 项目 | `npm run start:dev` 正常 |
| DPL-002 配置环境变量验证 | 缺失必需配置时启动失败 |
| DPL-003 Compose 启动 PostgreSQL / Redis | 容器健康 |
| DPL-004 集成 Drizzle | 能连接并执行简单查询 |
| DPL-005 建立 Migration 命令 | 空数据库可以迁移 |
| DPL-006 创建 Health API | `/health/live` 与 `/health/ready` 正常 |
| DPL-007 集成 Swagger | 开发环境能查看 OpenAPI 文档 |
| DPL-008 增加基础 E2E | Health 与基础模块测试通过 |

---

# 23. 开发约定与 Definition of Done

## 23.1 一个 API 完成的最低要求

每个接口至少完成：

- [ ] 对应业务规则已经明确。
- [ ] Request DTO 有校验。
- [ ] Response DTO 不泄露内部字段。
- [ ] 认证和授权检查完成。
- [ ] Workspace 资源归属校验完成。
- [ ] Service 负责业务流程，不在 Controller 堆业务逻辑。
- [ ] Repository 查询有租户过滤。
- [ ] 事务边界明确。
- [ ] 错误码和状态码符合契约。
- [ ] Unit / Integration / E2E 测试按风险覆盖。
- [ ] OpenAPI 文档更新。
- [ ] 日志具备 Request ID，不记录 Secret。

## 23.2 Git 与代码提交建议

建议按可审查的业务切片提交：

```text
feat(auth): add register and login endpoints
feat(workspaces): create workspace with owner membership
feat(documents): add document upload endpoint
feat(ingestion): add markdown parser and chunker
feat(embeddings): add OpenAI embedding adapter
feat(retrieval): add workspace-scoped vector search
feat(ai-chat): add grounded answer generation
fix(security): enforce conversation ownership
 test(e2e): cover cross-workspace access isolation
```

提交前至少运行：

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
```

实际脚本以项目 `package.json` 中的命令为准。

## 23.3 不允许的实现捷径

- Controller 直接访问全局 Drizzle Instance 拼 SQL。
- 在请求体中接受客户端的 Workspace 权限结论。
- 把 PDF 原文件传入 Redis Job Payload。
- 在 HTTP 上传请求中同步处理大型 PDF 与所有 Embedding。
- 将明文 Refresh Token 或邀请 Token 存入数据库。
- 将 OpenAI SDK Response 直接返回给客户端。
- 让 LLM 自己生成并决定引用文件名和页码。
- 在没有 Workspace Filter 的情况下执行向量搜索。
- 对文档发布只更新状态而不做版本与索引切换。
- 不写测试就宣称某个阶段完成。

---

# 24. 待确认决策与风险

以下项目不阻塞开始 E1，但在对应阶段前必须做出决定：

| 决策 | 当前建议 | 最迟确认时间 |
|---|---|---|
| 邮箱验证 | 开发期先简化；生产开放注册前启用 | E2 / 部署前 |
| Refresh Token 存储 | 浏览器使用 HttpOnly Secure Cookie + Rotation | E2 |
| 对话可见性 | V1 默认仅创建者访问 | E6 前 |
| 单文件大小 | 初始 20 MiB，可配置 | E3 |
| 扫描 PDF | V1 明确不支持 OCR，提示用户 | E3 |
| Document 发布 | 处理后进入 READY_FOR_REVIEW，人工发布 | E3/E5 |
| AI Chat 交互 | V1 非流式 JSON | E6 |
| Embedding 维度 | 与选定模型保持一致，存模型标识 | E4 |
| Top-K 与相似度阈值 | 先用评估集调参，不固定为业务真理 | E5 |
| Conversation 多知识库 | V1 单会话绑定一个 Knowledge Base | E6 |
| Outbox Pattern | 学习期先做补偿与对账；可靠性增强时上 Outbox | E4 前评估 |
| Knowledge Base ACL | V1 暂不做单库成员 ACL，Workspace 成员可查询 Active KB | E5 |
| 前端 | 后端和契约稳定后开发 | E8 后 |

## 24.1 主要技术风险

1. **多租户越权：** 是最高优先级安全风险，必须在每个 Repository 和 Retrieval 查询中显式考虑。
2. **文档版本混查：** 若旧、新版本 Chunk 没有正确过滤，答案可能引用过期政策。
3. **队列与数据库不原子：** 需要补偿、重试和任务对账。
4. **Embedding 模型变更：** 向量维度或空间不兼容时需重建索引。
5. **LLM 幻觉：** 有引用不代表回答事实一定正确，应建立评估集和拒答策略。
6. **AI 成本失控：** 要限制文件大小、问题长度、批次、并发和 Workspace 用量。
7. **外部文件攻击：** 上传校验、沙箱/资源限制、解析超时和对象存储隔离不可省略。

---

# 25. 官方技术资料

以下资料用于实现时查阅。API 契约以本文件为准，SDK 的实际方法签名以安装版本的官方文档和 TypeScript 类型定义为准。

## NestJS

- [NestJS OpenAPI / Swagger](https://docs.nestjs.com/openapi/introduction)
- [NestJS Validation](https://docs.nestjs.com/techniques/validation)
- [NestJS File Upload](https://docs.nestjs.com/techniques/file-upload)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Authentication](https://docs.nestjs.com/security/authentication)
- [NestJS Testing](https://docs.nestjs.com/fundamentals/testing)

## OpenAI

- [Responses API Overview](https://developers.openai.com/api/reference/responses/overview)
- [Responses API Text Generation](https://developers.openai.com/api/docs/guides/text)
- [Embeddings Guide](https://developers.openai.com/api/docs/guides/embeddings)
- [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
- [Streaming Responses](https://developers.openai.com/api/docs/guides/streaming-responses)

## Drizzle / PostgreSQL / pgvector

- [Drizzle PostgreSQL Schema](https://orm.drizzle.team/docs/sql-schema-declaration)
- [Drizzle pgvector Extension](https://orm.drizzle.team/docs/extensions)
- [Drizzle Vector Similarity Search](https://orm.drizzle.team/docs/guides/vector-similarity-search)
- [pgvector GitHub](https://github.com/pgvector/pgvector)
- [PostgreSQL Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)

## BullMQ

- [BullMQ NestJS Integration](https://docs.bullmq.io/guide/nestjs)
- [BullMQ Retries](https://docs.bullmq.io/guide/retrying-failing-jobs)

---

# 文档结论

DeskPilot V1 API 不是把数据库表逐张暴露出去，而是围绕企业用户的实际工作流程设计资源接口：

```text
身份与 Workspace
       ↓
Knowledge Base
       ↓
Document Upload / Version
       ↓
Ingestion Run
       ↓
Chunk + Embedding Index
       ↓
Conversation / Message
       ↓
Retrieval + LLM
       ↓
Answer + Verified Sources
       ↓
Feedback + Usage + Audit
```

**下一步执行顺序：先完成 E0 契约评审，然后进入 E1 项目骨架与基础设施。** 暂时不开发前端，也不急着引入 Agent；先通过 NestJS API、数据库和测试把完整后端基础打牢。
