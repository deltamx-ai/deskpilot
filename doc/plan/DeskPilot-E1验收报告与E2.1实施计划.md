# DeskPilot：E1 验收报告与 E2.1 实施计划

> 文档版本：2026-11-30  
> 项目仓库：[deltamx-ai/deskpilot](https://github.com/deltamx-ai/deskpilot)  
> 当前分支：`main`  
> 当前结论：**E1 基础设施阶段通过；建议进入 E2：身份认证与工作空间业务。**

---

## 1. 本次 Review 的依据

本报告依据两类材料：

1. DeskPilot GitHub `main` 分支当前公开的 README 和 `package.json`。
2. 你在本次对话上传的本机终端验证记录，包括 `podman compose ps`、数据库迁移、build、typecheck、lint、unit tests、E2E tests、HTTP curl 和 pgvector 查询。

说明：我可以确认终端记录中命令的输出，但没有在你的 WSL 机器上重新执行命令，也没有读取你本地未提交的工作区状态。

## 2. E1 验收结论

### 2.1 验收结果总览

| 验收项 | 本次结果 | 结论 |
|---|---:|---|
| PostgreSQL 容器 | `Up (healthy)`，端口 `5432` | 通过 |
| Redis 容器 | `Up (healthy)`，端口 `6379` | 通过 |
| Drizzle migrations | `migrations applied successfully` | 通过 |
| NestJS build | `pnpm build` 成功退出 | 通过 |
| TypeScript | `pnpm typecheck` 成功退出 | 通过 |
| Oxlint | 0 warnings、0 errors | 通过 |
| Unit tests | 4 个文件、16 个测试全部通过 | 通过 |
| E2E tests | 4 个文件、13 个测试全部通过 | 通过 |
| Liveness | `/api/v1/health/live` 返回 HTTP 200 | 通过 |
| Readiness | `/api/v1/health/ready` 返回 HTTP 200，DB / Redis 均为 `up` | 通过 |
| Swagger UI | `/api/v1/docs` 返回 HTTP 200 | 通过 |
| pgvector | `vector` 扩展版本为 `0.8.7` | 通过 |

### 2.2 测试细节

#### 单元测试

```text
Test Files  4 passed (4)
Tests       16 passed (16)
```

覆盖了 timeout 工具、环境变量校验、健康检查服务和 AppController。

健康检查测试期间输出了数据库、Redis 不可用以及超时的 `WARN`。结合测试全部通过以及 E2E 中对 503 的断言，这些日志属于故障场景测试输出，不应仅凭这些 WARN 判断服务故障。

#### E2E 测试

```text
Test Files  4 passed (4)
Tests       13 passed (13)
```

从终端记录可以确认至少覆盖了：

- 无 Worker 进程注册时，队列任务保持 waiting。
- Worker 注册后可以消费测试 Job。
- Readiness 正常时返回 200。
- 数据库和 Redis 探测失败时，Readiness 返回 503。
- `/api/v1`、`POST /api/v1/echo`、DTO 校验与 Request ID 行为。

这部分很有价值：你不只验证了正常路径，也验证了依赖不可用时的系统行为。

#### 真实 HTTP 验证

终端记录显示：

- `GET /api/v1/health/live`：HTTP 200。
- `GET /api/v1/health/ready`：HTTP 200；数据库状态 `up`，Redis 状态 `up`。
- `GET /api/v1/docs`：HTTP 200，返回 Swagger UI HTML。

#### pgvector 验证

执行：

```sql
SELECT extversion
FROM pg_extension
WHERE extname = 'vector';
```

得到 `0.8.7`。这证明当前数据库已经启用了 pgvector 扩展；它尚不代表已经实现文档 embedding 写入或向量检索业务。

### 2.3 一个非阻塞问题：pnpm native binary 提示

每条 pnpm 命令之前都出现了类似提示：

```text
pnpm is running through Node.js because the script that installs its native binary was skipped.
Reinstall pnpm with its build scripts allowed to run the binary directly.
```

这次命令实际执行成功，因此它不是 E1 的功能性失败；但说明 pnpm 的 native binary 安装脚本被跳过，当前使用 Node.js fallback 执行。

建议作为 E2 开始前或 E2.1 完成后的工程维护事项处理：

1. 检查 pnpm 12 的依赖构建脚本审批/允许列表配置。
2. 按 pnpm 当前版本文档允许 pnpm 自身所需的安装脚本。
3. 重新安装或修复 pnpm 后，重新运行 `pnpm --version`、`pnpm build` 和 `pnpm test`。
4. 不要为了消除提示而无差别允许所有依赖的 install scripts；只允许可信且确实需要的脚本。

**优先级：低；不阻塞 E2.1。**

### 2.4 端口配置核对

这次终端输出显示：

- PostgreSQL：`127.0.0.1:5432 -> 5432/tcp`
- Redis：`127.0.0.1:6379 -> 6379/tcp`

当前结果与仓库 README 中的默认端口说明一致。此前出现过 PostgreSQL 映射到 `5433` 的记录，但本次输出已经变成 `5432`；应以当前 `.env` 和 `docker-compose.yml` 的实际配置为准。

### 2.5 E1 最终判断

**E1：通过（Accepted）。**

你已经有了可以继续承载业务开发的工程底座：

- NestJS 12 + ESM + TypeScript strict mode + Vitest。
- ConfigModule + Zod 环境变量校验。
- PostgreSQL + Drizzle + migration。
- pgvector 扩展已启用。
- Redis + BullMQ，API Producer 与独立 Worker Consumer 分离。
- HTTP 基础设施、统一异常响应、Request ID、结构化日志、Swagger。
- Liveness / Readiness 和 Unit / E2E 测试。

现在不建议继续扩展通用基础设施。除 pnpm 提示外，E1 没有明显的验收阻塞项。下一步应开始实现 DeskPilot 的身份和租户业务。

---

## 3. 下一阶段：E2 — Auth + Organization + Workspace + Membership

仓库当前 README 仍将项目标记为 E1，并说明暂时没有业务模块；README 的阶段状态也把 E2（Auth + Workspace + Membership）列为下一阶段。

建议按下面顺序推进，避免一开始就把注册、组织、工作空间、邀请和角色权限全部揉进一个大模块。

| 子阶段 | 目标 | 主要交付 |
|---|---|---|
| E2.1 | User + Authentication | 用户表、注册、登录、当前用户、密码安全、认证 Guard |
| E2.2 | Organization | 企业/组织创建、Owner 关系、组织查询 |
| E2.3 | Workspace | 工作空间创建、列表、详情、组织与工作空间归属约束 |
| E2.4 | Membership | 成员关系、角色、成员查询、权限检查 |
| E2.5 | Invitation | 邀请创建、接受/拒绝、过期、重复邀请和成员加入规则 |

E2.1 先只解决“谁在访问系统”，不要同时做“这个用户属于哪个组织、能访问哪个 Workspace、在 Workspace 中有什么权限”。后面分别由 Organization、Workspace、Membership 负责。

## 4. E2.1 — User + Authentication 实施任务

### 4.1 目标

实现最小但完整的身份认证闭环：

1. 用户可以注册。
2. 用户可以使用凭据登录。
3. 服务端签发并验证访问凭据。
4. 受保护的 API 能识别当前用户。
5. 业务代码通过统一的 `CurrentUser` 入口获取用户，而不是每个 Controller 自己解析 Token。
6. 密码哈希、Token、密钥不会泄露到响应或日志。

### 4.2 本阶段 API 范围

建议第一轮只实现以下 API：

| 方法 | 路径 | 认证 | 用途 |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | 创建用户账号 |
| `POST` | `/api/v1/auth/login` | Public | 校验凭据并返回访问凭据 |
| `GET` | `/api/v1/auth/me` | Required | 获取当前登录用户 |

暂不把邮箱验证、忘记密码、OAuth、MFA、邀请、刷新 Token、会话管理全部塞进第一轮。它们应在认证策略与用户模型稳定后独立规划。

**重要：** `logout` 是否需要持久化 Token 撤销、是否采用 Refresh Token、是否使用 Cookie Session，取决于已有 API 设计文档确定的认证策略。不要在没有确认策略前，把一个无状态 JWT 的“删除客户端 Token”误认为服务端已经完成注销。

### 4.3 领域对象与数据边界

先对照仓库 `doc/` 中已经确定的业务领域设计和数据库设计，再落 Drizzle schema。不要创建第二套与既有文档冲突的 User 模型。

建议至少明确以下字段和约束（具体命名以既有领域文档为准）：

| 字段/规则 | 设计要求 |
|---|---|
| User ID | 使用项目既定主键类型；如果既有设计采用 UUID，就保持 UUID 一致 |
| Email | 规范化后保存；建立唯一约束 |
| Password hash | 只保存哈希，不保存明文密码 |
| Display name | 用户展示名称，按业务规则决定是否必填 |
| Status | 明确禁用/正常等状态语义，不要用散落的布尔值代替完整规则 |
| Created / Updated | 时间字段和时区策略与项目统一 |

Repository 的职责是数据库读写；Service 的职责是注册/登录用例编排；Controller 负责 HTTP 输入输出；Guard 负责认证边界。不要让 Controller 直接操作 Drizzle。

### 4.4 密码处理

建议使用 Argon2id 进行密码哈希和验证。不要使用明文、Base64、MD5、SHA-256 等快速散列函数直接存储密码。OWASP Password Storage Cheat Sheet 推荐新系统优先使用 Argon2id，并给出了最低参数建议；实际参数还应在当前开发/部署环境做性能基准测试。

要求：

- 注册时调用 PasswordHasher，将密码转换为哈希后再交给 Repository。
- 登录时通过 verify 比较密码和已存哈希。
- Repository 的普通 User 查询不返回 `passwordHash`。
- Auth 响应 DTO 不包含 `passwordHash`。
- 认证失败不要区分“邮箱不存在”和“密码错误”，避免泄露账号存在性。
- 不记录请求密码、Authorization Header、Token 或密码哈希。

参考：[OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

### 4.5 JWT / Session 策略

实现前先核对已有 API 设计文档中的 Token 方案。若继续采用 Bearer JWT，至少明确：

- 签名密钥从 ConfigService 读取，不硬编码。
- 设置明确的 `issuer`、`audience` 和有效期。
- 限制允许的签名算法，不接受 Token 自己声明的任意算法。
- 验证签名、过期时间、issuer 和 audience。
- Token 只携带必要身份声明，例如 `sub`，不要把可变化的 Workspace 权限长期写死在 Token 中。
- 第一轮先实现短有效期 Access Token；Refresh Token 的持久化、轮换和撤销另开任务设计。

NestJS 官方认证文档当前还提供 `@nestjs/authentication`，涵盖 Sessions、密码处理、Email verification、Access/Refresh Token 等能力，并支持由应用通过 Store 接入 Drizzle/PostgreSQL。该包目前是 `0.1.x` 预发布版本，因此可以作为技术调研对象，但不要在没有评估版本成熟度、持久化方式及现有 API 设计之前直接替换当前方案。

参考：

- [NestJS Authentication 官方文档](https://docs.nestjs.com/security/authentication)
- [@nestjs/authentication 仓库](https://github.com/nestjs/authentication)

### 4.6 建议目录结构

下面是职责拆分建议，不要求一次性创建所有文件；可按挑战顺序逐步创建。数据库 schema 继续遵循项目现有的 `src/database/schema/` 组织方式。

```text
src/
├── auth/
│   ├── auth.module.ts
│   ├── auth.controller.ts
│   ├── auth.service.ts
│   ├── dto/
│   │   ├── register.dto.ts
│   │   └── login.dto.ts
│   ├── guards/
│   │   └── access-token.guard.ts
│   ├── decorators/
│   │   ├── public.decorator.ts
│   │   └── current-user.decorator.ts
│   └── strategies/                 # 仅当选定的认证实现需要时创建
├── users/
│   ├── users.module.ts
│   ├── users.service.ts
│   └── users.repository.ts
├── security/
│   └── password-hasher.service.ts
└── database/
    └── schema/
        ├── index.ts
        └── users.schema.ts
```

### 4.7 推荐实现顺序（Guided Challenges）

#### Challenge 1：设计 User 数据模型

交付：

- User 领域类型。
- Drizzle `users` schema。
- Email 唯一约束与必要索引。
- 对应 migration。
- `pnpm db:migrate` 成功，能查询新表结构。

学习重点：领域模型与数据库表不是同一个概念；为什么唯一性必须由数据库约束兜底，而不能只靠 Service 先查一次。

#### Challenge 2：实现 UsersRepository

先实现：

- `create()`
- `findById()`
- `findByEmail()`
- 仅认证流程可使用的凭据查询方法（返回哈希时要严格限制调用范围）

学习重点：Repository 封装 Drizzle；区分 User 安全视图和认证凭据；数据库唯一冲突如何转换成领域/HTTP 错误。

#### Challenge 3：实现 PasswordHasher

把密码哈希封装成可注入 Provider，而不是在 AuthService 中散落密码库调用。

学习重点：Provider、依赖倒置、可测试性、密码哈希与密码加密的区别。

#### Challenge 4：实现注册与登录 Use Case

- Register：规范化 Email → 检查/创建用户 → 哈希密码 → 保存 → 返回安全用户视图。
- Login：查找凭据 → 校验密码 → 签发访问凭据 → 返回安全用户视图与 Token。
- 把重复邮箱、凭据错误、禁用用户等情况映射到统一异常格式。

学习重点：Service Layer、业务规则、数据库唯一约束与竞态条件。

#### Challenge 5：实现 Guard 与 CurrentUser

- 验证 Authorization Bearer Token。
- 验证成功后将用户身份放入 Request/ExecutionContext 可访问的位置。
- 实现 `@CurrentUser()` 参数装饰器。
- 注册、登录等匿名路由通过 `@Public()` 或项目统一的公开路由元数据放行。

学习重点：NestJS Guard 执行时机、ExecutionContext、Reflector、自定义装饰器、认证与授权的边界。

#### Challenge 6：完成 E2E 与 Swagger

- 为注册、登录、当前用户 API 增加 Swagger 描述。
- 复用当前全局 ValidationPipe、异常过滤器和响应格式。
- 测试数据库真实约束和认证流程。

---

## 5. E2.1 验收标准（Definition of Done）

### 功能验收

- [ ] 合法用户可以注册。
- [ ] 重复 Email 注册返回明确且统一的冲突错误。
- [ ] 数据库中不存在明文密码。
- [ ] 正确密码能够登录并获取访问凭据。
- [ ] 错误密码返回 401，响应不泄露账号是否存在。
- [ ] 无 Token 访问 `/auth/me` 返回 401。
- [ ] 无效或过期 Token 访问 `/auth/me` 返回 401。
- [ ] 有效 Token 访问 `/auth/me` 返回当前用户。
- [ ] 响应体不包含 `passwordHash`。
- [ ] 公开路由和受保护路由的边界明确。

### 工程验收

```bash
pnpm db:generate   # 仅 schema 发生变化时执行
pnpm db:migrate
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```

- [ ] migration 可重复应用，测试数据库可从空库初始化。
- [ ] Repository、PasswordHasher、AuthService 有合适的单元测试。
- [ ] 注册/登录/当前用户 API 有 E2E 测试。
- [ ] Swagger 能正确显示认证方式和 DTO。
- [ ] 日志没有密码、Token、Authorization Header 或哈希内容。

---

## 6. 当前先不要做的事情

为了控制复杂度，E2.1 暂时不要实现：

- Organization / Workspace 的完整 CRUD。
- 成员邀请与接受邀请。
- Workspace 角色权限和数据隔离 Guard。
- PDF/Markdown 上传、解析、Chunking、Embedding。
- AI 问答与向量检索。
- 完整的 Email verification、Password reset、OAuth、MFA。
- 尚未确定方案的 Refresh Token、Token 黑名单和多设备会话管理。

这些不是不重要，而是应在身份模型和认证边界稳定后逐个实现。

## 7. 本轮建议你实际执行的任务

不要一次性生成整个 Auth 模块。先做 E2.1 的第一个小闭环：

1. 阅读并对照仓库 `doc/` 中的业务领域设计、数据库设计和 API 设计，确认 User 的既有字段与关系。
2. 在 `doc/` 中补充或更新 User + Authentication 的领域规则与 API 决策（尤其是 Email 唯一性、密码规则、Token/Session 方案）。
3. 设计 Drizzle `users` schema 和 migration。
4. 先只提交 Challenge 1 的实现和测试，完成 Review 后再做 Repository。

建议 Git 提交粒度：

```text
feat(database): add users schema and migration
```

完成 Challenge 1 后，提交以下内容进行 Review：

- `src/database/schema/users.schema.ts`
- `src/database/schema/index.ts`
- 新生成的 migration SQL
- 如果更新了领域/数据库/API 文档，也一并提交
- `pnpm db:migrate`、`pnpm typecheck`、`pnpm test` 的结果

**不要提前写完整 AuthService。** 先把 User 的领域含义、唯一性、字段约束和数据库迁移做对，再向上构建认证用例。

---

## 8. 参考资料

- DeskPilot 仓库：[https://github.com/deltamx-ai/deskpilot](https://github.com/deltamx-ai/deskpilot)
- NestJS Authentication：[https://docs.nestjs.com/security/authentication](https://docs.nestjs.com/security/authentication)
- NestJS Authentication package：[https://github.com/nestjs/authentication](https://github.com/nestjs/authentication)
- OWASP Password Storage Cheat Sheet：[https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

