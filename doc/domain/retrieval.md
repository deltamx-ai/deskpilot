# Publishing 与 Retrieval（E5）

- **日期**：2026-12-02
- **状态**：Chunk 预览、发布、失败重试、pgvector Retrieval 已完成

## 发布

`POST /workspaces/:workspaceId/documents/:documentId/versions/:versionId/publish`

- 仅 `READY_FOR_REVIEW` 版本可发布。
- 版本必须有 Chunk；否则 409 `VERSION_HAS_NO_CHUNKS`。
- 事务内锁定 Document/Version；旧的 PUBLISHED 版本改为 ARCHIVED；目标版本标记 PUBLISHED；更新 Document `currentPublishedVersionId`。
- 检索只查询 `documents.current_published_version_id = document_chunks.document_version_id`，避免历史版本混入。

## Chunk Preview

`GET /workspaces/:workspaceId/documents/:documentId/versions/:versionId/chunks`

仅 OWNER/ADMIN/KNOWLEDGE_MANAGER 可查看；不返回 embedding 数组。

## 失败重试

`POST /workspaces/:workspaceId/documents/:documentId/versions/:versionId/retry`

- 只有 FAILED 版本可重试。
- 每次创建新的 IngestionRun，旧 Run 保留。
- Version 回到 QUEUED，重新入队。

## Retrieval

`RetrievalService.retrieve({workspaceId, knowledgeBaseId, query})`

- 先 Embedding Query。
- `pgvector` cosine distance 排序。
- 强制过滤 workspace、knowledge base、active document、当前发布版本。
- 默认 Top-K 6、最低相似度 0.2，可用 `RETRIEVAL_TOP_K` / `RETRIEVAL_MIN_SCORE` 调整。
- `document_chunks.embedding` 使用 HNSW cosine 索引（migration 0012）。
- 返回 chunk、document/version、page、heading path 和 score；不返回向量。

## 测试

[ingestion.e2e-spec.ts](../../test/ingestion.e2e-spec.ts) 覆盖发布与按当前发布版本检索。
