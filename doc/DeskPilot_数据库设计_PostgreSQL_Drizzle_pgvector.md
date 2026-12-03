# DeskPilot 数据库设计文档

> **项目：** DeskPilot — AI 企业知识库与客服知识助手  
> **版本：** V1 数据库设计基线  
> **技术栈：** NestJS + PostgreSQL + Drizzle ORM + pgvector + Redis/BullMQ  
> **文档目标：** 将业务领域与业务规则转化为可实施、可迁移、可测试的关系型数据库设计。

---

## 目录

1. [设计目标与范围](#1-设计目标与范围)
2. [设计原则与关键决策](#2-设计原则与关键决策)
3. [系统数据架构](#3-系统数据架构)
4. [核心实体与关系](#4-核心实体与关系)
5. [数据表总览](#5-数据表总览)
6. [用户、Workspace 与成员关系](#6-用户workspace-与成员关系)
7. [知识库、文档与版本](#7-知识库文档与版本)
8. [Chunk、Embedding 与向量检索](#8-chunkembedding-与向量检索)
9. [对话、消息、引用与反馈](#9-对话消息引用与反馈)
10. [用量统计与审计](#10-用量统计与审计)
11. [关键 Drizzle Schema 示例](#11-关键-drizzle-schema-示例)
12. [索引与查询设计](#12-索引与查询设计)
13. [多租户隔离与数据安全](#13-多租户隔离与数据安全)
14. [事务边界与一致性](#14-事务边界与一致性)
15. [文档处理与数据库状态流转](#15-文档处理与数据库状态流转)
16. [RAG 检索 SQL 与数据流](#16-rag-检索-sql-与数据流)
17. [迁移、种子数据与环境管理](#17-迁移种子数据与环境管理)
18. [删除、归档与数据保留](#18-删除归档与数据保留)
19. [测试与验收标准](#19-测试与验收标准)
20. [实施顺序与开发任务](#20-实施顺序与开发任务)
21. [常见设计错误](#21-常见设计错误)
22. [待确认决策](#22-待确认决策)
23. [官方参考资料](#23-官方参考资料)

---

# 1. 设计目标与范围

DeskPilot V1 是一个面向小型 SaaS 企业团队的 AI 知识助手。企业创建 Workspace，邀请成员，上传 PDF/Markdown 文档，系统将文档解析、切分和向量化；成员向知识库提问，系统检索相关片段，调用 LLM 生成回答并展示真实来源，用户可以评价回答。

数据库需要支持以下业务能力：

- 多租户：多个企业共享同一个应用和数据库，但不能访问彼此的数据。
- 企业成员：同一个用户可以加入多个 Workspace，在不同 Workspace 中拥有不同角色。
- 知识库管理：一个 Workspace 可以拥有多个 Knowledge Base。
- 文档管理：保存原文件元数据、文档版本、处理状态和处理错误。
- RAG：保存 Chunk、Embedding、检索来源和模型用量。
- 对话：保存 Conversation、User Message、Assistant Message。
- 引用：回答引用的文档片段必须可追溯到真实 Document Version 和 Chunk。
- 反馈：成员可以对 AI 回答点赞、点踩并填写意见。
- 运营审计：记录关键操作和 AI 调用成本所需的基础数据。

## 1.1 V1 不做什么

以下功能暂不纳入第一版数据库核心范围：

- 完整工单/客服 Ticket 系统。
- 外部客户门户和多渠道客服接入。
- 复杂审批流和自定义工作流引擎。
- 计费支付、发票和订阅账单。
- 多模态图片/视频向量检索。
- 多模型、多维度 Embedding 同时在线检索。
- 企业级数据仓库和复杂 BI。

设计应为后续扩展留出空间，但不能为尚未验证的需求过度建模。

---

# 2. 设计原则与关键决策

## 2.1 关系型数据是业务事实的唯一可信来源

PostgreSQL 保存用户、租户关系、文档元数据、版本、处理状态、Chunk、对话、引用、反馈和用量记录。Redis/BullMQ 负责队列协调与临时缓存，不作为业务数据的唯一存储。

## 2.2 文件本体不放在 PostgreSQL

PDF 和 Markdown 原文件放在 S3 兼容对象存储。PostgreSQL 只保存 `storage_key`、文件名、MIME、大小、SHA-256、版本和处理状态。

## 2.3 Workspace 是租户边界

业务表应尽可能带有 `workspace_id`，便于授权过滤、查询和未来 RLS 策略。每次操作都要从已认证用户的 Membership 中确认 Workspace 权限，不能信任客户端直接传来的 Workspace ID。

## 2.4 文档与文档版本分离

`documents` 表代表一个逻辑文档，例如“退款政策”；`document_versions` 代表该文档的具体上传版本。新版本重新解析和向量化，不覆盖旧版本。只有已发布版本可以参与 RAG 检索。

## 2.5 Chunk 与 Embedding 在 V1 采用一对一

V1 固定使用一个 Embedding 模型和维度，建议初始选择 `text-embedding-3-small` 的 1536 维输出。将向量直接放在 `document_chunks.embedding` 中，降低查询复杂度。模型名、维度、版本仍然作为元数据保存。

> 如果将来需要同时保留多个 Embedding 模型、不同维度或进行平滑重建索引，再拆分为 `chunk_embeddings` 表，或为不同维度建立独立向量表。不要把不同维度的向量混在一个固定维度列中。

## 2.6 金额和计费字段使用精确类型

如果未来增加计费，金额使用 `NUMERIC/DECIMAL`，不要用浮点数。Token 数使用整数。成本可保存为 `NUMERIC(20, 10)` 或最小货币单位整数，并记录价格快照及计价币种。

## 2.7 约束优先于“只在代码里判断”

唯一性、非空、正数、外键等规则尽可能用数据库约束表达。业务服务仍然要做友好校验，但数据库约束是最后一道一致性防线。

---

# 3. 系统数据架构

```mermaid
flowchart TB
    subgraph App[DeskPilot NestJS]
      AUTH[Auth / Workspace / Membership]
      DOC[Documents / Ingestion]
      CHAT[AI Chat / Retrieval]
      USAGE[Feedback / Usage / Audit]
    end

    AUTH --> PG[(PostgreSQL)]
    DOC --> OBJ[(S3-compatible Object Storage)]
    DOC --> Q[BullMQ Queue]
    Q --> R[(Redis)]
    Q --> W[Document Worker]
    W --> OBJ
    W --> PG
    CHAT --> PG
    CHAT --> LLM[Embedding / LLM APIs]
    USAGE --> PG
```

数据流：

1. 用户注册并创建 Workspace，业务身份和成员关系进入 PostgreSQL。
2. 用户上传文档，原文件进入对象存储，文档元数据写入 PostgreSQL。
3. 后端创建 Ingestion Run 并投递 BullMQ Job。
4. Worker 读取对象存储文件，解析、切分、生成 Embedding，将 Chunk 保存到 PostgreSQL。
5. 用户提问，后端验证 Workspace 权限，生成查询向量并进行向量检索。
6. LLM 生成回答，后端保存消息、真实引用关系和用量。
7. 用户评价回答，反馈进入 PostgreSQL。

---

# 4. 核心实体与关系

```mermaid
erDiagram
    USERS ||--o{ WORKSPACE_MEMBERS : joins
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : contains
    WORKSPACES ||--o{ WORKSPACE_INVITATIONS : issues
    WORKSPACES ||--o{ KNOWLEDGE_BASES : owns
    KNOWLEDGE_BASES ||--o{ DOCUMENTS : contains
    DOCUMENTS ||--o{ DOCUMENT_VERSIONS : has
    DOCUMENT_VERSIONS ||--o{ INGESTION_RUNS : processed_by
    DOCUMENT_VERSIONS ||--o{ DOCUMENT_CHUNKS : split_into
    WORKSPACES ||--o{ CONVERSATIONS : owns
    KNOWLEDGE_BASES ||--o{ CONVERSATIONS : scopes
    CONVERSATIONS ||--o{ MESSAGES : contains
    MESSAGES ||--o{ MESSAGE_SOURCES : cites
    DOCUMENT_CHUNKS ||--o{ MESSAGE_SOURCES : cited_by
    MESSAGES ||--o{ ANSWER_FEEDBACK : receives
    WORKSPACES ||--o{ AI_USAGE_EVENTS : consumes
    WORKSPACES ||--o{ AUDIT_LOGS : records

    USERS {
      uuid id PK
      varchar email UK
      varchar password_hash
    }
    WORKSPACES {
      uuid id PK
      varchar name
      varchar slug UK
    }
    WORKSPACE_MEMBERS {
      uuid id PK
      uuid workspace_id FK
      uuid user_id FK
      varchar role
      varchar status
    }
    KNOWLEDGE_BASES {
      uuid id PK
      uuid workspace_id FK
      varchar name
      varchar status
    }
    DOCUMENTS {
      uuid id PK
      uuid workspace_id FK
      uuid knowledge_base_id FK
      varchar title
      varchar status
    }
    DOCUMENT_VERSIONS {
      uuid id PK
      uuid document_id FK
      integer version_no
      varchar storage_key
      varchar status
      varchar checksum_sha256
    }
    INGESTION_RUNS {
      uuid id PK
      uuid document_version_id FK
      varchar status
      varchar stage
      integer attempt_count
    }
    DOCUMENT_CHUNKS {
      uuid id PK
      uuid document_version_id FK
      integer chunk_index
      text content
      vector embedding
    }
    CONVERSATIONS {
      uuid id PK
      uuid workspace_id FK
      uuid knowledge_base_id FK
      uuid created_by FK
    }
    MESSAGES {
      uuid id PK
      uuid conversation_id FK
      varchar role
      text content
    }
    MESSAGE_SOURCES {
      uuid id PK
      uuid message_id FK
      uuid chunk_id FK
      integer rank
    }
    ANSWER_FEEDBACK {
      uuid id PK
      uuid message_id FK
      uuid user_id FK
      varchar rating
    }
    AI_USAGE_EVENTS {
      uuid id PK
      uuid workspace_id FK
      varchar operation
      varchar model
      integer input_tokens
      integer output_tokens
    }
    AUDIT_LOGS {
      uuid id PK
      uuid workspace_id FK
      uuid actor_user_id FK
      varchar action
    }
```

这张图是逻辑关系图。实际物理 Schema 还需要考虑复合外键、索引、删除策略和租户隔离。

---

# 5. 数据表总览

| 分类 | 表名 | 用途 | V1 |
|---|---|---|---|
| Identity | `users` | 用户账户 | 必须 |
| Tenant | `workspaces` | 企业工作空间 | 必须 |
| Tenant | `workspace_members` | 用户与 Workspace 关系及角色 | 必须 |
| Tenant | `workspace_invitations` | 邀请链接及状态 | 必须 |
| Knowledge | `knowledge_bases` | 企业知识库 | 必须 |
| Knowledge | `documents` | 逻辑文档 | 必须 |
| Knowledge | `document_versions` | 文档版本和对象存储信息 | 必须 |
| Pipeline | `ingestion_runs` | 每次入库处理任务状态 | 必须 |
| RAG | `document_chunks` | 切分后的文本及向量 | 必须 |
| Chat | `conversations` | 对话会话 | 必须 |
| Chat | `messages` | 用户和 AI 消息 | 必须 |
| Chat | `message_sources` | AI 回答引用来源 | 必须 |
| Feedback | `answer_feedback` | 点赞、点踩和意见 | 必须 |
| Metering | `ai_usage_events` | 模型调用与 Token 用量 | 建议 |
| Audit | `audit_logs` | 重要操作审计 | 建议 |
| Auth | `refresh_sessions` | Refresh Token 会话及撤销 | 若采用 Refresh Token 则必须 |

---

# 6. 用户、Workspace 与成员关系

## 6.1 `users`

保存平台级身份，不保存某个 Workspace 内的角色。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | 用户 ID |
| `email` | VARCHAR(320) | NOT NULL, UNIQUE | 统一转小写后保存 |
| `password_hash` | TEXT | NOT NULL | Argon2id/bcrypt 哈希，不保存明文 |
| `display_name` | VARCHAR(120) | 可空 | 显示名称 |
| `avatar_url` | TEXT | 可空 | 头像 URL |
| `status` | VARCHAR(20) | NOT NULL | active/disabled/pending |
| `email_verified_at` | TIMESTAMPTZ | 可空 | 邮箱验证时间 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |
| `updated_at` | TIMESTAMPTZ | NOT NULL | 更新时间 |

规则：

- Email 在平台级唯一。
- 应用层对邮箱 trim 并小写化；必要时可使用 `citext` 或表达式唯一索引。
- 删除用户前要处理其 Workspace 所有权、对话和审计记录，不能简单级联删除全部业务数据。

## 6.2 `workspaces`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | Workspace ID |
| `name` | VARCHAR(160) | NOT NULL | 企业/团队名称 |
| `slug` | VARCHAR(100) | NOT NULL, UNIQUE | URL 友好标识 |
| `owner_user_id` | UUID | FK users.id | 创建/当前 Owner |
| `status` | VARCHAR(20) | NOT NULL | active/suspended/deleted |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |
| `updated_at` | TIMESTAMPTZ | NOT NULL | 更新时间 |

建议为 `slug` 建立唯一约束。Workspace 创建和初始 Owner Membership 插入必须在同一事务中完成。

## 6.3 `workspace_members`

用户与 Workspace 是多对多关系，角色保存在关系表中。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | Membership ID |
| `workspace_id` | UUID | FK | 所属 Workspace |
| `user_id` | UUID | FK | 用户 |
| `role` | VARCHAR(30) | NOT NULL | owner/admin/knowledge_manager/member |
| `status` | VARCHAR(20) | NOT NULL | active/suspended/left |
| `joined_at` | TIMESTAMPTZ | NOT NULL | 加入时间 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |

约束：`UNIQUE(workspace_id, user_id)`，保证用户不会重复加入同一 Workspace。

## 6.4 `workspace_invitations`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | 邀请 ID |
| `workspace_id` | UUID | FK | 目标 Workspace |
| `invited_email` | VARCHAR(320) | NOT NULL | 被邀请邮箱 |
| `token_hash` | TEXT | NOT NULL, UNIQUE | 邀请 Token 的哈希，不保存原始 Token |
| `role` | VARCHAR(30) | NOT NULL | 接受邀请后的角色 |
| `status` | VARCHAR(20) | NOT NULL | pending/accepted/expired/revoked |
| `expires_at` | TIMESTAMPTZ | NOT NULL | 过期时间 |
| `accepted_by_user_id` | UUID | FK users.id, 可空 | 接受邀请的人 |
| `accepted_at` | TIMESTAMPTZ | 可空 | 接受时间 |
| `created_by` | UUID | FK users.id | 邀请创建者 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |

邀请 Token 应使用密码学安全随机数生成；数据库只保存 Token Hash。接受邀请时，在事务中锁定邀请行、验证有效期与状态、创建 Membership 并更新邀请状态。

---

# 7. 知识库、文档与版本

## 7.1 `knowledge_bases`

一个 Workspace 可以拥有多个 Knowledge Base，例如“产品使用手册”“售后政策”“内部员工手册”。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | 知识库 ID |
| `workspace_id` | UUID | FK | 所属租户 |
| `name` | VARCHAR(160) | NOT NULL | 知识库名称 |
| `description` | TEXT | 可空 | 描述 |
| `status` | VARCHAR(20) | NOT NULL | active/archived |
| `created_by` | UUID | FK users.id | 创建者 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |
| `updated_at` | TIMESTAMPTZ | NOT NULL | 更新时间 |

约束：建议 `UNIQUE(workspace_id, name)`，具体是否允许大小写不同的重名由产品规则决定。

## 7.2 `documents`

代表一个逻辑文档，而不是一个上传文件版本。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | 文档 ID |
| `workspace_id` | UUID | FK | 租户 ID，冗余保存以便隔离和查询 |
| `knowledge_base_id` | UUID | FK | 所属知识库 |
| `title` | VARCHAR(300) | NOT NULL | 文档标题 |
| `source_filename` | VARCHAR(512) | NOT NULL | 原始文件名 |
| `content_type` | VARCHAR(120) | NOT NULL | MIME 类型 |
| `status` | VARCHAR(30) | NOT NULL | processing/reviewing/published/failed/archived/deleted |
| `created_by` | UUID | FK users.id | 上传者 |
| `deleted_at` | TIMESTAMPTZ | 可空 | 软删除时间 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |
| `updated_at` | TIMESTAMPTZ | NOT NULL | 更新时间 |

建议使用复合外键保证 `knowledge_base_id` 确实属于同一个 `workspace_id`，不要只靠服务层传入两个 ID。

## 7.3 `document_versions`

一个逻辑文档可以有多个版本。每次文件内容变更都创建新版本，而不是覆盖旧版本对象。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | 版本 ID |
| `workspace_id` | UUID | FK | 租户 ID |
| `document_id` | UUID | FK | 逻辑文档 ID |
| `version_no` | INTEGER | NOT NULL | 版本序号，从 1 开始 |
| `storage_key` | TEXT | NOT NULL | 对象存储 Key |
| `original_filename` | VARCHAR(512) | NOT NULL | 原始文件名 |
| `mime_type` | VARCHAR(120) | NOT NULL | MIME |
| `file_size_bytes` | BIGINT | NOT NULL | 文件大小 |
| `checksum_sha256` | CHAR(64) | NOT NULL | 文件 SHA-256 |
| `parser_version` | VARCHAR(100) | 可空 | 解析器版本 |
| `chunking_profile` | VARCHAR(100) | 可空 | Chunking 参数配置版本 |
| `embedding_model` | VARCHAR(120) | 可空 | Embedding 模型名 |
| `status` | VARCHAR(30) | NOT NULL | uploaded/queued/parsing/chunking/embedding/ready_for_review/published/failed/superseded |
| `is_published` | BOOLEAN | NOT NULL DEFAULT false | 是否当前发布版本 |
| `created_by` | UUID | FK users.id | 创建者 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |
| `published_at` | TIMESTAMPTZ | 可空 | 发布时间 |

约束和索引：

- `UNIQUE(document_id, version_no)`。
- 同一文档最多只能有一个 `is_published = true` 的版本，使用部分唯一索引实现。
- 文件大小必须大于 0，并限制在产品允许范围内。
- 可对 `(document_id, checksum_sha256)` 建索引以识别重复上传，但是否阻止重复版本由业务规则决定。

发布流程：新版本完成解析与向量化、审核通过后，在一个数据库事务中撤销旧版本的 `is_published`，再将新版本设为已发布。检索只允许使用当前发布版本。

## 7.4 对象存储注意事项

数据库记录 `storage_key`，不要把公开下载 URL 当作永久存储标识。下载时由服务端验证 Workspace 权限，再生成短时效 Presigned URL。对象存储和 PostgreSQL 无法共享一个本地 ACID 事务，上传失败或数据库写入失败时需要补偿清理。

---

# 8. Chunk、Embedding 与向量检索

## 8.1 `document_chunks`

每一行代表一个可以被检索的文本片段。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | Chunk ID |
| `workspace_id` | UUID | FK | 租户 ID，检索过滤使用 |
| `knowledge_base_id` | UUID | FK | 知识库 ID，检索过滤使用 |
| `document_id` | UUID | FK | 逻辑文档 ID |
| `document_version_id` | UUID | FK | 来源文档版本 |
| `chunk_index` | INTEGER | NOT NULL | 版本内从 0 开始的顺序 |
| `content` | TEXT | NOT NULL | Chunk 文本 |
| `token_count` | INTEGER | NOT NULL | Token 数量估计或实际计数 |
| `heading_path` | TEXT[] 或 JSONB | 可空 | 标题层级，例如 `产品政策 > 退款` |
| `page_start` | INTEGER | 可空 | PDF 起始页 |
| `page_end` | INTEGER | 可空 | PDF 结束页 |
| `char_start` | INTEGER | 可空 | 原文字符起点（可选） |
| `char_end` | INTEGER | 可空 | 原文字符终点（可选） |
| `content_hash` | CHAR(64) | NOT NULL | Chunk 内容哈希 |
| `embedding` | VECTOR(1536) | V1 使用 | Embedding 向量 |
| `embedding_model` | VARCHAR(120) | NOT NULL | 向量模型名 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |

推荐约束：

- `UNIQUE(document_version_id, chunk_index)`，确保一个版本内 Chunk 顺序唯一。
- `token_count > 0`。
- `page_start`、`page_end` 可以为空（Markdown 通常没有页码）。
- `page_start <= page_end`（两者均非空时）。
- `content` 不允许为空。

## 8.2 为什么 Chunk 保存 workspace_id 和 knowledge_base_id？

它们可从 Document 关联得到，属于有意识的冗余字段。好处是向量检索可以直接过滤租户和知识库，减少复杂 Join。

代价是必须防止这些冗余值与父级记录不一致。建议使用复合唯一键和复合外键，例如：

- `knowledge_bases` 提供 `UNIQUE(workspace_id, id)`。
- `documents` 提供 `UNIQUE(workspace_id, knowledge_base_id, id)`。
- `document_versions` 提供 `UNIQUE(workspace_id, document_id, id)`。
- `document_chunks` 使用对应的复合外键约束父子 Workspace/Knowledge Base 一致。

如果 V1 团队暂时不熟悉复合外键，也可以先采用简单外键，但 Repository 必须在创建和查询时验证父子归属，并将复合约束列为上线前的安全检查项。

## 8.3 向量维度决策

V1 固定一个模型和维度。例如 `text-embedding-3-small` 默认使用 1536 维。`VECTOR(1536)` 是数据库结构约束，写入的向量必须符合该维度。

更换模型时必须考虑：

1. 新模型输出维度是否一致。
2. 新旧向量能否在同一索引和查询中比较（通常不同模型空间不能混用）。
3. 是否需要全量 Re-embedding。
4. 新旧向量切换期间如何保证检索可用。

不要只修改 `embedding_model` 字符串就假设旧向量已经变成新模型向量。

---

# 9. 对话、消息、引用与反馈

## 9.1 `conversations`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | 会话 ID |
| `workspace_id` | UUID | FK | 所属 Workspace |
| `knowledge_base_id` | UUID | FK，可空 | 本次会话使用的知识库范围 |
| `created_by` | UUID | FK users.id | 创建者 |
| `title` | VARCHAR(200) | 可空 | 会话标题 |
| `status` | VARCHAR(20) | NOT NULL | active/archived |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |
| `updated_at` | TIMESTAMPTZ | NOT NULL | 更新时间 |

会话必须归属 Workspace。每次读取会话都要验证当前用户是该 Workspace 成员，并具备会话访问权限。

## 9.2 `messages`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | 消息 ID |
| `workspace_id` | UUID | FK | 租户 ID，便于过滤 |
| `conversation_id` | UUID | FK | 所属对话 |
| `role` | VARCHAR(20) | NOT NULL | user/assistant/system |
| `content` | TEXT | NOT NULL | 消息正文 |
| `status` | VARCHAR(30) | NOT NULL | pending/completed/failed/insufficient_evidence/requires_human_review |
| `model_provider` | VARCHAR(80) | 可空 | 模型服务商 |
| `model_name` | VARCHAR(120) | 可空 | 模型名 |
| `prompt_version` | VARCHAR(80) | 可空 | Prompt 模板版本 |
| `input_tokens` | INTEGER | 可空 | 输入 Token |
| `output_tokens` | INTEGER | 可空 | 输出 Token |
| `latency_ms` | INTEGER | 可空 | 生成耗时 |
| `error_code` | VARCHAR(100) | 可空 | 失败代码 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |

AI 请求的模型调用发生在数据库事务之外，不能在一个数据库事务中等待很长时间的 LLM 网络请求。建议先保存 User Message 和 Assistant Message 的 pending 状态，调用模型后再更新 Assistant Message，并保存引用和用量。

## 9.3 `message_sources`

用于保存 Assistant Message 本次回答实际引用的 Chunk。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | 引用记录 ID |
| `workspace_id` | UUID | FK | 租户 ID |
| `message_id` | UUID | FK messages.id | AI 回答消息 |
| `chunk_id` | UUID | FK document_chunks.id | 检索到的真实 Chunk |
| `document_id` | UUID | FK documents.id | 逻辑文档 |
| `document_version_id` | UUID | FK document_versions.id | 具体版本 |
| `rank` | INTEGER | NOT NULL | 检索排序 |
| `distance` | REAL | 可空 | 检索距离/分数，记录当次结果 |
| `quoted_text` | TEXT | 可空 | 当次引用片段快照 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |

约束：`UNIQUE(message_id, rank)`。引用来源必须从服务端检索结果中创建，不能仅凭 LLM 返回的文件名和页码写入。

如果希望长期保留历史引用，文档删除应采用归档/软删除策略；物理清理时需要明确历史引用是否保留快照。

## 9.4 `answer_feedback`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | UUID | PK | 反馈 ID |
| `workspace_id` | UUID | FK | 租户 ID |
| `message_id` | UUID | FK messages.id | 被评价的 AI 消息 |
| `user_id` | UUID | FK users.id | 评价者 |
| `rating` | VARCHAR(20) | NOT NULL | positive/negative |
| `reason_code` | VARCHAR(60) | 可空 | incorrect/irrelevant/outdated/missing_source/other |
| `comment` | TEXT | 可空 | 补充意见 |
| `created_at` | TIMESTAMPTZ | NOT NULL | 创建时间 |
| `updated_at` | TIMESTAMPTZ | NOT NULL | 更新时间 |

约束：`UNIQUE(message_id, user_id)`，允许同一个成员修改自己的评价，但不重复创建多条评价。

---

# 10. 用量统计与审计

## 10.1 `ai_usage_events`

V1 建议记录每次模型调用，后续才能估算每个 Workspace 的 AI 成本。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | UUID PK | 事件 ID |
| `workspace_id` | UUID FK | 所属企业 |
| `user_id` | UUID FK，可空 | 发起用户 |
| `message_id` | UUID FK，可空 | 对应消息 |
| `operation` | VARCHAR(40) | embedding/chat/rerank |
| `provider` | VARCHAR(80) | 服务商 |
| `model` | VARCHAR(120) | 模型名称 |
| `input_tokens` | BIGINT | 输入 Token |
| `output_tokens` | BIGINT | 输出 Token |
| `cost_amount` | NUMERIC(20,10) | 成本快照 |
| `cost_currency` | CHAR(3) | USD 等 |
| `provider_request_id` | VARCHAR(160) | 服务商请求 ID |
| `idempotency_key` | VARCHAR(160) | 防止重复记账 |
| `created_at` | TIMESTAMPTZ | 创建时间 |

唯一约束建议：`UNIQUE(workspace_id, idempotency_key)`（允许空值时需理解 PostgreSQL NULL 唯一语义）。

不要只根据 Token 数在以后重新计算历史成本，因为模型价格会变化。记录调用发生时使用的价格快照或最终成本。

## 10.2 `audit_logs`

记录高价值操作：成员邀请/移除、角色变更、知识库创建/删除、文档发布/归档、权限变更等。

建议字段：`id`、`workspace_id`、`actor_user_id`、`action`、`resource_type`、`resource_id`、`metadata JSONB`、`ip_address`（按隐私政策决定）、`created_at`。

审计表应尽量 append-only，不允许普通业务流程随意修改旧记录。避免把密码、原始 Token、API Key 或完整敏感文档内容写进日志。

---

# 11. 关键 Drizzle Schema 示例

以下代码展示 Schema 的组织方式和核心写法。实际项目可以按领域拆成多个文件，并在 `schema/index.ts` 中统一导出。

## 11.1 基础导入与 Enums

```typescript
import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  bigint,
  timestamp,
  jsonb,
  numeric,
  index,
  uniqueIndex,
  check,
  foreignKey,
  vector,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const memberRoleEnum = pgEnum('member_role', [
  'owner',
  'admin',
  'knowledge_manager',
  'member',
]);

export const memberStatusEnum = pgEnum('member_status', [
  'active',
  'suspended',
  'left',
]);

export const documentStatusEnum = pgEnum('document_status', [
  'processing',
  'reviewing',
  'published',
  'failed',
  'archived',
  'deleted',
]);

export const documentVersionStatusEnum = pgEnum('document_version_status', [
  'uploaded',
  'queued',
  'parsing',
  'chunking',
  'embedding',
  'ready_for_review',
  'published',
  'failed',
  'superseded',
]);

export const messageRoleEnum = pgEnum('message_role', [
  'user',
  'assistant',
  'system',
]);
```

## 11.2 `users`、`workspaces`、`workspace_members`

```typescript
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 320 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: varchar('display_name', { length: 120 }),
  avatarUrl: text('avatar_url'),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const workspaces = pgTable('workspaces', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 160 }).notNull(),
  slug: varchar('slug', { length: 100 }).notNull().unique(),
  ownerUserId: uuid('owner_user_id').notNull().references(() => users.id),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceMembers = pgTable('workspace_members', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  role: memberRoleEnum('role').notNull().default('member'),
  status: memberStatusEnum('status').notNull().default('active'),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('workspace_members_workspace_user_uq').on(t.workspaceId, t.userId),
  index('workspace_members_user_idx').on(t.userId),
]);
```

> 注意：上面为了易读采用了简单 FK。生产 Schema 建议进一步添加 `UNIQUE(workspace_id, id)` 等复合唯一约束，以及跨 Workspace 的复合外键，确保子记录和父记录属于同一租户。

## 11.3 `knowledge_bases`、`documents`、`document_versions`

```typescript
export const knowledgeBases = pgTable('knowledge_bases', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
  name: varchar('name', { length: 160 }).notNull(),
  description: text('description'),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('knowledge_bases_workspace_id_id_uq').on(t.workspaceId, t.id),
  uniqueIndex('knowledge_bases_workspace_name_uq').on(t.workspaceId, t.name),
  index('knowledge_bases_workspace_idx').on(t.workspaceId),
]);

export const documents = pgTable('documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id').notNull(),
  knowledgeBaseId: uuid('knowledge_base_id').notNull(),
  title: varchar('title', { length: 300 }).notNull(),
  sourceFilename: varchar('source_filename', { length: 512 }).notNull(),
  contentType: varchar('content_type', { length: 120 }).notNull(),
  status: documentStatusEnum('status').notNull().default('processing'),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({
    columns: [t.workspaceId, t.knowledgeBaseId],
    foreignColumns: [knowledgeBases.workspaceId, knowledgeBases.id],
    name: 'documents_workspace_knowledge_base_fk',
  }),
  uniqueIndex('documents_workspace_id_id_uq').on(t.workspaceId, t.id),
  index('documents_kb_created_idx').on(t.knowledgeBaseId, t.createdAt),
]);

export const documentVersions = pgTable('document_versions', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id').notNull(),
  documentId: uuid('document_id').notNull(),
  versionNo: integer('version_no').notNull(),
  storageKey: text('storage_key').notNull(),
  originalFilename: varchar('original_filename', { length: 512 }).notNull(),
  mimeType: varchar('mime_type', { length: 120 }).notNull(),
  fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }).notNull(),
  checksumSha256: varchar('checksum_sha256', { length: 64 }).notNull(),
  parserVersion: varchar('parser_version', { length: 100 }),
  chunkingProfile: varchar('chunking_profile', { length: 100 }),
  embeddingModel: varchar('embedding_model', { length: 120 }),
  status: documentVersionStatusEnum('status').notNull().default('uploaded'),
  isPublished: boolean('is_published').notNull().default(false),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
}, (t) => [
  foreignKey({
    columns: [t.workspaceId, t.documentId],
    foreignColumns: [documents.workspaceId, documents.id],
    name: 'document_versions_workspace_document_fk',
  }),
  uniqueIndex('document_versions_document_version_uq').on(t.documentId, t.versionNo),
  uniqueIndex('document_versions_one_published_per_document_uq')
    .on(t.documentId)
    .where(sql`${t.isPublished} = true`),
  check('document_versions_version_positive', sql`${t.versionNo} > 0`),
  check('document_versions_file_size_positive', sql`${t.fileSizeBytes} > 0`),
]);
```

Drizzle Schema 可以作为代码中的 Schema 定义来源，再由 Drizzle Kit 生成迁移。复杂约束或扩展安装可以通过自定义 SQL Migration 管理。

## 11.4 `document_chunks` 与 pgvector

```typescript
export const documentChunks = pgTable('document_chunks', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id').notNull(),
  knowledgeBaseId: uuid('knowledge_base_id').notNull(),
  documentId: uuid('document_id').notNull(),
  documentVersionId: uuid('document_version_id').notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  content: text('content').notNull(),
  tokenCount: integer('token_count').notNull(),
  headingPath: jsonb('heading_path').$type<string[]>(),
  pageStart: integer('page_start'),
  pageEnd: integer('page_end'),
  contentHash: varchar('content_hash', { length: 64 }).notNull(),
  embedding: vector('embedding', { dimensions: 1536 }).notNull(),
  embeddingModel: varchar('embedding_model', { length: 120 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('document_chunks_version_index_uq').on(t.documentVersionId, t.chunkIndex),
  index('document_chunks_workspace_kb_idx').on(t.workspaceId, t.knowledgeBaseId),
  index('document_chunks_version_idx').on(t.documentVersionId),
  check('document_chunks_index_nonnegative', sql`${t.chunkIndex} >= 0`),
  check('document_chunks_token_count_positive', sql`${t.tokenCount} > 0`),
  index('document_chunks_embedding_hnsw_idx').using(
    'hnsw',
    t.embedding.op('vector_cosine_ops'),
  ),
]);
```

重要：pgvector 扩展需要通过 Migration 在 PostgreSQL 中启用：

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

Drizzle 的 Schema 定义向量列和索引，但扩展本身应确保在数据库 Migration 阶段已经存在。

## 11.5 对话核心 Schema 示例

```typescript
export const conversations = pgTable('conversations', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
  knowledgeBaseId: uuid('knowledge_base_id').references(() => knowledgeBases.id),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  title: varchar('title', { length: 200 }),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('conversations_workspace_user_created_idx')
    .on(t.workspaceId, t.createdBy, t.createdAt),
]);

export const messages = pgTable('messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id').notNull(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id),
  role: messageRoleEnum('role').notNull(),
  content: text('content').notNull(),
  status: varchar('status', { length: 40 }).notNull().default('completed'),
  modelProvider: varchar('model_provider', { length: 80 }),
  modelName: varchar('model_name', { length: 120 }),
  promptVersion: varchar('prompt_version', { length: 80 }),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  latencyMs: integer('latency_ms'),
  errorCode: varchar('error_code', { length: 100 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('messages_conversation_created_idx').on(t.conversationId, t.createdAt),
  index('messages_workspace_created_idx').on(t.workspaceId, t.createdAt),
]);
```

以上是便于理解的核心片段，不是完整可直接复制的全量 Schema。实际工程还应定义 `message_sources`、`answer_feedback`、`ingestion_runs`、`ai_usage_events` 等表，并补充复合外键和状态约束。

---

# 12. 索引与查询设计

索引必须由真实查询模式推导，而不是每个字段都加索引。

| 表 | 索引 | 目的 |
|---|---|---|
| `users` | UNIQUE(email) | 登录查找和邮箱唯一 |
| `workspace_members` | UNIQUE(workspace_id,user_id) | 防重复成员 |
| `workspace_members` | `(user_id,status)` | 查询用户加入的 Workspace |
| `knowledge_bases` | `(workspace_id,status)` | 查询企业知识库 |
| `documents` | `(knowledge_base_id,created_at DESC)` | 知识库文档列表 |
| `document_versions` | UNIQUE(document_id,version_no) | 版本唯一 |
| `document_versions` | 部分唯一 `(document_id) WHERE is_published` | 每个文档最多一个发布版本 |
| `ingestion_runs` | `(document_version_id,created_at DESC)` | 查看处理历史 |
| `document_chunks` | `(workspace_id,knowledge_base_id)` | 租户/知识库过滤 |
| `document_chunks` | UNIQUE(document_version_id,chunk_index) | Chunk 顺序唯一、幂等写入 |
| `document_chunks` | HNSW(embedding vector_cosine_ops) | 近似向量检索 |
| `conversations` | `(workspace_id,created_by,created_at DESC)` | 会话列表 |
| `messages` | `(conversation_id,created_at)` | 对话消息分页 |
| `message_sources` | `(message_id,rank)` | 展示回答引用 |
| `answer_feedback` | UNIQUE(message_id,user_id) | 每人每条回答一份评价 |
| `ai_usage_events` | `(workspace_id,created_at)` | 用量查询和成本分析 |

## 12.1 B-tree 与 HNSW 的区别

- B-tree：用于 ID、Workspace、状态、时间、外键、唯一性等常规过滤和排序。
- HNSW：用于向量近似最近邻搜索。
- GIN：可用于 JSONB、数组或 PostgreSQL 全文检索等特定场景。

不要认为有了 HNSW 就不需要 `workspace_id`、`knowledge_base_id` 等 B-tree 索引。

## 12.2 向量检索与租户过滤

基础查询示意：

```sql
SELECT
  id,
  document_id,
  document_version_id,
  content,
  page_start,
  page_end,
  embedding <=> $1::vector AS cosine_distance
FROM document_chunks
WHERE workspace_id = $2
  AND knowledge_base_id = $3
ORDER BY embedding <=> $1::vector
LIMIT 8;
```

生产检索还必须确保 Chunk 属于已发布的 Document Version。可通过 Join 已发布版本，或者维护可靠的可检索状态/集合。

HNSW 是近似搜索索引。增加复杂过滤条件后，最终返回条数可能少于预期；应使用真实数据测试召回率和延迟，再评估 pgvector 的 iterative scan、部分索引、分区或其他索引策略。V1 初期可以先使用明确的租户过滤和小规模数据集验证正确性。

---

# 13. 多租户隔离与数据安全

这是 DeskPilot 数据库设计中最重要的安全要求之一。

## 13.1 应用层授权

所有 Workspace 资源请求都应该遵循：

```mermaid
flowchart TD
  A[HTTP Request] --> B[JWT Authentication]
  B --> C[获取当前 User ID]
  C --> D[验证 Workspace Membership]
  D --> E{是否允许访问资源?}
  E -->|否| F[403 Forbidden]
  E -->|是| G[Repository 带 workspace_id 查询]
  G --> H[返回数据]
```

规则：

- `workspace_id` 必须来自经过认证和授权的请求上下文，而不是盲目信任 Body。
- Repository 的读写方法应该明确接收 `workspaceId`。
- 不能仅根据 `documentId` 或 `conversationId` 查询后直接返回数据。
- 修改和删除也必须带 Workspace 条件。
- AI Retrieval 需要先验证 Membership，再在 SQL 层加入 Workspace/Knowledge Base 过滤。

## 13.2 Row Level Security（RLS）

PostgreSQL RLS 可作为额外防线。典型做法是在每个事务中通过 `SET LOCAL` 或 `set_config(..., true)` 设置当前 Workspace，再由 RLS Policy 限制行访问。

但必须注意：

- RLS 不能替代 NestJS 的角色和资源授权。
- 表所有者通常可能绕过 RLS；需正确配置应用数据库角色，并评估 `FORCE ROW LEVEL SECURITY`。
- 连接池会复用连接，Workspace 上下文必须在事务范围内设置并自动清理，不能使用会泄漏到后续请求的会话级设置。
- 后台 Worker 也必须明确传入并验证 Workspace 上下文。

V1 可以先做好应用层 Workspace 过滤和数据库复合约束，再把 RLS 作为加固项；如果要启用 RLS，应单独做专项测试。

## 13.3 Prompt Injection 不由数据库约束解决

检索结果属于不可信文档内容。数据库只能保证访问边界，不能保证模型理解安全指令。LLM Prompt 应明确区分系统指令和资料内容；工具调用必须由 NestJS 进行授权，不能让模型自行决定访问其他租户的数据。

---

# 14. 事务边界与一致性

外部对象存储、Redis/BullMQ、Embedding API 和 LLM API 不会自动加入 PostgreSQL 的 ACID 事务。设计时必须把数据库事务与外部副作用分开。

## 14.1 创建 Workspace

一个数据库事务完成：

1. 插入 Workspace。
2. 插入初始 Owner Membership。
3. 插入审计日志（如果启用）。

任一步骤失败就整体回滚。

## 14.2 接受邀请

一个数据库事务完成：

1. 根据 Token Hash 查询邀请并锁定记录。
2. 验证未过期、未撤销、状态为 pending。
3. 验证当前用户邮箱符合邀请策略。
4. 插入 Workspace Membership。
5. 将 Invitation 改为 accepted。

并发重复接受必须由唯一约束和行锁共同防止。

## 14.3 上传文件与投递 Job

对象存储与 PostgreSQL 不共享事务。推荐采用状态机加 Outbox：

1. 创建 Document/Version 记录，状态为 pending_upload 或 uploaded。
2. 上传对象存储。
3. 数据库事务内更新文件元数据并插入 Outbox Event。
4. Outbox Publisher 读取未发送事件并投递 BullMQ。
5. 投递成功后标记 Outbox Event 已发送。

如果 V1 暂不实现 Outbox，至少要有补偿逻辑：上传失败时更新状态；数据库写入失败时删除孤立对象；投递失败时可从数据库状态重新调度。

## 14.4 文档入库

- Ingestion Run 是一次处理尝试的数据库记录。
- BullMQ Job 是可重试的执行载体，队列状态不是业务状态的唯一来源。
- 每一阶段更新 `stage/status`，记录错误码与尝试次数。
- Chunk 写入使用 `(document_version_id, chunk_index)` 唯一约束实现幂等。
- 批量 Embedding 可分批写入，避免一个大事务持续过久。
- 完成所有 Chunk 与向量写入后，才将版本置为 ready_for_review/published。

## 14.5 AI 问答

不要在长时间 LLM 请求期间一直持有数据库事务。

推荐：

1. 事务内写入 User Message 和 pending Assistant Message。
2. 提交事务。
3. 执行 Embedding、检索、LLM 调用。
4. 验证模型返回的 source IDs 属于本次真实检索结果。
5. 新事务保存 Assistant Message、Sources 和 Usage Event。
6. 若调用失败，将 Assistant Message 更新为 failed，并记录错误代码。

---

# 15. 文档处理与数据库状态流转

## 15.1 Document Version 状态图

```mermaid
stateDiagram-v2
  [*] --> uploaded
  uploaded --> queued
  queued --> parsing
  parsing --> chunking
  chunking --> embedding
  embedding --> ready_for_review
  ready_for_review --> published
  ready_for_review --> failed
  queued --> failed
  parsing --> failed
  chunking --> failed
  embedding --> failed
  failed --> queued: Retry
  published --> superseded: New version published
  superseded --> archived
```

## 15.2 `ingestion_runs`

建议每次处理文档版本都创建一条 Run，避免只在 Document 表上覆盖错误信息。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | UUID PK | Run ID |
| `workspace_id` | UUID FK | 租户 |
| `document_version_id` | UUID FK | 目标版本 |
| `queue_job_id` | VARCHAR(160) | BullMQ Job ID |
| `status` | VARCHAR(30) | queued/running/completed/failed/cancelled |
| `stage` | VARCHAR(30) | download/parse/normalize/chunk/embed/store/publish |
| `attempt_count` | INTEGER | 已尝试次数 |
| `error_code` | VARCHAR(100) | 错误代码 |
| `error_message` | TEXT | 脱敏错误说明 |
| `started_at` | TIMESTAMPTZ | 开始时间 |
| `finished_at` | TIMESTAMPTZ | 结束时间 |
| `created_at` | TIMESTAMPTZ | 创建时间 |

一个 Version 可以有多次 Run。建议 `queue_job_id` 在非空时唯一，或使用 `(document_version_id, run_number)` 唯一约束。

---

# 16. RAG 检索 SQL 与数据流

## 16.1 端到端数据流

```mermaid
sequenceDiagram
  participant U as User
  participant API as NestJS API
  participant DB as PostgreSQL/pgvector
  participant E as Embedding API
  participant L as LLM API

  U->>API: 提交问题
  API->>DB: 验证 Workspace Membership
  API->>E: 对问题生成 Embedding
  E-->>API: Query Vector
  API->>DB: workspace + knowledge_base + published 过滤检索
  DB-->>API: Top-K Chunks + Metadata
  API->>L: Prompt + Retrieved Context
  L-->>API: Answer + Source IDs
  API->>API: 验证 Source IDs 属于本次检索结果
  API->>DB: 保存 Assistant Message、Sources、Usage
  API-->>U: Answer + 真实引用
```

## 16.2 检索 SQL 示例

实际查询应将发布版本作为过滤条件。下面是可读性优先的 SQL 示例：

```sql
SELECT
  c.id AS chunk_id,
  c.document_id,
  c.document_version_id,
  c.content,
  c.page_start,
  c.page_end,
  c.heading_path,
  c.embedding <=> $1::vector AS cosine_distance
FROM document_chunks c
JOIN document_versions dv
  ON dv.id = c.document_version_id
 AND dv.document_id = c.document_id
WHERE c.workspace_id = $2
  AND c.knowledge_base_id = $3
  AND dv.is_published = TRUE
ORDER BY c.embedding <=> $1::vector
LIMIT $4;
```

在更严格的物理模型中，应把 Workspace、Knowledge Base 的一致性通过复合外键约束。查询中的租户过滤是必须的，即使数据库还启用了 RLS。

## 16.3 引用如何关联

```text
Assistant Message
   |
   | 1:N
   v
Message Sources
   |
   | N:1
   v
Document Chunk
   |
   v
Document Version
   |
   v
Document
```

LLM 可以返回临时 `sourceId`（例如 S1、S2），但后端必须将它映射回本次检索结果中的 Chunk ID。模型不能自由创建 Document ID、文件名或页码。

---

# 17. 迁移、种子数据与环境管理

## 17.1 建议目录

```text
src/
└── database/
    ├── database.module.ts
    ├── database.provider.ts
    ├── drizzle.config.ts
    └── schema/
        ├── users.schema.ts
        ├── workspaces.schema.ts
        ├── memberships.schema.ts
        ├── knowledge-bases.schema.ts
        ├── documents.schema.ts
        ├── chunks.schema.ts
        ├── conversations.schema.ts
        ├── messages.schema.ts
        ├── feedback.schema.ts
        ├── usage.schema.ts
        └── index.ts

drizzle/
├── 0000_initial_schema.sql
├── 0001_enable_pgvector.sql
├── 0002_vector_indexes.sql
└── meta/
```

## 17.2 Migration 规则

- Schema 变更必须提交 Migration 文件，不能只在本地手动改表。
- 生产环境使用 Migration，不要用 `drizzle-kit push` 作为日常发布流程。
- Migration 应在发布流水线中按顺序执行，并确保同一时间只有一个迁移流程。
- 大表索引可以评估 `CREATE INDEX CONCURRENTLY`，注意它不能放在普通事务块中执行。
- 对非空列增加约束时，优先采用兼容旧数据的分阶段迁移。
- 迁移前备份并验证恢复流程。
- Schema 回滚不能只依赖自动生成的 down migration，应评估数据是否可逆。

## 17.3 推荐命令（以项目实际 Drizzle Kit 版本为准）

```bash
# 生成 migration
pnpm drizzle-kit generate

# 本地/测试环境应用 migration
pnpm drizzle-kit migrate

# 查看当前 schema 与数据库差异时谨慎使用 introspection
pnpm drizzle-kit pull
```

## 17.4 种子数据

开发环境建议准备：

- 2 个 Workspace（用于租户隔离测试）。
- 每个 Workspace 2～3 个成员，不同角色。
- 每个 Workspace 1 个 Knowledge Base。
- 每个知识库 2 份测试文档。
- 每份文档若干 Chunk 和测试向量。
- 至少 2 个 Conversation。
- 已评价和未评价的 Assistant Message。

测试数据不能包含真实客户机密或生产凭证。

---

# 18. 删除、归档与数据保留

## 18.1 推荐删除策略

| 数据 | 推荐策略 | 原因 |
|---|---|---|
| User | 先禁用，再执行隐私删除流程 | 可能有业务审计关联 |
| Workspace | 软删除/暂停，后续异步清理 | 需要保留删除恢复窗口 |
| Knowledge Base | 软删除/归档 | 避免误删整个知识域 |
| Document | 归档或软删除 | 历史回答引用可能仍指向文档 |
| Document Version | 保留版本记录，按保留政策清理 | 追溯历史内容 |
| Chunk | 跟随版本清理 | 向量索引需同步删除 |
| Message | 按隐私与保留策略删除 | 包含用户输入和 AI 输出 |
| Message Source | 跟随消息或保留来源快照 | 引用完整性 |
| Usage Event | 按财务/运营保留策略保存 | 用量与成本追踪 |
| Audit Log | 尽可能 append-only | 安全与合规追溯 |

## 18.2 文档删除顺序

```mermaid
flowchart TD
  A[收到删除请求] --> B[验证 Workspace 权限]
  B --> C[标记 Document 为 deleted]
  C --> D[禁止新检索使用该文档]
  D --> E[异步删除/归档 Chunk 与 Embedding]
  E --> F[删除对象存储文件或进入保留区]
  F --> G[记录审计日志]
  G --> H[更新删除完成状态]
```

不能只从对象存储删除 PDF，却留下仍可被向量检索的 Chunk。也不能只删除 Chunk，而忘记对象存储文件和处理任务。

---

# 19. 测试与验收标准

## 19.1 数据库层验收

- [ ] 用户邮箱唯一，大小写与空格规范化规则明确。
- [ ] 同一用户不能重复加入同一 Workspace。
- [ ] Knowledge Base 必须属于有效 Workspace。
- [ ] Document 必须属于指定 Knowledge Base 和 Workspace。
- [ ] 同一个 Document Version 的 `version_no` 唯一。
- [ ] 同一个 Document 最多只有一个发布版本。
- [ ] 同一个 Document Version 中 `chunk_index` 唯一。
- [ ] Chunk 的向量维度与模型配置一致。
- [ ] Assistant Message 的每个引用都能找到真实 Chunk/Version。
- [ ] 同一个用户不能重复评价同一条消息。

## 19.2 多租户安全测试

准备 Workspace A 和 Workspace B：

1. A 的成员尝试读取 B 的 Knowledge Base，必须拒绝。
2. A 的成员尝试猜测 B 的 Document ID，必须拒绝。
3. A 的成员尝试通过修改 `workspaceId` 查询 B 的 Chunk，必须拒绝。
4. A 的成员提问时，检索结果不能包含 B 的 Chunk。
5. Worker 处理 A 的任务时，不能读取 B 的文件。
6. 普通 Member 不能执行仅 Admin/Knowledge Manager 允许的发布或删除操作。

## 19.3 RAG 数据质量测试

建立一套固定测试集，例如 30～100 个真实业务问题，每个问题有预期相关文档/Chunk 与预期答案要点。

至少测量：

- Recall@K：相关资料是否进入 Top-K。
- MRR 或排序表现：相关资料排得是否靠前。
- Citation Accuracy：引用是否指向真实资料。
- Groundedness：回答是否受到检索内容支持。
- No-answer Accuracy：资料不足时是否正确拒答。
- Tenant Isolation：是否出现跨 Workspace 资料。

不能只用“LLM 返回了 200”判断 RAG 成功。

---

# 20. 实施顺序与开发任务

建议按以下顺序创建表，避免一次建立所有功能：

| 阶段 | 数据库工作 | 验收 |
|---|---|---|
| DB-01 | `users`、`workspaces`、`workspace_members` | 注册、创建 Workspace、成员权限 |
| DB-02 | `workspace_invitations` | 邀请、接受、过期、撤销 |
| DB-03 | `knowledge_bases`、`documents` | 创建知识库、上传文件元数据 |
| DB-04 | `document_versions`、`ingestion_runs` | 版本和异步处理状态 |
| DB-05 | `document_chunks` + pgvector | Chunk 保存、向量检索 |
| DB-06 | `conversations`、`messages` | 保存对话历史 |
| DB-07 | `message_sources`、`answer_feedback` | 来源引用和用户评价 |
| DB-08 | `ai_usage_events`、`audit_logs` | 用量、成本与审计 |
| DB-09 | 索引优化、RLS（可选） | 性能与安全测试 |

推荐第一轮只实现 DB-01 到 DB-05。确认文档入库和向量检索链路可靠后，再实现聊天表和反馈表。

---

# 21. 常见设计错误

1. **把所有企业数据只靠 `workspace_id` 在 Controller 过滤。** 应由授权服务和 Repository 查询共同保证，关键关系再用数据库复合约束。
2. **在 users 表保存一个 role。** 角色属于用户与 Workspace 的关系，不是平台全局属性。
3. **只建 documents 表，不建 document_versions。** 会覆盖旧文件，无法安全回滚和追溯回答来源。
4. **只保存 Chunk 文本，不保存来源元数据。** 后续无法准确展示文件名、页码和标题路径。
5. **把 Redis/BullMQ 当成业务状态数据库。** 队列可能重试、重复或丢失，需要 PostgreSQL 记录权威状态。
6. **用浮点数存钱或成本。** 应使用 NUMERIC 或最小单位整数。
7. **没有唯一约束，只在 Service 中先查再插入。** 并发请求仍可能重复写入。
8. **把所有查询都加索引。** 索引会增加写入和存储成本，应通过 `EXPLAIN ANALYZE` 验证。
9. **Embedding 换模型却不重建旧数据。** 不同模型向量空间通常不可直接混合比较。
10. **LLM 自己提供文件引用。** 引用必须从本次检索结果映射和验证。
11. **LLM API 调用放进长数据库事务。** 会占用连接并扩大锁持有时间。
12. **物理删除文档时没有清理 Chunk、向量和对象存储。** 可能造成过期知识继续被检索。

---

# 22. 待确认决策

以下事项建议在开发前确认。当前文档给出的是 V1 默认建议，并非已经验证的产品事实。

| 决策 | V1 默认建议 | 何时重新评估 |
|---|---|---|
| 多租户模式 | 共享 PostgreSQL Schema，所有业务记录有 `workspace_id` | 企业要求独立数据库时 |
| 用户与 Workspace | 多对多 Membership | 无需改动，属于核心关系 |
| V1 Embedding | 固定单模型、1536 维 | 模型评测后再变更 |
| 向量存储 | PostgreSQL + pgvector | 数据量/延迟/隔离需求增长时 |
| 文档版本 | 保留历史版本，仅当前发布版本参与检索 | 客户有高级发布流程时 |
| 文档审核 | Knowledge Manager 发布 | 小团队可考虑自动发布开关 |
| 原文件存储 | S3 兼容对象存储 | 部署环境确定后选具体服务 |
| RLS | V1 应用层授权优先，RLS 作为加固项 | 多团队共库、合规要求提高时 |
| 用量计费 | 先记录 Usage Event，不立即收费 | 产品定价验证后 |
| 对话保留 | 可配置保留期限 | 根据客户合同和隐私要求调整 |

## 22.1 必须在写代码前确定的三项

1. **Workspace 是否是唯一租户边界？** V1 建议是。
2. **一个 Conversation 是否只能绑定一个 Knowledge Base？** V1 建议绑定一个，可为空表示尚未选择；不要在第一版做复杂跨库权限合并。
3. **Embedding 模型和维度是什么？** V1 应固定下来，避免表建好后频繁改变向量维度。

---

# 23. 官方参考资料

以下为设计和实现时应查阅的官方文档：

- [Drizzle ORM — PostgreSQL Schema](https://orm.drizzle.team/docs/sql-schema-declaration)
- [Drizzle ORM — Indexes & Constraints](https://orm.drizzle.team/docs/indexes-constraints)
- [Drizzle ORM — Migrations](https://orm.drizzle.team/docs/migrations)
- [Drizzle ORM — PostgreSQL Extensions / pgvector](https://orm.drizzle.team/docs/extensions)
- [Drizzle ORM — Vector Similarity Search](https://orm.drizzle.team/docs/guides/vector-similarity-search)
- [PostgreSQL — Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)
- [PostgreSQL — Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [pgvector — GitHub / Documentation](https://github.com/pgvector/pgvector)

---

## 结语

DeskPilot 的数据库不是简单地把所有功能映射成几张表。它要准确表达企业、成员、知识库、文档版本、文档处理、Chunk、Embedding、对话、引用和反馈之间的业务关系。

设计顺序应该始终是：

```text
业务规则
   ↓
领域实体与关系
   ↓
关系模型与约束
   ↓
索引与事务
   ↓
Drizzle Schema
   ↓
Migration
   ↓
Repository
   ↓
NestJS Service / API
   ↓
测试与真实查询验证
```

先保证数据正确、租户隔离和引用可追溯，再逐步优化向量检索性能。**数据库设计的第一目标不是让查询看起来高级，而是保证系统保存的数据始终可信。**
