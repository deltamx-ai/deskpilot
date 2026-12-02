# API V1 实施记录

- **日期**：2026-12-02
- **输入**：[DeskPilot API 接口设计与工程实施计划](DeskPilot_API接口设计与工程实施计划.md)
- **结论**：V1 后端主链路已具备可运行实现，按模块提交

## 模块与提交

| 模块                                          | 状态 | 提交/位置            |
| --------------------------------------------- | ---- | -------------------- |
| Workspace 租户迁移                            | 完成 | `e8bfa16`            |
| Auth Refresh / logout                         | 完成 | `e73c15e`            |
| Membership                                    | 完成 | `dc5368f`            |
| Invitation                                    | 完成 | `27a4e97`            |
| Knowledge Base / Document / Ingestion Run     | 完成 | `eac25f5`            |
| Parser / Chunker / Embedding / Worker         | 完成 | `165062c`            |
| Publish / Chunk Preview / Retrieval           | 完成 | `6e39c04`            |
| Conversation / RAG / Feedback / Usage / Audit | 完成 | `eb62789`            |
| 部署与质量基线                                | 完成 | `bccd718`            |
| Usage/文档收尾修正                            | 完成 | `4ba046c`、`0a5144f` |

## 已实现能力

- 注册、登录、Refresh Cookie 轮换、重放撤销 family、logout、me。
- Workspace 创建/列表/详情/更新、Owner 事务、租户隔离。
- Membership 列表、角色/状态调整、移除、离开、最后一个 Owner 保护。
- Invitation 创建/列表/接受/撤销、Token Hash、过期、重放保护。
- Knowledge Base CRUD/归档。
- PDF/Markdown 上传、私有存储、Document/Version、Ingestion Run、归档、重试。
- Markdown/PDF 解析、结构切块、OpenAI/Local Embedding、Chunk/Vector 持久化、Worker、幂等处理。
- Ready-for-review 发布、当前发布版本指针、Chunk 预览、pgvector Retrieval。
- Conversation、Message、RAG 回答、Source 验证、Idempotency-Key、Feedback、Usage 汇总、Audit append-only。
- 本地存储 Adapter（`STORAGE_ROOT`）；API/Worker 同镜像，Docker/CI 基线。

## 验证

```text
pnpm build                 通过
pnpm typecheck             通过
pnpm lint                  0 warnings / 0 errors
pnpm format:check          通过
pnpm test                  8 files / 35 tests
pnpm test:e2e              14 files / 77 tests
pnpm db:generate           no schema changes
Docker image               build + API readiness 200 + worker_started
```

## 明确边界

- 当前列表 API 未实现 cursor/limit 分页；返回完整列表。
- 响应使用项目既有的直接 JSON 结构，未整体切换为 API 计划中的 `{ data, meta }` envelope。
- 对象存储仅实现本地私有目录 Adapter；生产可替换 S3 Adapter。
- 未实现邮箱验证、SSE、OCR、Reranker、Hybrid Search。
- OpenAI Provider 需要真实 `OPENAI_API_KEY`；开发/测试使用 `local` Provider。
- RAG 目前是确定性回归测试，不是完整 20–50 题人工评估集。
