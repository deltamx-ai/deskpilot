# Knowledge Base 与 Document

- **日期**：2026-12-02
- **阶段**：E3 Knowledge Base + Document Management
- **状态**：知识库 CRUD/归档、文档上传、版本、Ingestion Run 查询、文档归档已完成；Parser/Chunk/Embedding 在 E4

## 1. 数据模型

### `knowledge_bases`

必须属于 Workspace；`status` 为 `active` / `archived`。归档后不再允许上传文档。

### `documents`

逻辑文档，保存 workspace、knowledge base、标题、文件名、MIME、状态、当前发布版本指针。一个 Document 归属一个 Knowledge Base。

### `document_versions`

每个上传文件是独立版本；`(document_id, version_number)` 唯一。保存私有 storage key、SHA-256 文件 Hash、原始文件名、MIME、大小、状态。

### `ingestion_runs`

每次处理尝试一条记录；保留历史失败 Run。状态/阶段：QUEUED、PARSING、CHUNKING、EMBEDDING、READY_FOR_REVIEW、COMPLETED、FAILED。

## 2. 上传流程

1. 校验 Workspace 角色和 Knowledge Base 状态。
2. 限制 20 MiB（`MAX_UPLOAD_BYTES`）。
3. 校验扩展名 + MIME + 文件内容签名（PDF `%PDF-`，Markdown）。
4. 计算 SHA-256；新版本与当前版本内容相同返回 `409 DOCUMENT_CONTENT_UNCHANGED`。
5. 私有本地存储保存原文件。
6. 同一事务创建 Document/Version/IngestionRun。
7. 入队成功返回 202，版本与 Run 均为 QUEUED；不在 HTTP 请求内解析或 Embedding。
8. 入队失败将 Run/Version 标记 FAILED 并返回 503，保留文件供 retry，不留下永久 QUEUED。

存储使用 `StorageService`（本地 `STORAGE_ROOT`，默认 `var/storage`），Key 不暴露给客户端。对象存储 Adapter 可在后续替换。

## 3. API

| Method | Endpoint                                                              | 权限                                     |
| ------ | --------------------------------------------------------------------- | ---------------------------------------- |
| POST   | `/workspaces/:workspaceId/knowledge-bases`                            | OWNER/ADMIN/KNOWLEDGE_MANAGER            |
| GET    | `/workspaces/:workspaceId/knowledge-bases`                            | 有效成员                                 |
| GET    | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId`           | 有效成员                                 |
| PATCH  | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId`           | OWNER/ADMIN/KNOWLEDGE_MANAGER            |
| DELETE | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId`           | OWNER/ADMIN，软归档                      |
| POST   | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId/documents` | OWNER/ADMIN/KNOWLEDGE_MANAGER，multipart |
| GET    | `/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId/documents` | 有效成员                                 |
| GET    | `/workspaces/:workspaceId/documents/:documentId`                      | 有效成员                                 |
| GET    | `/workspaces/:workspaceId/documents/:documentId/versions`             | 有效成员                                 |
| POST   | `/workspaces/:workspaceId/documents/:documentId/versions`             | OWNER/ADMIN/KNOWLEDGE_MANAGER，multipart |
| GET    | `/workspaces/:workspaceId/documents/:documentId/versions/:versionId`  | 有效成员                                 |
| GET    | `/workspaces/:workspaceId/ingestion-runs/:runId`                      | 有效成员                                 |
| POST   | `/workspaces/:workspaceId/documents/:documentId/archive`              | OWNER/ADMIN/KNOWLEDGE_MANAGER            |

## 4. 测试

[documents E2E](../../test/documents.e2e-spec.ts) 覆盖 KB 创建/列表/权限、Markdown 上传、版本创建、重复内容 409、非法文件 400、Ingestion Run、文档/KB 归档。

## 5. 下一步 E4

- PDF 文本提取与页码。
- Markdown AST / Heading Path。
- Structure-aware Chunker。
- Embedding Provider。
- Worker 消费 QUEUED Run 并更新状态。
- Chunk/Vector 持久化。
