# DeskPilot E2.1 认证冒烟测试 Review 与下一步

- 日期：2026-12-01
- 项目：DeskPilot — AI Knowledge Assistant
- 本次依据：用户提供的 HTTP 结构化日志，以及公开 GitHub 仓库当前 `main` 分支 README
- 评审范围：认证主流程的运行证据；不等同于对 Auth 源码的完整安全审计

---

## 1. 本次测试结论

**结论：认证主流程的 happy path 已经完成一次成功的本地冒烟测试，可以进入 Auth 的负向测试与代码 Review。暂时不要仅凭这组日志就宣布 E2.1 完整验收。**

本次日志显示：

| 请求 | HTTP 状态 | 耗时 | 评审结论 |
|---|---:|---:|---|
| `POST /api/v1/auth/register` | 201 | 690 ms | 注册接口成功响应 |
| `POST /api/v1/auth/login` | 200 | 192 ms | 登录接口成功响应 |
| `GET /api/v1/auth/me` | 200 | 23 ms | 当前用户接口成功响应；推测请求已带有效凭证，但日志本身没有展示请求头 |
| `GET /api/v1/health/live` | 200 | 5 ms | 进程存活检查正常 |
| `GET /api/v1/health/ready` | 200 | 109 ms | 就绪检查成功响应 |
| `POST /api/v1/echo` | 201 | 4 ms | 通用 HTTP / DTO 冒烟接口正常 |
| `GET /api/v1` | 304 | 1 ms | 不是 2xx 常规成功响应，但 304 通常表示客户端缓存验证命中；需结合请求的 `If-None-Match` 与响应 `ETag` 确认 |

### 当前可以确认的内容

1. API 能处理注册请求，并返回 `201`。
2. API 能处理登录请求，并返回 `200`。
3. `/auth/me` 能正常返回 `200`。如果该请求确实携带登录后签发的 Bearer Token，则初步证明了登录签发与认证守卫之间的正向链路。
4. Liveness 与 Readiness 接口本次都返回 `200`。
5. HTTP 结构化日志记录了 requestId、method、path、statusCode 和 durationMs；这组日志没有直接暴露密码或 Token 值。

### 目前不能仅凭日志确认的内容

- 密码是否通过 Argon2id（或选定的安全密码哈希算法）哈希保存。
- 注册响应是否完全排除了 `passwordHash` 等敏感字段。
- 登录是否真的校验了密码哈希，而不是只验证请求格式。
- `/auth/me` 是否拒绝无 Token、格式错误 Token、过期 Token 和签名错误 Token。
- JWT 的过期时间、签名算法、issuer / audience 等配置是否合理。
- 重复邮箱、并发重复注册是否由数据库唯一约束可靠兜底。
- 生产环境日志、异常响应和 Swagger 是否会泄露敏感信息。
- 认证模块是否有完整的单元测试与 E2E 测试覆盖。

因此，本次状态建议标记为：**E2.1 Auth happy path：通过；E2.1 Auth 完整验收：待负向测试与源码 Review。**

---

## 2. 特别说明：`GET /api/v1` 返回 304

`304 Not Modified` 本身不代表服务端发生故障。它通常出现在客户端带有 `If-None-Match` 等缓存验证请求头时，服务端发现资源未变化，于是通知客户端继续使用缓存内容。

建议执行：

```bash
# 不带缓存验证头，观察默认响应
curl -i http://127.0.0.1:3000/api/v1

# 检查响应是否提供 ETag / Cache-Control
curl -sSI http://127.0.0.1:3000/api/v1
```

如果不带 `If-None-Match` 仍返回 304，检查 Express / Nest 的 ETag 与缓存设置，以及相关中间件。对 API 根路径而言，返回 200 JSON 通常更直观；如果 304 是预期缓存行为，也应在 README 中说明。

---

## 3. E2.1 剩余验收：先补齐失败路径

建议按下面顺序补测试。使用专门的测试邮箱，不要把真实密码或真实 Token 粘贴到日志、Git 仓库或 Review 文档中。

| 编号 | 场景 | 预期结果 | 为什么重要 |
|---|---|---|---|
| A1 | 注册时缺少必填字段 | 400 | 验证 DTO / ValidationPipe |
| A2 | 注册邮箱格式错误 | 400 | 验证输入边界 |
| A3 | 两次注册相同邮箱 | 409（或项目统一约定的冲突响应） | 验证业务冲突处理 |
| A4 | 密码不符合密码策略 | 400 | 验证密码规则 |
| A5 | 使用错误密码登录 | 401 | 验证密码哈希比对 |
| A6 | 使用不存在的邮箱登录 | 401 | 对外尽量使用统一认证失败消息，避免邮箱枚举 |
| A7 | `/auth/me` 不带 Authorization | 401 | 验证 Guard 默认拒绝 |
| A8 | `/auth/me` 携带格式错误 Token | 401 | 验证 Token 解析失败路径 |
| A9 | `/auth/me` 携带过期 Token | 401 | 验证 exp 校验 |
| A10 | `/auth/me` 携带被篡改签名的 Token | 401 | 验证签名校验 |
| A11 | 注册与登录响应体 | 不包含密码、passwordHash、内部凭据 | 防止敏感字段泄露 |
| A12 | 日志与错误响应 | 不包含密码、Token、密钥或完整请求体 | 防止敏感信息泄露 |

> 状态码以项目统一错误协议为准。重点是行为和信息边界，不要为了匹配表格而破坏现有错误响应设计。

### 建议的最小 curl 验收

```bash
# 1. 不带 Token：应该 401
curl -i http://127.0.0.1:3000/api/v1/auth/me

# 2. 无效 Token：应该 401
curl -i http://127.0.0.1:3000/api/v1/auth/me \
  -H 'Authorization: Bearer invalid.token.value'

# 3. 错误密码：应该 401
# 请替换为本地测试账号邮箱；不要使用真实账号
curl -i http://127.0.0.1:3000/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"auth-test@example.com","password":"wrong-password"}'
```

重复注册、字段校验和过期 Token 更适合放到自动化 E2E 测试中，不建议只依赖手工 curl。

---

## 4. Auth 源码 Review 清单

在进入 Organization / Workspace 之前，对照实际代码检查以下事项：

### 数据模型与数据库

- `users.email` 是否有唯一约束；邮箱规范化策略是否一致（例如 trim、lowercase）。
- `password_hash` 是否允许为空需要有明确业务原因；如果暂不支持 OAuth，通常注册用户应有密码哈希。
- `created_at`、`updated_at` 是否有合理默认值和更新策略。
- 数据库唯一约束冲突是否映射为稳定的 409，而不是把 PostgreSQL 原始错误返回客户端。

### 密码与认证

- 使用 Argon2id 等专用密码哈希算法；不使用明文、可逆加密或普通 SHA-256 保存密码。
- 登录时使用安全的 hash verify，不自行比较哈希字符串。
- 错误邮箱与错误密码对外使用相同或足够一致的错误信息。
- JWT Secret 只从配置注入，不硬编码；生产密钥不能提交到 Git。
- 明确 Token 的有效期；验证签名和过期时间。
- Guard 只把必要的用户标识放入 request context，不要把密码哈希暴露给 Controller。

### API 与日志

- 注册与 `/auth/me` 响应使用明确的 Response DTO / presenter 白名单，不直接返回 ORM 行对象。
- HTTP 日志不记录 Authorization 请求头、密码、Token、完整认证请求体。
- 不要把 JWT 放进 URL query string。
- 区分 401（未认证）与 403（已认证但无权限）；后续 Workspace 权限将依赖这个边界。

---

## 5. GitHub 仓库与本地实现的可见性差异

检查时间：2026-12-01。公开仓库 `https://github.com/deltamx-ai/deskpilot` 当前 `main` 分支 README 仍将项目描述为 E1，API 端点清单只有根路径、echo、health 与 docs，没有列出 `/auth/register`、`/auth/login` 或 `/auth/me`。

这意味着本次日志很可能来自你本地尚未推送到公开 `main` 分支的实现，或者仓库 README 尚未更新。当前仅凭公开 README 无法对 Auth 源码做逐行 Review。

建议本地确认：

```bash
git status --short
git branch --show-current
git log -5 --oneline
```

在代码和测试稳定后提交并推送 Auth 实现，同时更新 README 的 API 端点、环境变量、迁移步骤和测试覆盖范围。若希望进行逐文件 Review，需要让 Auth 源码可访问（推送分支，或提供相关文件）。

---

## 6. 下一阶段路线：E2.2 Organization + Workspace + Membership

完成 E2.1 的负向测试和源码 Review 后，下一步不是立刻做文档上传或向量检索，而是建立企业空间与成员关系。它们是后续知识库数据隔离和权限校验的基础。

### 推荐业务模型

```text
User
  │
  ├── OrganizationMembership ── Organization
  │                                  │
  │                                  └── Workspace
  │                                         │
  │                                         └── 后续 Documents / Knowledge Bases
  │
  └── WorkspaceMembership ───── Workspace
```

说明：上图是建议的概念关系示意。Organization 与 Workspace 的实际基数、是否允许一个 Organization 拥有多个 Workspace、成员角色作用域，必须以已经确认的 DeskPilot 领域设计为准；若既有设计未明确，应先写 ADR / 业务决策，不要直接把示意图当成最终 Schema。

### E2.2 Challenge 1：先定规则，不先写 Controller

先回答并固化以下规则：

1. 一个用户是否可以加入多个 Organization？
2. 一个 Organization 是否可以拥有多个 Workspace？
3. Workspace 是否必须归属于 Organization？
4. Organization Owner、Admin、Member 与 Workspace Admin、Member 分别有什么职责？
5. 创建 Organization 时是否自动创建默认 Workspace？
6. 邀请链接邀请的是 Organization 成员，还是特定 Workspace 成员？
7. 用户离开 Organization 后，其 Workspace 访问权限如何变化？

其中前四项决定核心数据模型；第六、七项决定邀请和权限边界。不要在没有业务决策时凭直觉实现。

### E2.2 Challenge 2：设计数据库 Schema

至少评估这些表是否符合既有领域模型：

- `organizations`
- `organization_memberships`
- `workspaces`
- `workspace_memberships`
- 后续需要时再增加 `invitations`

重点检查：

- 外键与 `ON DELETE` 策略。
- 复合唯一约束（例如同一用户不能重复加入同一个组织 / Workspace）。
- 角色字段使用 enum、受约束字符串还是独立角色表。
- 组织创建与 Owner Membership 创建是否需要同一个事务。
- Workspace 的所有业务查询是否具备 workspace scope。

### E2.2 Challenge 3：先实现最小业务闭环

建议按顺序：

1. `POST /api/v1/organizations`：创建 Organization，并在同一事务内创建 Owner Membership。
2. `GET /api/v1/organizations`：列出当前用户所属 Organization。
3. `POST /api/v1/organizations/:organizationId/workspaces`：在有权限的 Organization 下创建 Workspace。
4. `GET /api/v1/workspaces`：仅返回当前用户可访问的 Workspace。
5. `GET /api/v1/workspaces/:workspaceId`：验证成员访问边界。

不要一开始就实现复杂邀请流程；先确保组织、Workspace 和成员授权关系正确。

### E2.2 Challenge 4：必须覆盖的权限测试

- 用户 A 不能读取用户 B 所属且自己未加入的 Organization。
- 非 Owner / Admin 不能执行受限的组织管理操作。
- 未加入 Workspace 的用户不能读取 Workspace 资源。
- 即使用户猜到了另一个 Workspace 的 ID，也不能跨 Workspace 访问。
- 创建 Organization 与 Owner Membership 之间发生错误时，事务必须回滚。
- 删除、停用成员后，相关访问应立即按业务规则失效。

### E2.2 完成标准

- 数据库 Schema 与 Migration 可重复应用。
- Repository / Service / Controller 职责清晰。
- Organization 创建是事务一致的。
- Workspace 查询默认按当前用户权限进行 scope 限制。
- API 文档有请求与响应 DTO。
- Unit / E2E 测试覆盖正常流程、冲突、未认证和越权访问。

---

## 7. 当前执行顺序（不要跳步）

- [x] Auth 注册接口返回 201（本次日志）
- [x] Auth 登录接口返回 200（本次日志）
- [x] Auth me 接口返回 200（本次日志；需确认请求确实携带有效 Token）
- [ ] 补齐 Auth 负向 E2E：错误密码、重复注册、无 Token、无效 Token、过期 Token
- [ ] 检查用户响应与日志是否泄露敏感信息
- [ ] 对 Auth 源码做逐文件 Review
- [ ] 更新并推送 GitHub README / API 文档
- [ ] 决定 Organization / Workspace / Membership 业务规则
- [ ] 设计并 Review E2.2 数据库模型
- [ ] 实现 Organization 与 Workspace 最小业务闭环

**推荐下一次提交：Auth negative-path tests。** 这比马上开始 Workspace Controller 更有价值，因为后续所有 Workspace API 都会依赖认证与用户身份的可靠性。

---

## 参考

- DeskPilot GitHub：<https://github.com/deltamx-ai/deskpilot>
- 本次用户提供的认证与健康检查 HTTP 日志（2026-12-01）
