# Workspace Invitation

- **日期**：2026-12-02
- **阶段**：E2 Invitation
- **状态**：创建、列表、接受、撤销已完成

## 规则

- `OWNER` / `ADMIN` 才能创建、列表、撤销邀请。
- 邀请角色只能是 `ADMIN`、`KNOWLEDGE_MANAGER`、`MEMBER`；不能通过邀请授予 `OWNER`。
- `targetEmail` 统一 trim + lowercase；接受者登录邮箱必须匹配。
- 原始 Token 只出现在创建响应的一次性 `inviteUrl` 中，数据库只保存 HMAC-SHA256 Hash。
- 有效期由 `expiresInHours` 控制，服务端限制 1–168 小时。
- 接受邀请与创建 Membership 在同一事务内完成；重复接受返回 409。
- 过期邀请标记为 `EXPIRED`，撤销邀请标记为 `REVOKED`；只有 `PENDING` 可撤销。
- 创建前会先把同 Workspace + Email 的过期 PENDING 置为 EXPIRED。
- 已是成员或存在同邮箱有效 PENDING 邀请时，创建返回 409。
- partial unique index 防止并发创建重复 PENDING 邀请。

## API

| Method | Endpoint                                                           |
| ------ | ------------------------------------------------------------------ |
| POST   | `/api/v1/workspaces/:workspaceId/invitations`                      |
| GET    | `/api/v1/workspaces/:workspaceId/invitations`                      |
| POST   | `/api/v1/workspaces/:workspaceId/invitations/:invitationId/revoke` |
| POST   | `/api/v1/invitations/accept`                                       |

## 数据

`workspace_invitations`：workspace_id、email、role、token_hash、status、invited_by、expires_at、accepted_at、created_at。

Token Hash 使用 `INVITATION_TOKEN_PEPPER`；邀请 URL base 来自 `INVITATION_URL_BASE`。

## 测试

[invitations E2E](../../test/invitations.e2e-spec.ts) 覆盖权限、一次性 Token、重复邀请、接受、重放、错误邮箱、撤销和过期。
