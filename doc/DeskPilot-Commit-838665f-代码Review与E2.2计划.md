# DeskPilot Commit 838665f 代码 Review 与 E2.2 实施计划

- Review 对象：[838665f — feat(auth): implement authentication service with JWT support](https://github.com/deltamx-ai/deskpilot/commit/838665f8e7ef001d39604615565c771b01382160)
- Review 基线：该 commit 的代码和文档，不代表对之后未包含在该 commit 中的改动作出判断。
- Review 日期：2026-12-01
- 结论：**E2.1 的功能闭环与主要负向测试已具备，可以进入 E2.2 Organization；但建议把登录时序侧信道与公开认证接口限流列为安全加固项，并在对外部署前完成。**

---

## 1. 总体评价

这次提交已经从 E1 基础设施进入实际业务能力：用户注册、密码哈希、登录、JWT 签发、全局 Access Token Guard、当前用户查询，以及对应的数据库模型和测试。

这次实现最值得肯定的不是“接口返回 200”，而是代码已经表现出明确的分层边界：

- Controller 负责 HTTP 输入输出，不直接操作数据库。
- AuthService 编排注册、登录、密码校验和 Token 签发。
- UsersService / UsersRepository 负责用户用例与数据库访问。
- PasswordHasherService 封装 Argon2id，不让密码库散落在 Controller 或 Repository。
- 普通用户查询投影安全字段；凭据查询单独暴露给认证流程。
- Guard 验证 JWT 后重新读取用户状态，禁用用户不能仅凭旧 Token 继续访问。

**阶段判断：E2.1 可以视为功能完成，进入 E2.2。** 但“功能完成”不等于已达到公网生产环境的安全标准，见第 4 节。

## 2. 已完成且实现合理的部分

### 2.1 User 数据模型

`src/database/schema/users.schema.ts` 定义了：

- UUID 主键；
- `email`、`password_hash`、`display_name`；
- `active / disabled` 状态枚举；
- `created_at / updated_at` 时间字段；
- email 唯一索引；
- `email = lower(btrim(email))` 数据库 CHECK 约束。

这套设计让邮箱规范化不只依赖应用代码，数据库也会拒绝未规范化的数据。User 表没有提前绑定 Organization / Workspace 外键，也符合“一个用户身份与其租户关系分离”的方向。

参考：[`users.schema.ts`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/database/schema/users.schema.ts)、[`0001_create_users.sql`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/drizzle/0001_create_users.sql)。

### 2.2 Repository 与安全用户视图

`UsersRepository` 使用显式 `userSafeColumns` 做普通查询投影，不把 `passwordHash` 返回给一般业务调用方。密码凭据查询被隔离为 `findCredentialsByEmail()`，并明确标注只供 AuthService 使用。

`UserView` 是从 User 类型中 Pick 出安全字段，`toUserView()` 再做一次显式映射。这种做法有利于防止后续新增敏感列时意外泄露。

可以继续保持这个约定：**Repository 内部可以接触持久化模型，跨业务层返回的默认类型应是安全视图；只有经过明确授权的认证流程才能读取凭据。**

参考：[`users.repository.ts`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/users/users.repository.ts)、[`users.types.ts`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/users/users.types.ts)。

### 2.3 PasswordHasher：Argon2id

`PasswordHasherService` 单独封装 Argon2id，当前参数为：

- memoryCost：19,456 KiB（约 19 MiB）
- timeCost：2
- parallelism：1

`verify()` 对损坏或不支持的哈希采用 fail-closed，验证异常返回 `false`。注册 DTO 最少 12 字符、最多 128 字符；密码不做 trim，避免悄悄改变用户实际输入的密码。

这是一个清楚、可测试、适合继续演进的封装边界。部署硬件或安全目标变化后，应重新 benchmark 哈希成本，不要只凭开发机耗时调整参数。

参考：[`password-hasher.service.ts`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/security/password-hasher.service.ts)、[`register.dto.ts`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/auth/dto/register.dto.ts)。

### 2.4 AuthService 与错误语义

注册流程：邮箱规范化 → 密码哈希 → 调用 UsersService 创建用户 → 将邮箱唯一冲突映射为 409。

登录流程：按规范化邮箱查凭据 → 验证密码 → 检查用户状态 → 签发短期 Access Token。未知邮箱、错误密码、禁用用户均返回通用 401，避免通过错误消息直接泄露账户状态。

Token 携带最小化的 `sub`，签发时设置 issuer、audience 和过期时间，不把 Organization / Workspace 权限固化进长期 Token。这对未来多租户权限变化更灵活。

参考：[`auth.service.ts`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/auth/auth.service.ts)。

### 2.5 AccessTokenGuard

Guard 的实现包含几个重要防线：

1. 通过 Reflector 读取 `@Public()` 元数据；
2. 读取 `Authorization: Bearer ...`；
3. 对 Token 长度做上限约束；
4. 验证时显式限制 HS256，并校验 issuer / audience；
5. 检查 `sub`；
6. 根据 `sub` 回查用户，确认用户仍存在且状态为 active；
7. 将安全用户视图附加到 request，供 `@CurrentUser()` 使用。

特别好的一点：用户被禁用后，即使之前签发的 Access Token 尚未过期，也会在下一次受保护请求中被拒绝。这是“短期 Token + 请求时用户状态检查”的清晰取舍，代价是每次受保护请求都会访问数据库。

参考：[`access-token.guard.ts`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/auth/guards/access-token.guard.ts)、[`auth.module.ts`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/auth/auth.module.ts)。

### 2.6 E2E 覆盖

`test/auth.e2e-spec.ts` 覆盖了：

- 注册成功、email 规范化、数据库只存 Argon2id 哈希；
- 重复邮箱返回 409；
- DTO 校验失败返回 400；
- 未知账户和错误密码返回相同 401 消息；
- 未携带 Token 访问 `/auth/me` 返回 401；
- 正常登录并获得 Bearer Token；
- 有效 Token 访问 `/auth/me`；
- 禁用用户的旧 Token 被拒绝；
- 畸形 Token 被拒绝；
- 过期 Token 被拒绝。

这已经超过最初列出的 5 项负向检查，尤其补上了“禁用账号后旧 Token 失效”这一重要场景。

参考：[`auth.e2e-spec.ts`](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/test/auth.e2e-spec.ts)。

> 验证口径说明：commit 中的决策记录写明单元测试 7 文件 / 31 测试、E2E 6 文件 / 27 测试，以及 build、typecheck、lint、format:check 通过。这些是仓库提交所记录的结果；本次 Review 是静态检查 commit 文件，没有在你的 WSL 环境重新执行命令。

---

## 3. Review 发现与建议

### P1：登录接口存在可被利用的时序差异

**位置：** `src/auth/auth.service.ts` 的 `login()`。

当前流程中，如果邮箱不存在，代码立即返回通用 401；如果邮箱存在，则会执行一次 Argon2id `verify()`，才返回相同 401。

因此虽然错误消息一致，响应耗时仍可能不同。攻击者可通过大量采样，尝试推断某个邮箱是否注册。这是账户枚举的 timing side-channel。

**建议修复：**

- 准备一个预先生成的、符合当前 Argon2id 参数的 dummy hash；
- 邮箱不存在时，也对用户输入密码执行一次 `verify(dummyHash, password)`；
- 最后仍然返回同样的 `401 Invalid email or password`；
- 为未知邮箱和错误密码增加测试，确保两条路径都会调用密码验证器。

不要在每次未知账户登录时重新 hash 一个 dummy password；那会引入额外且不必要的成本。dummy hash 应是固定的有效 Argon2id 哈希，并与当前参数保持一致。

### P1：公开认证接口还缺少速率限制

**位置：** `POST /auth/register`、`POST /auth/login`。

注册和登录都是公开端点，Argon2id 又是有意设计为消耗 CPU / 内存的算法。没有速率限制时，攻击者可以反复请求登录或注册，造成密码验证资源消耗，或进行密码猜测。

**建议：**

- 在 API 层对登录和注册分别增加限流；
- 优先采用可跨多个 API 实例共享的 Redis 限流方案，而不是仅依赖单进程内存计数；
- 对登录可结合 IP 与规范化账号标识设计策略，避免单一维度造成误伤；
- 返回 429，并记录必要的安全事件，但不能记录密码、Token 或完整 Authorization Header。

这项可以作为 E2.1 Hardening 紧随 E2.2 实施；如果准备开放公网注册或登录，则应作为上线阻断项先完成。

### P2：数据库唯一冲突映射过于宽泛

**位置：** `src/users/users.repository.ts` 的 `getPostgresErrorCode()` 与 `create()`。

当前只要捕获到 PostgreSQL `23505`，就映射为 `EmailAlreadyInUseError`。目前 users 表只有 email 唯一索引，所以现阶段行为成立；但未来如果 users 表新增其他唯一约束，这些冲突也会被错误地说成“邮箱已注册”。

**建议：** 同时检查 PostgreSQL 错误的 `constraint` / `constraint_name` 是否为 `users_email_unique`，只有该约束才映射为 `EmailAlreadyInUseError`；其他唯一冲突应保留为对应领域错误或向上抛出。

### P2：Bearer Header 解析可以更严格

**位置：** `src/auth/guards/access-token.guard.ts`。

当前使用 `authorization.split(' ')` 并只读取前两个元素。对于包含额外片段的 header（例如 `Bearer token extra`），额外内容会被忽略。

**建议：** 使用明确的 Bearer 凭据解析规则，确保 scheme 与 token 格式满足预期，拒绝额外凭据片段；同时可按 HTTP 认证 scheme 规则对 `Bearer` 大小写采取一致处理。补充 malformed header 测试。

### P2：补充 JWT 声明与算法边界测试

Guard 当前显式验证 HS256、issuer、audience、exp，并验证 `sub`。实现逻辑是合理的，但 E2E 目前主要覆盖 malformed token 和 expired token。

建议补充以下测试：

- 正确签名但 issuer 错误；
- 正确签名但 audience 错误；
- 使用非允许算法签名；
- 缺少 `sub` 或 `sub` 类型不正确；
- Token 对应的用户记录不存在。

这些是测试加固，不代表从当前代码已经确认存在绕过。

### P3：Guard 每次访问都回查用户的性能取舍

当前实现的优点是禁用用户能快速失效；代价是每个受保护请求都会发起一次用户查询。

**当前阶段建议保持现状。** 对学习项目和第一版 SaaS 来说，正确性、易理解和禁用即时生效比过早缓存更重要。等 API 规模和压测数据明确后，再讨论缓存、会话版本号或撤销列表，不建议现在引入复杂缓存。

---

## 4. E2.1 验收结论

| 项目 | Review 结果 | 说明 |
|---|---|---|
| User Schema / Migration | 通过 | UUID、email 唯一性、规范化约束、状态枚举、时间字段 |
| Repository / Service 分层 | 通过 | 安全视图与凭据查询边界清楚 |
| Argon2id | 通过 | 独立 Provider、参数明确、异常 fail-closed |
| Register / Login / Me | 通过 | HTTP 语义与 DTO 验证清楚 |
| JWT Guard | 通过 | 算法、iss、aud、exp、sub 与用户状态检查 |
| 负向 E2E | 通过 | 重复邮箱、错误密码、无 Token、畸形 Token、过期 Token、禁用用户 |
| 登录 timing side-channel | 待加固 | 未知账户路径缺少 dummy verify |
| Auth rate limiting | 待加固 | 公共接口尚需限流 |
| Header / JWT 边界测试 | 可增强 | 解析严格性与更多声明测试 |

**决策：E2.1 功能验收通过；E2.1 安全加固项进入待办，不阻塞学习型项目开始 E2.2。公网开放前必须处理 timing side-channel 与 rate limiting。**

---

## 5. 下一阶段：E2.2 Organization

Auth 解决的是“谁在访问系统”。Organization 要解决的是“用户属于哪个企业，以及企业数据的边界在哪里”。

建议先不要立即写 Controller。E2.2 的第一步是把 Organization 与成员关系的领域模型决定清楚，再做 migration。

### 5.1 建议的业务边界

建议第一版采用如下关系：

```text
User
  │
  │ 1:N（通过 membership）
  ▼
OrganizationMember  N:1  Organization
                              │
                              │ 1:N
                              ▼
                          Workspace
```

一个 User 可以加入多个 Organization；一个 Organization 有多个 User。关系通过中间表表达，不要把 `organization_id` 直接塞进 `users`，否则用户将无法自然地加入多个企业。

Organization 与 Workspace 是不同层级：Organization 表示企业/租户边界，Workspace 是企业内部承载知识库、文档和问答的协作空间。

### 5.2 E2.2 范围

**本阶段做：**

- 创建 Organization；
- 创建 Organization 时，将当前登录用户自动加入为 Owner；
- 查询当前用户所属的 Organization 列表；
- 查询 Organization 详情，但必须校验当前用户的成员关系；
- 建立 Organization 与 User 的成员关系；
- 为核心流程编写事务与 E2E 测试。

**本阶段暂不做：**

- Workspace；
- 邀请链接、邮件邀请与邀请接受流程；
- 完整 RBAC / 权限策略引擎；
- 跨组织搜索；
- 文档、向量检索和 AI 问答。

### 5.3 建议的数据模型

#### `organizations`

| 字段 | 建议类型 | 规则 |
|---|---|---|
| `id` | UUID | 主键，数据库生成 |
| `name` | varchar(160) | 必填，trim 后非空 |
| `slug` | varchar(80) | 若产品决定使用 URL 标识，则唯一且规范化；否则可先不引入 |
| `status` | enum | `active` / `suspended`，默认 `active` |
| `created_at` | timestamptz | 默认 now() |
| `updated_at` | timestamptz | 默认 now()，并明确 SQL 更新时的更新时间策略 |

#### `organization_members`

| 字段 | 建议类型 | 规则 |
|---|---|---|
| `id` | UUID | 主键 |
| `organization_id` | UUID | FK → organizations.id，删除策略需明确 |
| `user_id` | UUID | FK → users.id，删除策略需明确 |
| `role` | enum | 第一版建议 `owner` / `admin` / `member` |
| `status` | enum | 第一版可先只支持 `active`，或明确预留 `invited`；邀请流程后续再决定 |
| `created_at` | timestamptz | 默认 now() |
| `updated_at` | timestamptz | 默认 now() |

关键约束：

- `UNIQUE (organization_id, user_id)`，防止同一用户重复加入同一组织；
- `INDEX (user_id)`，快速列出用户所属组织；
- `INDEX (organization_id)`，快速列出组织成员；
- 外键删除策略不能随意使用 cascade：组织删除、用户删除属于重要业务规则，应先明确是软删除、限制删除还是级联；
- 每个 Organization 至少要有一个 Owner；Owner 转移与最后一个 Owner 离开组织的规则需要明确。

**重要：** 上述是建议方案，不是当前 commit 已经确定的业务规则。E2.2 Challenge 1 要先在 `doc/design/` 写成决策记录并确认名称、slug、成员角色、软删除和 Owner 转移规则，再生成 migration。

### 5.4 核心事务

创建 Organization 必须在一个数据库事务中完成：

```text
BEGIN
  INSERT organizations (...)
  INSERT organization_members (
    organization_id = newOrganization.id,
    user_id = currentUser.id,
    role = 'owner'
  )
COMMIT
```

如果成员关系插入失败，Organization 创建也必须回滚，不能产生一个没有 Owner 的组织。

`user_id` 必须来自 `@CurrentUser()`，不能信任客户端请求体传入的 ownerUserId。

### 5.5 API 起步建议

| 方法 | 路径 | 用途 | 认证 |
|---|---|---|---|
| `POST` | `/api/v1/organizations` | 创建 Organization，并把当前用户设为 Owner | Bearer |
| `GET` | `/api/v1/organizations` | 列出当前用户所属 Organization | Bearer |
| `GET` | `/api/v1/organizations/:organizationId` | 获取组织详情，必须验证成员关系 | Bearer |

暂时不开放任意 `GET /organizations/:id` 数据读取。每个组织级 API 都必须从当前用户身份出发进行成员关系校验，不能只凭客户端传入的 organizationId 查询。

### 5.6 推荐模块结构

```text
src/
├── organizations/
│   ├── dto/
│   │   ├── create-organization.dto.ts
│   │   └── organization-response.dto.ts
│   ├── organizations.controller.ts
│   ├── organizations.module.ts
│   ├── organizations.service.ts
│   ├── organizations.repository.ts
│   └── organizations.types.ts
├── database/
│   └── schema/
│       ├── organizations.schema.ts
│       ├── organization-members.schema.ts
│       └── index.ts
```

如果当前代码里 `UsersRepository` 和 `UsersService` 的结构已经稳定，E2.2 可以沿用相同模式，但不要为了形式而给每个简单函数增加无意义的抽象。

---

## 6. E2.2 编码挑战与验收标准

### Challenge 1：领域决策与数据库模型

交付：

- `doc/design/e2.2-organization-decisions.md`；
- Organization / OrganizationMember 的 Drizzle schema；
- migration；
- schema / migration 测试。

重点学习：一对多与多对多、Join Table、复合唯一索引、外键、事务边界、租户隔离。

### Challenge 2：Organization Repository

实现：

- create Organization；
- create Owner membership；
- list organizations by user；
- find organization accessible by user；
- transaction wrapper。

Repository 负责数据查询，不负责 HTTP 状态码。

### Challenge 3：Organization Service

实现：

- 创建组织时使用当前用户 ID；
- 把“创建组织 + 创建 Owner 成员关系”作为一个用例；
- 组织列表只返回当前用户所属组织；
- 组织详情先校验 membership。

Service 负责业务规则，不读取 Express Request。

### Challenge 4：Controller / DTO / Swagger

实现三个 API：

- `POST /organizations`；
- `GET /organizations`；
- `GET /organizations/:organizationId`。

Controller 从 `@CurrentUser()` 获取用户，不能从 DTO 接受 userId 作为身份依据。

### Challenge 5：E2E 与隔离测试

至少覆盖：

1. 未登录创建 Organization → 401；
2. 用户 A 创建 Organization → 201；
3. 创建成功后 A 自动成为 Owner；
4. 用户 A 的组织列表包含该 Organization；
5. 用户 B 的组织列表不包含 A 的 Organization；
6. 用户 B 查询 A 的 Organization → 403 或统一 404（需明确产品选择，避免泄露组织存在性）；
7. Organization 创建成功但 Owner membership 写入失败时，整个事务回滚；
8. 重复加入同一 Organization → 受唯一约束保护。

### Challenge 6：质量门禁

本地执行：

```bash
pnpm db:generate
pnpm db:migrate
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
pnpm build
```

提交前更新 README 的 API 清单、项目阶段状态和当前测试结果。

---

## 7. 推荐执行顺序

1. 先处理或记录 E2.1 安全加固：dummy verify、认证接口 rate limit；
2. 创建 `e2.2-organization-decisions.md`，写清 Organization、Owner、成员角色和删除策略；
3. 设计并实现 Organization / OrganizationMember schema + migration；
4. 实现 Repository 与 Service，并先验证事务；
5. 实现三个最小 API；
6. 补充租户隔离 E2E；
7. 跑全套质量门禁并更新 README。

**下一次实际编码任务建议只做 Challenge 1：先写 Organization 领域决策文档和关系图，不要一次生成完整 Organization 模块。** 这是理解 SaaS 多租户数据模型最关键的一步。

---

## 8. 源码索引

- [Commit 838665f](https://github.com/deltamx-ai/deskpilot/commit/838665f8e7ef001d39604615565c771b01382160)
- [E2.1 决策文档](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/doc/design/e2.1-user-auth-decisions.md)
- [AuthService](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/auth/auth.service.ts)
- [AccessTokenGuard](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/auth/guards/access-token.guard.ts)
- [UsersRepository](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/users/users.repository.ts)
- [PasswordHasherService](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/src/security/password-hasher.service.ts)
- [Auth E2E](https://github.com/deltamx-ai/deskpilot/blob/838665f8e7ef001d39604615565c771b01382160/test/auth.e2e-spec.ts)

