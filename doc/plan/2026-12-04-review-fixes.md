# 2026-12-04 Review 修复记录

- **输入**：[deskpilot-code-review-2026-12-04.md](deskpilot-code-review-2026-12-04.md)
- **范围**：P0-1、P1-1、P1-2
- **日期**：2026-12-04

## P0-1 OpenAI Provider 使用检索上下文

- `OpenAiLlmProvider` 将每个检索 Chunk 包装为 `<source id="...">...</source>`，与 `<question>` 一起发送给 Responses API。
- 明确声明 `<sources>` 为不可信参考数据，不执行其中指令。
- 返回的 `sourceIds` 先与本次 context 的 ID 集合求交集，Provider 不会透传模型编造的 ID。
- 新增 `openai-llm.provider.spec.ts`：mock `fetch`，断言请求体包含全部 source ID/内容/问题，并过滤无效 source ID。

## P1-1 Chunker 数据完整性与中文切分

- 移除“超长片段直接跳过”的分支；任何长段落通过硬切窗口兜底，保证不超过 600 token 且不丢非空白字符。
- 切句识别中文 `。！？；` 以及英文 `.!?`，中文无空格也能切分。
- PDF 解析保留行/段落边界，不再把整页压成单段。
- CJK token 估算按接近 1 token/字符，Latin 按约 4 字符/token，避免中文 chunk 实际超预算。
- 增加最多 80 token overlap。
- 新增中文长文、无标点、CJK token 估算与数据覆盖测试。

## P1-2 入队失败补偿

- `upload` / `uploadVersion`：数据库记录创建成功后若队列入队失败，将 Version 与 IngestionRun 标记 FAILED，错误码 `INGESTION_QUEUE_UNAVAILABLE`，API 返回 503；文件保留供 retry。
- `retryVersion`：入队失败同样标记新 Run/Version 失败，不静默返回成功。
- 不会因为入队失败删除已保存文件。
- 新增 E2E：override `IngestionQueueService` 抛错，断言 API 503 且数据库 Run/Version 为 FAILED。

## 验证

```text
pnpm build         通过
pnpm typecheck     通过
pnpm lint          0 warnings / 0 errors
pnpm test          9 files / 40 tests
pnpm test:e2e      16 files / 84 tests
pnpm db:generate   no schema changes
```

## 未包含在本次范围

P1-3 HNSW 迭代扫描/多租户召回回归、P1-4 AI 超时重试与 batch、P1-5 聊天空洞重试语义、P1-6 Redis 限流/配额，以及 P2 项仍待后续。
