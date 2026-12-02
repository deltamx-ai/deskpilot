# Ingestion Pipeline（E4）

- **日期**：2026-12-02
- **状态**：Markdown/PDF 解析、结构切块、Embedding、Chunk 持久化、Worker 已完成

## 流程

```text
DocumentVersion (QUEUED)
  -> Ingestion queue (BullMQ)
  -> Parser (Markdown / PDF)
  -> Chunker (heading path, page range)
  -> EmbeddingProvider
  -> document_chunks + vector(1536)
  -> Version READY_FOR_REVIEW
  -> IngestionRun READY_FOR_REVIEW
```

## Parser

- Markdown：按 heading 建立 `headingPath`，正文按段落/句子聚合。
- PDF：使用 `pdfjs-dist` 按页提取文本，保留 `pageStart`/`pageEnd`。
- 不支持 OCR；扫描 PDF 无文本时会产生零 Chunk 并失败。
- 单 Chunk 上限 600 tokens，按字符数/4 近似计数。

## Embedding

- `EmbeddingProvider` 隔离业务层与 OpenAI。
- `EMBEDDING_PROVIDER=openai`：调用 `/v1/embeddings`，维度 1536。
- `EMBEDDING_PROVIDER=local`：确定性 Hash Provider，仅用于开发/测试。
- OpenAI API Key 只在调用时校验，不影响 local 模式启动。

## Worker 与幂等

- API 上传后创建 `ingestion_runs` 并入队 `ingestion-jobs`，jobId 使用 runId。
- Worker 处理器 `IngestionProcessor` 只在 worker 进程注册。
- 处理前将 Version/Run 置为 processing/parsing；成功后 Version/Run 为 READY_FOR_REVIEW，并记录 progress。
- 重新处理同一 Run 会删除该 Version 的旧 Chunk 后重建，保持幂等。
- 失败时 Version 为 FAILED，Run 记录 errorCode/errorMessage/finishedAt；BullMQ 重试 3 次。

## 数据

`document_chunks`：workspace/kb/document/version 外键、chunkIndex、content、tokenCount、page 范围、headingPath、embedding `vector(1536)`、embeddingModel；`(document_version_id, chunk_index)` 唯一。

## 测试

- [chunker.spec.ts](../../src/ingestion/chunker.spec.ts)：Markdown Heading Path、Token 上限、PDF 页码。
- [ingestion.e2e-spec.ts](../../test/ingestion.e2e-spec.ts)：真实 DB/存储/Provider 处理、Chunk 维度、Run 状态、重复 Job 幂等。

## 下一步 E5

Chunk Preview、发布（READY_FOR_REVIEW→PUBLISHED）、pgvector 检索、Top-K/阈值和来源映射。
