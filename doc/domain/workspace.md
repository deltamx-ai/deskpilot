# Workspace 领域模型

- **日期**：2026-12-02
- **阶段**：E2 Workspace 租户迁移
- **状态**：Workspace、Membership、Invitation、Refresh Session 已完成；下一步 E3
- **输入**：[DeskPilot API 接口设计与工程实施计划](../plan/DeskPilot_API接口设计与工程实施计划.md)

## 1. 租户边界

Workspace 是 DeskPilot V1 的租户与主要数据隔离边界。

```text
User 1 --- N WorkspaceMember N --- 1 Workspace
```

- 一个 User 可以加入多个 Workspace。
- Workspace 的业务资源必须通过 `workspaceId` 归属。
- 角色属于 Membership，不是 User 的全局属性。
- API 角色值：`OWNER`、`ADMIN`、`KNOWLEDGE_MANAGER`、`MEMBER`。
- Owner 是 `workspace_members.role`，不在 Workspace 上保存第二份 `owner_id`。

## 2. 从 Organization 迁移

原 E2.2 的 `organizations` / `organization_members` 已通过 migration `0003_create_workspaces` 重命名为：

- `workspaces`
- `workspace_members`
- `organization_id` → `workspace_id`

迁移保留历史数据；当前开发/测试库无业务数据。API 层统一输出大写的角色和状态值，数据库内部保留小写 enum 值并映射到 API，避免对已提交 migration 做破坏性重写。

## 3. 数据模型

### `workspaces`

| 字段                        | 类型           | 约束                                                      |
| --------------------------- | -------------- | --------------------------------------------------------- |
| `id`                        | `uuid`         | 主键                                                      |
| `name`                      | `varchar(160)` | 非空，trim 后非空                                         |
| `slug`                      | `varchar(100)` | 非空、唯一、trim + lowercase                              |
| `status`                    | enum           | `active` / `archived` / `suspended`，API 输出 `ACTIVE` 等 |
| `created_at` / `updated_at` | `timestamptz`  | 时间字段                                                  |

### `workspace_members`

| 字段                                      | 类型          | 约束                                               |
| ----------------------------------------- | ------------- | -------------------------------------------------- |
| `id`                                      | `uuid`        | 主键                                               |
| `workspace_id`                            | `uuid`        | FK → `workspaces.id`，级联删除                     |
| `user_id`                                 | `uuid`        | FK → `users.id`，级联删除                          |
| `role`                                    | enum          | owner/admin/knowledge_manager/member；API 输出大写 |
| `status`                                  | enum          | active/suspended；API 输出大写                     |
| `joined_at` / `created_at` / `updated_at` | `timestamptz` | 时间字段                                           |

约束：

- `(workspace_id, user_id)` 唯一。
- `workspace_members_user_idx` 支持按用户查询。

## 4. 创建 Workspace 的事务

`WorkspacesRepository.createWithOwner()` 在同一事务中：

1. 插入 Workspace；
2. 插入当前用户的 Owner Membership；
3. 任一步失败整体回滚。

不会留下没有 Owner 的 Workspace。

## 5. 授权规则

- `findByIdForUser(workspaceId, userId)` 同时要求 active membership + active workspace。
- 非成员读取/修改返回 404，隐藏资源存在性。
- PATCH Workspace 只允许 `OWNER` / `ADMIN`；其他有效成员返回 403。
- `listForUser` 只返回当前用户有效成员的 Workspace。
- 后续 Membership/Invitation/Knowledge Base/Document 查询必须继续带 workspace 过滤。
- Membership 管理命令在事务内锁定 Actor，复核 active Owner/Admin 后再写目标成员。
- E3 关联表使用复合外键/唯一键防止跨 Workspace 错配。

## 6. HTTP API

### Workspace

| Method | Endpoint                          | 授权                   | 行为                               |
| ------ | --------------------------------- | ---------------------- | ---------------------------------- |
| POST   | `/api/v1/workspaces`              | Bearer                 | 创建 Workspace，当前用户成为 Owner |
| GET    | `/api/v1/workspaces`              | Bearer                 | 列出当前用户的 Workspaces 与角色   |
| GET    | `/api/v1/workspaces/:workspaceId` | Bearer + active member | 非成员 404                         |
| PATCH  | `/api/v1/workspaces/:workspaceId` | Bearer + OWNER/ADMIN   | Member 403；修改 name/slug         |

### Membership

| Method | Endpoint                                                | 授权        | 行为                                     |
| ------ | ------------------------------------------------------- | ----------- | ---------------------------------------- |
| GET    | `/api/v1/workspaces/:workspaceId/members`               | 有效成员    | 成员列表                                 |
| PATCH  | `/api/v1/workspaces/:workspaceId/members/:membershipId` | OWNER/ADMIN | 修改 role/status；不能破坏最后一个 Owner |
| DELETE | `/api/v1/workspaces/:workspaceId/members/:membershipId` | OWNER/ADMIN | 移除成员；OWNER 仅 OWNER 可操作          |
| POST   | `/api/v1/workspaces/:workspaceId/leave`                 | 有效成员    | 当前用户离开；最后一个 Owner 返回 409    |

Membership、Invitation 和 Refresh Session 已实现；下一步进入 E3 Knowledge Base + Document Management。

## 7. 测试

- [workspace schema/repository E2E](../../test/workspaces-schema.e2e-spec.ts)
- [workspace HTTP E2E](../../test/workspaces.e2e-spec.ts)

覆盖创建 + Owner、列表隔离、非成员 404、Owner/Admin 更新、Member 403、重复 slug 409、非法 UUID/body 400。

## 8. 下一步

1. Knowledge Base、Document/Ingestion、Retrieval/AI Chat、Feedback/Usage/Audit。
