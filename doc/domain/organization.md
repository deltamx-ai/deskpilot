# E2.2 Organization 领域模型

- **日期**：2026-12-02
- **阶段**：E2.2 Challenge 1–2（Organization / OrganizationMember 数据基础 + HTTP API）
- **状态**：Schema、Migration、Repository、Service、HTTP API 与 E2E 已完成
- **输入**：[E2.2 之后完整开发路线图](../plan/DeskPilot-E2.2之後完整開發路線圖.md)

## 1. 领域边界

Organization 是 SaaS 的租户边界（Tenant Boundary）。它管理“企业/团队”本身，以及用户与企业之间的成员关系；不负责 Workspace、文档、聊天或邀请。

```text
User 1 --- N OrganizationMember N --- 1 Organization
```

- 一个 User 可以加入多个 Organization。
- 一个 Organization 可以有多个 User。
- User 的全局身份来自 E2.1 的 `users` 表；Organization 内的角色来自成员关系。
- Organization 的 Owner 是 `organization_members.role = 'owner'`，不是 `organizations.owner_id` 或 User 的全局属性。

## 2. 为什么需要 OrganizationMember

如果只在 User 上放一个 `organizationId`，一个用户就无法加入多个企业；如果只在 Organization 上放一个 `ownerId`，就无法表达多个 Admin/Member，也会产生“Owner”与“成员”两份真相。

关联表 `organization_members` 解决：

- 多对多关系。
- 每个企业内的角色（owner/admin/member）。
- 成员状态（active/suspended）与加入时间。
- 唯一约束防止同一用户在同一企业重复加入。
- 后续 Workspace 权限、邀请、审计都以成员关系为基础。

## 3. 数据模型

### `organizations`

| 字段         | 类型                  | 约束                                  |
| ------------ | --------------------- | ------------------------------------- |
| `id`         | `uuid`                | 主键，`gen_random_uuid()`             |
| `name`       | `varchar(160)`        | 非空，`btrim(name)` 后不能为空        |
| `slug`       | `varchar(100)`        | 非空、唯一；必须已 `trim + lowercase` |
| `status`     | `organization_status` | `active` / `suspended`，默认 `active` |
| `created_at` | `timestamptz`         | 默认 `now()`                          |
| `updated_at` | `timestamptz`         | 默认 `now()`，Drizzle 更新时刷新      |

索引/约束：

- `organizations_slug_unique`：唯一索引。
- `organizations_name_not_blank_check`：名称不能是空白。
- `organizations_slug_normalized_check`：`slug = lower(btrim(slug))`，数据库兜底规范化。

### `organization_members`

| 字段                        | 类型                         | 约束                                        |
| --------------------------- | ---------------------------- | ------------------------------------------- |
| `id`                        | `uuid`                       | 主键                                        |
| `organization_id`           | `uuid`                       | FK → `organizations.id`，删除级联           |
| `user_id`                   | `uuid`                       | FK → `users.id`，删除级联                   |
| `role`                      | `organization_member_role`   | `owner` / `admin` / `member`，默认 `member` |
| `status`                    | `organization_member_status` | `active` / `suspended`，默认 `active`       |
| `joined_at`                 | `timestamptz`                | 默认 `now()`                                |
| `created_at` / `updated_at` | `timestamptz`                | 时间字段                                    |

约束/索引：

- `organization_members_org_user_unique`：`(organization_id, user_id)` 唯一，防止重复成员。
- `organization_members_user_idx`：按用户查询其加入的企业。
- 唯一索引的 `organization_id` 前缀同时覆盖企业成员查询。
- 外键保证 Organization 和 User 都存在；成员不能指向不存在的租户/用户。

## 4. 建立 Organization 的事务

Repository 的 `createWithOwner()` 在同一个 Drizzle Transaction 中执行：

1. 插入 `organizations`。
2. 插入当前用户的 `organization_members`，`role = 'owner'`、`status = 'active'`。
3. 任一步失败，整个事务回滚。

这样可以避免留下“没有 Owner 的 Organization”。HTTP Service 在 Challenge 2 之后调用这个 Repository 方法，而不是在 Controller 中分两步写入。

## 5. 租户隔离规则

Repository 提供两种访问方式：

- `findById(id)`：仅内部/受控场景使用；后续 API 不应直接把结果返回给任意用户。
- `findByIdForUser(organizationId, userId)`：同时匹配 active membership 与 active organization；非成员返回 `null`。
- `listForUser(userId)`：只查询该用户 active membership 的 active organizations。
- `findMembership(organizationId, userId)`：用于授权策略判断角色和状态。

后续 Service/Guard 必须使用 `findByIdForUser` 或等价的带作用域查询，不能只凭 URL 中的 `organizationId` 查询后直接返回。对外可统一使用 404 隐藏资源存在性。

## 6. Repository

`OrganizationsRepository`：

- `createWithOwner(input)`：事务创建组织与 Owner Membership。
- `findById(id)`。
- `findMembership(organizationId, userId)`。
- `findByIdForUser(organizationId, userId)`。
- `listForUser(userId)`。

`OrganizationSlugAlreadyInUseError` 用于把数据库 `23505` 唯一冲突映射为领域错误；`OrganizationsService` 将其映射为 HTTP 409。`updateById` 只修改传入的 name/slug。

## 7. 测试覆盖

[organization schema/repository E2E](../../test/organizations-schema.e2e-spec.ts) 覆盖：

- 创建 Organization + Owner Membership，名称 trim、slug 规范化。
- Owner 可以读取；非成员不能读取或列出。
- 重复 slug 被拒绝，只保留一条 Organization。
- `(organization_id, user_id)` 唯一约束。
- Owner 用户不存在时外键失败，并回滚 Organization 插入。

[Organization API E2E](../../test/organizations.e2e-spec.ts) 覆盖：

- 未认证请求 401。
- Owner 创建 Organization，自动成为 Owner。
- 列表只包含当前用户的 Organizations。
- 非成员读取/修改返回 404，不泄露资源存在性。
- Owner 可 PATCH；Member 可读但 PATCH 返回 403；Admin 可 PATCH。
- 重复 slug 返回 409。
- 非法 UUID 和非法 create payload 返回 400。

测试数据库由 `test/global-setup.ts` 使用独立 `deskpilot_test` 和 migration 创建，不触碰开发库。

## 8. 本阶段回答的设计问题

1. **为什么 User 与 Organization 不直接做一对多？** 因为一个用户可以属于多个企业；直接放外键无法表达多租户成员关系。
2. **为什么需要 OrganizationMember 中间表？** 它表达多对多关系、组织内角色、状态、加入时间，并提供唯一约束。
3. **Owner 放在 Membership Role 有什么好处？** 角色有明确作用域，便于后续 Admin/Member 和邀请；避免 User 全局角色与 Organization owner 混为一谈。
4. **为什么建立 Organization 需要 Transaction？** Organization 与 Owner Membership 必须同时成功；否则会产生无主租户。
5. **如何阻止未加入 Organization 的 User 读取数据？** Repository 使用带 `userId` + active membership + active organization 的查询，Service/Guard 在资源访问前执行；不能只信 URL 的 organizationId。

## 9. HTTP API

已完成：

| Method | Endpoint                                | 授权                   | 行为                                  |
| ------ | --------------------------------------- | ---------------------- | ------------------------------------- |
| POST   | `/api/v1/organizations`                 | Bearer                 | 建立 Organization，当前用户成为 Owner |
| GET    | `/api/v1/organizations`                 | Bearer                 | 列出当前用户的 Organizations 与角色   |
| GET    | `/api/v1/organizations/:organizationId` | Bearer + active member | 非成员返回 404                        |
| PATCH  | `/api/v1/organizations/:organizationId` | Bearer + Owner/Admin   | Member 返回 403；可修改 name/slug     |

Service 使用 `findByIdForUser` 做租户边界查询；HTTP 层将 slug 唯一冲突映射为 409，非成员映射为 404。

## 10. 下一步

E2.2 已完成最小 Organization 闭环。下一步 E2.3 建立 Workspace：

- Workspace 属于 Organization。
- `(organization_id, slug)` 唯一。
- Organization 的 active member 可存取；Owner/Admin 可建立/修改。
