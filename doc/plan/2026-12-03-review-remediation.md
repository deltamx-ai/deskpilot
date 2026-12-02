# 2026-12-03 Review 整改记录

- **Review 输入**：[main 分支深度 Review](DeskPilot-2026-12-03-main分支深度Review与后续开发计划.md)
- **整改日期**：2026-12-03
- **说明**：Review 基于公开 main 的旧快照；本地 main 已包含后续实现。本文记录当前本地 main 对 Review 项的实际状态。

## 已完成

| Review 项                            | 状态             | 处理                                                                                                      |
| ------------------------------------ | ---------------- | --------------------------------------------------------------------------------------------------------- |
| P1-01 Organization 模块残留          | 已解决           | `src/organizations` 已删除；AppModule 只注册 Workspaces/Memberships/Invitations；无 `/organizations` 路由 |
| P1-02 Refresh Session HTTP 闭环      | 已解决           | 登录创建 session；`/auth/refresh`、`/auth/logout`、rotation、replay family revoke、E2E                    |
| P1-03 跨 Workspace 复合一致性        | 已解决           | 0011 migration：复合 FK + 唯一键；`tenant-constraints.e2e-spec.ts` 直接 SQL 验证跨租户写入被拒绝          |
| P2-01 过期 pending Invitation 阻塞   | 已解决           | 创建前将过期 pending 置为 expired；partial unique index `(workspace_id,email) WHERE pending`；重邀请测试  |
| P2-02 Actor 权限 TOCTOU              | 已解决           | Membership update/remove 在事务内锁定 Actor 并复核 active Owner/Admin；目标行与 Owner 规则同事务          |
| P2-04 向量 ANN 索引                  | 已解决           | 0012 migration 添加 pgvector HNSW cosine 索引                                                             |
| P2-05 currentPublishedVersion 一致性 | 已解决（触发器） | 0013 migration 触发器要求指针指向同一 Document 的 Version                                                 |
| P3-01 README/阶段文档                | 已解决           | README、Workspace/Document/Ingestion/Retrieval/Chat 文档已同步                                            |
| P3-02 类型导出                       | 部分             | 主要 select/insert 类型已导出；后续可继续收敛                                                             |

## 仍需后续处理

- **P2-03 Audit 原子性**：审计写入仍发生在业务事务之后，失败只记录 warning；若要强合规，应将关键审计与业务更新放入同一事务或 Outbox。
- 列表 cursor/limit 分页。
- API `{ data, meta }` envelope（当前沿用既有直接 JSON）。
- S3 兼容 Storage Adapter（当前本地私有目录 Adapter）。
- 邮箱验证、SSE、OCR、Reranker、Hybrid Search、完整 RAG 人工评估集。

## 验证

```text
pnpm build         通过
pnpm typecheck     通过
pnpm lint          0 warnings / 0 errors
pnpm test          8 files / 35 tests
pnpm test:e2e      15 files / 83 tests
pnpm db:generate   no schema changes
fresh DB migrate   14 migrations + HNSW + trigger 通过
Docker API/Worker   readiness 200 / worker_started
```

整改提交：`19a85d2`。
