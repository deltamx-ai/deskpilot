# Conversation、RAG 与 Feedback

- **日期**：2026-12-02
- **状态**：E6 对话/RAG + E7 Feedback/Usage/Audit 已完成

## 对话

- Conversation 绑定一个 Workspace + Knowledge Base + 创建者。
- V1 只有创建者可以读取/继续对话；同 Workspace 的其他成员不会自动获得会话访问权。
- 创建 Conversation 时校验 Workspace membership 和 Knowledge Base 状态。

## 提问流程

1. 校验 Conversation 创建者与 Workspace。
2. 保存 User Message（支持 `Idempotency-Key` 唯一约束）。
3. 调用 Retrieval（workspace + knowledgeBase + current published version）。
4. 无证据：保存 `INSUFFICIENT_EVIDENCE` Assistant Message。
5. 构建受限 Context；Source ID 使用真实 Chunk ID。
6. 调 LLM Provider。
7. 只接受本次检索集合内的 Source ID；无有效引用时降级 `NEEDS_HUMAN_REVIEW`。
8. 事务保存 Assistant Message + `message_sources` + Usage Event。
9. 上游失败保存 FAILED Assistant Message 并返回 502。

## Provider

- `LLM_PROVIDER=openai`：OpenAI Responses API，结构化 JSON 输出。
- `LLM_PROVIDER=local`：确定性 Grounded Provider，仅开发/测试。
- `EMBEDDING_PROVIDER` 同样支持 openai/local。
- Token/成本不来自客户端；Usage Event 记录真实 Provider 返回值和延迟。

## Source

- `message_sources` 保存 Chunk、Document、Version、标题、文件名、页码、Heading Path、Excerpt。
- 来源详情只对 Conversation 创建者开放；不暴露 embedding、私有 storage key 或 Provider 原始响应。

## Feedback

- `PUT /workspaces/:workspaceId/messages/:messageId/feedback`
- `GET .../feedback/me`
- 只能评价当前用户可访问的 Assistant Message；`(message_id, user_id)` 唯一，PUT 为幂等 upsert。
- rating：POSITIVE / NEGATIVE；NEGATIVE 可附 reason/comment。

## Usage 与 Audit

- `ai_usage_events` 记录 generation/embedding、模型、token、延迟、成功/失败。
- `GET /workspaces/:workspaceId/usage` 仅 OWNER/ADMIN，返回 token/request 与文档/存储汇总。
- `audit_logs` 追加记录 membership、invitation、document 发布/归档等关键操作。
