# DeskPilot API

DeskPilot — AI Knowledge Assistant 的后端。E1 工程骨架与基础设施、E2.1 User + Authentication 已完成；当前租户边界为 Workspace，已提供创建、列表、详情与 Owner/Admin 更新 API；认证已支持 Refresh Cookie 轮换与 logout。

## 技术栈

| 技术            | 说明                                    |
| --------------- | --------------------------------------- |
| Node.js         | 24.x（engines `>=24`）                  |
| pnpm            | 12.x                                    |
| NestJS          | 12.x，Express Adapter，ESM + Vitest     |
| TypeScript      | 6.x，strict mode                        |
| PostgreSQL      | 18 + pgvector                           |
| Redis           | 8                                       |
| ORM / Migration | Drizzle ORM + drizzle-kit               |
| Queue           | BullMQ + `@nestjs/bullmq`               |
| Config          | `@nestjs/config` + Zod                  |
| API Docs        | `@nestjs/swagger`                       |
| DTO Validation  | `class-validator` + `class-transformer` |
| Authentication  | `@nestjs/jwt` + Argon2id                |

技术决策与版本基线见 [技术决策记录](doc/design/decisions.md)。

## 快速开始

### 1. 前置条件

- Node.js 24+
- pnpm 12+
- Podman（本项目使用 `podman compose`，实际调用 `podman-compose 1.6.0`）或 Docker Compose

### 2. 配置环境变量

```bash
# 首次配置时复制；如果本地已有 .env，请保留现有文件，不要覆盖
cp .env.example .env
```

`.env.example` 是对外的事实来源。如果使用已有数据卷，请让 `POSTGRES_PASSWORD`、`POSTGRES_DB` 和 `DATABASE_URL` 与数据卷初始化时保持一致。

### 3. 启动 PostgreSQL 和 Redis

```bash
podman compose up -d
podman compose ps
```

预期两个服务都是 `Up (healthy)`。PostgreSQL 映射到 `127.0.0.1:5432`，Redis 映射到 `127.0.0.1:6379`；如端口冲突，可在 `.env` 中修改 `POSTGRES_PORT` / `REDIS_PORT`，并同步修改 `DATABASE_URL`。

### 4. 安装依赖、执行迁移、启动 API

```bash
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm start:dev
```

应用默认监听 `http://127.0.0.1:3000`，所有业务路由统一位于 `/api/v1`。

## API 端点

| 方法     | 路径                                                                                | 说明                                                 |
| -------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `GET`    | `/api/v1`                                                                           | 默认欢迎信息                                         |
| `POST`   | `/api/v1/echo`                                                                      | 校验冒烟测试，验证全局 ValidationPipe 和统一错误格式 |
| `POST`   | `/api/v1/auth/register`                                                             | 公开；创建用户，返回安全用户视图                     |
| `POST`   | `/api/v1/auth/login`                                                                | 公开；校验凭据并返回 Bearer Access Token             |
| `POST`   | `/api/v1/auth/refresh`                                                              | 使用 HttpOnly Refresh Cookie 轮换 Access Token       |
| `POST`   | `/api/v1/auth/logout`                                                               | 使用 Refresh Cookie 撤销当前会话并清除 Cookie        |
| `GET`    | `/api/v1/auth/me`                                                                   | 需要 `Authorization: Bearer <accessToken>`           |
| `POST`   | `/api/v1/workspaces`                                                                | 需要 Bearer；创建 Workspace，当前用户成为 OWNER      |
| `GET`    | `/api/v1/workspaces`                                                                | 需要 Bearer；列出当前用户加入的 Workspaces           |
| `GET`    | `/api/v1/workspaces/:workspaceId`                                                   | 需要 Bearer；用户必须是有效成员                      |
| `PATCH`  | `/api/v1/workspaces/:workspaceId`                                                   | 需要 Bearer；仅 OWNER/ADMIN 可修改                   |
| `GET`    | `/api/v1/workspaces/:workspaceId/members`                                           | 需要 Bearer；有效成员可查看成员列表                  |
| `PATCH`  | `/api/v1/workspaces/:workspaceId/members/:membershipId`                             | OWNER/ADMIN；不能破坏最后一个 Owner                  |
| `DELETE` | `/api/v1/workspaces/:workspaceId/members/:membershipId`                             | OWNER/ADMIN 移除成员                                 |
| `POST`   | `/api/v1/workspaces/:workspaceId/leave`                                             | 当前成员离开；最后一个 Owner 不可离开                |
| `POST`   | `/api/v1/workspaces/:workspaceId/invitations`                                       | OWNER/ADMIN 创建邀请；原始 Token 只返回一次          |
| `GET`    | `/api/v1/workspaces/:workspaceId/invitations`                                       | OWNER/ADMIN 查看邀请列表                             |
| `POST`   | `/api/v1/workspaces/:workspaceId/invitations/:invitationId/revoke`                  | OWNER/ADMIN 撤销 PENDING 邀请                        |
| `POST`   | `/api/v1/invitations/accept`                                                        | 已登录用户使用一次性 Token 接受邀请                  |
| `POST`   | `/api/v1/workspaces/:workspaceId/knowledge-bases`                                   | OWNER/ADMIN/KNOWLEDGE_MANAGER 创建知识库             |
| `GET`    | `/api/v1/workspaces/:workspaceId/knowledge-bases`                                   | 有效成员查看知识库                                   |
| `GET`    | `/api/v1/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId`                  | 有效成员查看知识库详情                               |
| `PATCH`  | `/api/v1/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId`                  | OWNER/ADMIN/KNOWLEDGE_MANAGER 更新知识库             |
| `DELETE` | `/api/v1/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId`                  | OWNER/ADMIN 归档知识库                               |
| `POST`   | `/api/v1/workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId/documents`        | 管理者上传 PDF/Markdown，202 排队                    |
| `GET`    | `/api/v1/workspaces/:workspaceId/documents/:documentId`                             | 有效成员查看文档/版本                                |
| `GET`    | `/api/v1/workspaces/:workspaceId/ingestion-runs/:runId`                             | 有效成员查询处理任务                                 |
| `POST`   | `/api/v1/workspaces/:workspaceId/documents/:documentId/versions/:versionId/retry`   | 管理者重试失败版本                                   |
| `POST`   | `/api/v1/workspaces/:workspaceId/documents/:documentId/versions/:versionId/publish` | 管理者发布 READY_FOR_REVIEW 版本                     |
| `GET`    | `/api/v1/workspaces/:workspaceId/documents/:documentId/versions/:versionId/chunks`  | 管理者预览 Chunk                                     |
| `POST`   | `/api/v1/workspaces/:workspaceId/conversations`                                     | 创建会话；绑定一个 Knowledge Base                    |
| `GET`    | `/api/v1/workspaces/:workspaceId/conversations`                                     | 当前用户会话列表                                     |
| `GET`    | `/api/v1/workspaces/:workspaceId/conversations/:conversationId`                     | 会话详情                                             |
| `GET`    | `/api/v1/workspaces/:workspaceId/conversations/:conversationId/messages`            | 消息历史                                             |
| `POST`   | `/api/v1/workspaces/:workspaceId/conversations/:conversationId/messages`            | RAG 提问，支持 Idempotency-Key                       |
| `GET`    | `/api/v1/workspaces/:workspaceId/messages/:messageId/sources/:sourceId`             | 获取已验证来源                                       |
| `PUT`    | `/api/v1/workspaces/:workspaceId/messages/:messageId/feedback`                      | 创建/更新评价                                        |
| `GET`    | `/api/v1/workspaces/:workspaceId/messages/:messageId/feedback/me`                   | 我的评价                                             |
| `GET`    | `/api/v1/workspaces/:workspaceId/usage`                                             | OWNER/ADMIN 查看用量                                 |
| `GET`    | `/api/v1/health/live`                                                               | Liveness，只检查进程是否可响应                       |
| `GET`    | `/api/v1/health/ready`                                                              | Readiness，检查 PostgreSQL 和 Redis                  |
| `GET`    | `/api/v1/docs`                                                                      | Swagger UI                                           |
| `GET`    | `/api/v1/docs-json`                                                                 | OpenAPI JSON                                         |

示例：

```bash
curl http://127.0.0.1:3000/api/v1/health/ready

curl -X POST http://127.0.0.1:3000/api/v1/echo \
  -H 'content-type: application/json' \
  -d '{"message":"hello","tag":"smoke"}'
```

所有 API 响应都会带 `x-request-id`；如果调用方传入合法的 `x-request-id`，服务会沿用该值。

受保护接口使用 `Authorization: Bearer <accessToken>`。注册与登录为公开接口；`/auth/me` 需要有效 Access Token。

API 默认受全局 `AccessTokenGuard` 保护；新增公开路由必须显式添加 `@Public()`。

## 常用脚本

| 命令                                | 作用                                        |
| ----------------------------------- | ------------------------------------------- |
| `pnpm start:dev`                    | 开发模式（watch）                           |
| `pnpm build`                        | 编译到 `dist/`                              |
| `pnpm start:prod`                   | 运行编译产物，带 source map                 |
| `pnpm db:generate`                  | 根据 Drizzle schema 生成迁移                |
| `pnpm db:migrate`                   | 应用迁移（包含 pgvector 扩展）              |
| `pnpm db:studio`                    | 打开 Drizzle Studio                         |
| `pnpm test`                         | 单元测试                                    |
| `pnpm test:e2e`                     | E2E 测试（需要 PostgreSQL 和 Redis 已启动） |
| `pnpm lint`                         | oxlint 类型感知检查                         |
| `pnpm typecheck`                    | 全量 TypeScript 检查                        |
| `pnpm format` / `pnpm format:check` | Prettier 格式化 / 检查                      |
| `pnpm start:worker`                 | 启动独立 BullMQ worker 进程（需先 build）   |
| `pnpm start:worker:dev`             | 开发模式启动 worker                         |

## 目录结构

```text
src/
├── main.ts                  # HTTP 入口
├── worker.ts                # 独立 worker 入口
├── app.module.ts            # 根模块
├── app.setup.ts             # main 和 E2E 共用的 HTTP 配置
├── app.controller.ts        # 默认控制器 + echo 校验示例
├── auth/                    # 注册/登录/me、Guard、Public/CurrentUser、DTO
├── users/                   # UsersRepository / UsersService / 安全用户视图
├── workspaces/           # Workspace/WorkspaceMember schema、Repository、Service、Controller
├── security/                # Argon2id PasswordHasher
├── config/                  # ConfigModule、Zod env schema
├── database/                # pg Pool、Drizzle Provider、DatabaseService
│   └── schema/              # Drizzle schema（后续业务表从这里扩展）
├── infrastructure/
│   ├── queue/               # QueueModule（生产者）/ QueueWorkerModule（消费者）
│   └── redis/               # ioredis 客户端与健康检查
├── health/                  # Liveness / Readiness
└── common/
    ├── dto/                 # DTO
    ├── filters/             # 统一异常响应
    ├── interceptors/        # HTTP 请求日志
    ├── logger/              # JSON 结构化日志
    ├── middleware/          # Request ID
    └── utils/
drizzle/                     # 迁移 SQL 和 meta
test/                        # E2E 测试
```

## 环境变量

| 变量                          | 必填   | 说明                                                      |
| ----------------------------- | ------ | --------------------------------------------------------- |
| `NODE_ENV`                    | 否     | `development` / `test` / `production`，默认 `development` |
| `PORT`                        | 否     | API 端口，默认 `3000`                                     |
| `POSTGRES_DB`                 | 否     | 默认 `deskpilot_dev`                                      |
| `POSTGRES_USER`               | 否     | 默认 `deskpilot`                                          |
| `POSTGRES_PASSWORD`           | **是** | 本地开发密码                                              |
| `POSTGRES_PORT`               | 否     | 默认 `5432`                                               |
| `DATABASE_URL`                | **是** | PostgreSQL 连接串                                         |
| `DATABASE_URL_TEST`           | 否     | E2E 测试库；默认从数据库名派生 `_test` 库                 |
| `REDIS_DB_TEST`               | 否     | E2E 测试 Redis DB，默认 `1`                               |
| `REDIS_HOST`                  | 否     | 默认 `127.0.0.1`                                          |
| `REDIS_PORT`                  | 否     | 默认 `6379`                                               |
| `REDIS_PASSWORD`              | 否     | 未设置时为空                                              |
| `REDIS_DB`                    | 否     | 默认 `0`                                                  |
| `HEALTH_CHECK_TIMEOUT_MS`     | 否     | readiness 总预算，默认 `3000`                             |
| `HEALTH_DB_TIMEOUT_MS`        | 否     | DB 探测连接/查询超时，默认 `1500`                         |
| `HEALTH_REDIS_TIMEOUT_MS`     | 否     | Redis 探测连接/命令超时，默认 `1000`                      |
| `JWT_ACCESS_SECRET`           | **是** | JWT 签名密钥，至少 32 字符                                |
| `JWT_ISSUER`                  | 否     | 默认 `deskpilot`                                          |
| `JWT_AUDIENCE`                | 否     | 默认 `deskpilot-api`                                      |
| `JWT_ACCESS_TTL_SECONDS`      | 否     | Access Token 有效期，默认 `900`                           |
| `SWAGGER_ENABLED`             | 否     | `true` / `false`，默认 `false`；生产环境必须为 `false`    |
| `CORS_ORIGINS`                | 否     | 逗号分隔白名单，默认空（不允许跨域）                      |
| `TRUST_PROXY`                 | 否     | 反向代理后设为 `true`，默认 `false`                       |
| `BODY_LIMIT`                  | 否     | JSON/URL-encoded 请求体上限，默认 `100kb`                 |
| `THROTTLE_TTL_MS`             | 否     | 全局限流窗口，默认 `60000`                                |
| `THROTTLE_LIMIT`              | 否     | 全局限流上限，默认 `100`                                  |
| `AUTH_THROTTLE_TTL_MS`        | 否     | 登录/注册限流窗口，默认 `60000`                           |
| `AUTH_THROTTLE_LIMIT`         | 否     | 登录/注册限流上限，默认 `5`                               |
| `REFRESH_TOKEN_PEPPER`        | **是** | Refresh Token HMAC 密钥，至少 32 字符                     |
| `REFRESH_SESSION_TTL_SECONDS` | 否     | Refresh Session 有效期，默认 30 天                        |
| `REFRESH_COOKIE_NAME`         | 否     | Refresh Cookie 名称，默认 `deskpilot_refresh`             |
| `REFRESH_COOKIE_SECURE`       | 否     | Cookie Secure；生产默认 `true`                            |
| `REFRESH_COOKIE_SAME_SITE`    | 否     | `lax` / `strict` / `none`，默认 `lax`                     |
| `INVITATION_TOKEN_PEPPER`     | **是** | 邀请 Token HMAC 密钥，至少 32 字符                        |
| `INVITATION_URL_BASE`         | 否     | 邀请链接 base，默认 `http://localhost:3000/invite`        |
| `STORAGE_ROOT`                | 否     | 私有文件存储根目录，默认 `var/storage`                    |
| `MAX_UPLOAD_BYTES`            | 否     | 单文件上限，默认 20 MiB                                   |
| `EMBEDDING_PROVIDER`          | 否     | `openai` / `local`，默认 `openai`                         |
| `OPENAI_API_KEY`              | 条件   | `EMBEDDING_PROVIDER=openai` 时必填                        |
| `OPENAI_BASE_URL`             | 否     | 默认 `https://api.openai.com/v1`                          |
| `EMBEDDING_MODEL`             | 否     | 默认 `text-embedding-3-small`                             |
| `EMBEDDING_DIMENSIONS`        | 否     | 默认 `1536`，必须与 pgvector 列一致                       |
| `EMBEDDING_BATCH_SIZE`        | 否     | 默认 `32`                                                 |
| `RETRIEVAL_TOP_K`             | 否     | 默认 `6`                                                  |
| `RETRIEVAL_MIN_SCORE`         | 否     | 默认 `0.2`                                                |
| `LLM_PROVIDER`                | 否     | `openai` / `local`，默认 `openai`                         |
| `OPENAI_LLM_MODEL`            | 否     | 默认 `gpt-4.1-mini`                                       |

缺少必填变量时，ConfigModule 会在启动阶段失败并打印字段名，而不是等到第一次访问数据库才报错。

`HEALTH_DB_TIMEOUT_MS` 和 `HEALTH_REDIS_TIMEOUT_MS` 必须小于 `HEALTH_CHECK_TIMEOUT_MS`，否则环境变量校验会拒绝启动。`JWT_ACCESS_SECRET` 必须是至少 32 字符的随机值，不能使用示例占位符。

> 队列消费者只在 worker 进程注册：API 只导入 `QueueModule`，worker 导入 `QueueWorkerModule`。不要把 `QueueWorkerModule` 加入 `AppModule`。

## 数据库与迁移

Drizzle 配置位于 `drizzle.config.ts`，迁移输出目录为 `drizzle/`。

- `drizzle/0000_enable_pgvector.sql` 启用 `vector` 扩展，已纳入迁移流程。
- 修改 `src/database/schema/index.ts` 后执行 `pnpm db:generate` 生成新迁移，再执行 `pnpm db:migrate`。
- 不要依赖手工在容器内执行 `CREATE EXTENSION`；迁移是可重复的初始化路径。

验证 pgvector：

```bash
podman compose exec postgres psql -U deskpilot -d deskpilot_dev \
  -c "SELECT extversion FROM pg_extension WHERE extname = 'vector';"

# Docker Compose 等价命令
docker compose exec postgres psql -U deskpilot -d deskpilot_dev \
  -c "SELECT extversion FROM pg_extension WHERE extname = 'vector';"
```

## 文档

- [技术决策记录](doc/design/decisions.md)
- [E2.1 User + Authentication 设计](doc/design/e2.1-user-auth-decisions.md)
- [Workspace 领域模型](doc/domain/workspace.md)
- [Invitation 领域模型](doc/domain/invitation.md)
- [Knowledge Base 与 Document](doc/domain/document.md)
- [Ingestion Pipeline](doc/domain/ingestion.md)
- [Publishing 与 Retrieval](doc/domain/retrieval.md)
- [Conversation、RAG 与 Feedback](doc/domain/chat.md)
- [部署基线](doc/deployment.md)
- [API V1 实施记录](doc/plan/2026-12-02-api-v1-execution.md)
- [Review 整改记录](doc/plan/2026-12-03-review-remediation.md)
- [2026-12-04 Review 修复记录](doc/plan/2026-12-04-review-fixes.md)
- [修复计划执行记录](doc/plan/2026-12-02-fix-plan-execution.md)
- [审查报告](doc/review/2026-11-29-project-review.md)

## 测试

E2E 测试会连接真实的 PostgreSQL、Redis 和 BullMQ。请先启动容器；测试的 `globalSetup` 会自动创建 `deskpilot_test` 数据库、执行迁移并清理测试数据，Redis 使用独立 DB：

```bash
podman compose up -d
pnpm test
pnpm test:e2e
```

覆盖范围：

- 环境变量校验（缺失字段、端口、默认值）。
- `GET /api/v1`、DTO 校验、统一 400 错误格式。
- Request ID 透传与响应头。
- Swagger UI 可访问。
- Liveness / Readiness。
- BullMQ 测试 Job 的生产与消费。
- API-only 进程不会注册队列消费者；只有 worker 测试模块会消费 Job。
- `users` 表默认值、UUID、Email 唯一约束与规范化约束。
- `workspaces` / `workspace_members` schema、唯一约束、Owner 事务与租户隔离 Repository。
- Workspace HTTP API：创建、列表、详情、Owner/Admin PATCH；非成员 404、Member PATCH 403、重复 slug 409。
- Membership API：成员列表、角色/状态调整、移除、离开；最后一个 active Owner 受保护。
- Invitation API：创建、列表、接受、撤销；Token Hash、一次性 URL、过期与重放保护。
- Knowledge Base/Document API：KB CRUD/归档、PDF/Markdown 上传、版本、Ingestion Run、文档归档。
- Ingestion Worker：Markdown/PDF 解析、结构切块、Embedding、Chunk/Vector 持久化与失败状态。
- Publishing/Retrieval：Chunk 预览、版本发布、失败重试、pgvector 当前发布版本检索。
- Chat/RAG：Conversation、消息、检索增强回答、Source 校验、Feedback、Usage、Audit。
- 注册/登录/me、Argon2id 哈希、重复邮箱、错误密码、无/无效/过期 Token、禁用用户。
- Refresh Cookie 轮换、旧 Token 重放撤销 family、logout 撤销会话。

## 安全与日志

- `.env` 和 `.env.*` 已被 Git 忽略，仅 `.env.example` 可提交。
- Swagger 默认关闭，生产环境启用会拒绝启动；全局启用 Helmet、CORS 白名单、请求体限制和登录/注册限流。
- 生产环境使用环境变量或 Secret Manager 提供数据库/Redis 密码，不要复用本地密码。
- 结构化 JSON 日志不会记录请求体、密码、Token 或 API Key。
- 密码使用 Argon2id 哈希；响应与日志不包含密码哈希、明文密码或 Bearer Token。
- 5xx 错误对外只返回通用消息，详细堆栈只写入服务端日志。

## 当前阶段状态

- [x] ConfigModule + Zod 启动时校验
- [x] Drizzle Pool / DatabaseService / `SELECT 1` 探活
- [x] pgvector 扩展通过 Migration 启用
- [x] BullMQ 测试队列的生产与消费
- [x] 全局前缀、ValidationPipe、统一异常响应、JSON 日志、Request ID、Swagger
- [x] Liveness / Readiness
- [x] 单元测试和 E2E 测试
- [x] E2.1：`users` schema、Repository、Argon2id、AuthService、Bearer JWT、Guard、注册/登录/me API（[设计决策](doc/design/e2.1-user-auth-decisions.md)）
- [x] E2：Workspace 租户迁移、schema、Migration、Owner 事务 Repository、Workspace HTTP API
- [x] E2：Refresh Session、Refresh Cookie 轮换、logout
- [x] E2：Membership 管理（列表、角色/状态、移除、离开、最后一个 Owner 保护）
- [x] E2：Invitation 创建、接受、撤销、过期和重放保护
- [x] E3：Knowledge Base + Document Management（上传/版本/Ingestion Run）
- [x] E4：Parser + Chunker + Embedding + Worker（Markdown/PDF、1536 维向量、幂等 Job）
- [x] E5：发布、Chunk 预览、失败重试与 pgvector 当前发布版本 Retrieval
- [x] E6：Conversation / RAG / Source 校验 / Idempotency
- [x] E7：Feedback / Usage / Audit
- [x] E8/E9：OpenAPI 契约检查、CI 容器构建、Worker/存储/Secret 部署基线
- [x] Review 加固：Invitation 并发、Actor 锁、复合租户 FK、HNSW、current version 触发器
