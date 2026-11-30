# DeskPilot 项目审查报告

> **状态更新（2026-11-30）：** E1.3–E1.7 已在当前工作区补全，包含 ConfigModule/Zod、DatabaseModule/Drizzle、QueueModule、HTTP 基础设施、Health 与测试；后续 P2/P3 修复也已执行，见 [后续操作计划](../plan/2026-11-30-review-followup-action-plan.md)。本报告是 2026-11-29 的初始审查快照，当前实现与验证结果以 README 和代码为准。

- **审查日期**：2026-11-29
- **审查对象**：`/home/delta/workspace/ai/deskpilot`
- **审查范围**：源码、测试、构建/运行配置、依赖、Docker Compose、Git 状态、文档
- **审查方式**：静态阅读 + 本地执行构建/类型检查/Lint/测试 + 运行时探测
- **代码状态**：仓库尚无任何 commit，21 个文件处于已暂存状态

## 1. 结论摘要

**当前项目是一个可以跑通 Hello World 的 NestJS 骨架，还不是一个可用的 DeskPilot 服务。** 构建、Lint、类型检查和现有测试全部通过；但存在会直接影响配置生效与测试可信度的高优先级问题，数据库、队列、请求校验、API 文档、健康检查等模块则处于“依赖已安装、代码未接线”的状态。

本次未发现 P0（构建/启动阻断）问题；共整理 4 个 P1、7 个 P2，以及 1 组 P3 工程卫生问题。

| 检查项                                | 结果                                |
| ------------------------------------- | ----------------------------------- |
| `pnpm build`                          | ✅ 通过                             |
| `npx tsc -p tsconfig.json --noEmit`   | ✅ 通过                             |
| `pnpm lint`                           | ✅ 0 warnings / 0 errors            |
| `pnpm test`                           | ✅ 1/1                              |
| `pnpm test:e2e`                       | ✅ 1/1，但未覆盖生产路由            |
| `pnpm test:cov`                       | ✅ 可运行，无覆盖率阈值             |
| `pnpm start:prod`（`node dist/main`） | ✅ 可启动，默认监听 3000            |
| 运行时路由                            | ✅ `/api/v1` 返回 200；`/` 返回 404 |
| `.env` 是否被应用加载                 | ❌ 未加载                           |
| Docker Compose                        | ⚠️ 仅静态审查；本机未安装 Docker    |
| Git 基线                              | ⚠️ 无 commit，无法做变更对比        |

### 关键判断

1. **项目仍处于脚手架阶段**：[`src/app.module.ts`](../../src/app.module.ts#L5-L9) 的 `imports` 为空，只有 Hello World。`drizzle-orm`、`pg`、`bullmq`、`zod`、`@nestjs/swagger` 等依赖已安装，但没有对应模块、配置或业务代码。
2. **`.env` 实际上没有生效**：应用没有接入 `ConfigModule`，入口也没有加载 `dotenv`；`.env` 目前只被 Docker Compose CLI 用于变量插值。
3. **E2E 测试绕过了 `main.ts` 的全局前缀**：测试访问 `/`，生产启动后只提供 `/api/v1`，因此测试通过不代表真实接口可用。
4. **缺少 `.env.example`，且 `.gitignore` 只忽略 `.env` 本身**：新环境无法直接启动 Compose；`.env.production` 之类的文件也可能被误提交。

> 说明：如果这个项目刚创建、业务模块尚未开始，那么“数据库/队列未实现”属于待完成项而非运行故障。本报告将其标记为高优先级完成度问题，是因为依赖声明已经对外表达了这些能力，但代码侧没有任何落点。

## 2. 验证记录

实际执行的命令与结果：

```bash
pnpm build                         # 通过
npx tsc -p tsconfig.json --noEmit  # 通过（含 test/）
pnpm lint                          # 通过，0 warnings / 0 errors
pnpm test                          # 通过，1 test
pnpm test:e2e                      # 通过，1 test
pnpm test:cov                      # 通过，仅覆盖 2 个文件
npx prettier --check "src/**/*.ts" "test/**/*.ts"  # 通过
```

运行时探测：

```text
node dist/main.js
GET http://127.0.0.1:3000/          -> 404
GET http://127.0.0.1:3000/api/v1    -> 200 "Hello World!"

临时在 .env 中追加 PORT=3997 后再次启动：
GET http://127.0.0.1:3000/api/v1    -> 200（仍监听 3000）
GET http://127.0.0.1:3997/api/v1    -> 无服务
```

`.env` 已还原为原始两行内容。Docker 未安装，因此 `docker compose config/up` 未执行；Compose 相关结论来自静态阅读和镜像标签核对。

## 3. 问题清单

优先级定义：

- **P1 / 高**：会直接导致配置失效、测试失真或交付预期落空。
- **P2 / 中**：功能缺口、安全与可运维性问题，进入联调/上线前必须处理。
- **P3 / 低**：工程卫生、一致性与可维护性问题。

| ID   | 优先级 | 问题                                                 | 主要位置                                                                                       |
| ---- | ------ | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| P1-1 | 高     | `.env` 从未被应用加载，配置体系未生效                | [main.ts](../../src/main.ts#L5-L7)、[app.module.ts](../../src/app.module.ts#L5-L9)             |
| P1-2 | 高     | E2E 测试与生产启动配置不一致，测试结果不可信         | [main.ts](../../src/main.ts#L6)、[app.e2e-spec.ts](../../test/app.e2e-spec.ts#L15-L24)         |
| P1-3 | 高     | 依赖已安装但全部未接线，项目完成度与依赖声明不一致   | [package.json](../../package.json#L24-L39)、[app.module.ts](../../src/app.module.ts#L5-L9)     |
| P1-4 | 高     | 缺少 `.env.example`，`.gitignore` 未覆盖所有环境文件 | [.gitignore](../../.gitignore#L41-L46)                                                         |
| P2-1 | 中     | 数据库层缺失，pgvector 扩展未启用                    | [docker-compose.yml](../../docker-compose.yml#L3)、[package.json](../../package.json#L35-L36)  |
| P2-2 | 中     | 队列层缺失，Redis 服务无人使用                       | [docker-compose.yml](../../docker-compose.yml#L24-L41)、[package.json](../../package.json#L25) |
| P2-3 | 中     | 请求校验与 API 文档缺失，且校验方案重复              | [app.module.ts](../../src/app.module.ts#L5-L9)、[package.json](../../package.json#L30-L39)     |
| P2-4 | 中     | 没有健康检查与优雅停机                               | [main.ts](../../src/main.ts#L4-L8)                                                             |
| P2-5 | 中     | 安全基线缺失，开发凭据偏弱                           | [main.ts](../../src/main.ts#L5-L7)、[docker-compose.yml](../../docker-compose.yml#L7-L10)      |
| P2-6 | 中     | README 仍是默认模板，且包含与实际不符的描述          | [README.md](../../README.md#L24-L26)、[README.md](../../README.md#L94)                         |
| P2-7 | 中     | 可观测性与 CI 缺失                                   | [AGENTS.md](../../AGENTS.md#L26-L28)                                                           |
| P3-1 | 低     | 工程配置与依赖卫生问题（多项）                       | [tsconfig.json](../../tsconfig.json#L19-L21) 等                                                |

### P1-1 `.env` 没有被应用加载，配置体系形同虚设

**位置**

- [`package.json`](../../package.json#L27) 安装了 `@nestjs/config`
- [`package.json`](../../package.json#L34) 安装了 `dotenv`
- [`src/app.module.ts`](../../src/app.module.ts#L5-L9) 的 `imports: []`，没有 `ConfigModule`
- [`src/main.ts`](../../src/main.ts#L5-L7) 直接读取 `process.env.PORT`

**证据**

- `grep -rn "dotenv\|ConfigModule" src` 无任何结果。
- 在 [`.env`](../../.env#L1-L2) 中追加 `PORT=3997` 后运行 `node dist/main.js`，服务仍监听 3000；访问 3997 无响应。
- `@nestjs/cli` 支持 `--env-file` 参数，但 [`package.json`](../../package.json#L13-L15) 的 `start` / `start:dev` / `start:debug` 脚本都没有传该参数（`start.command.js` 默认 `envFile: []`），所以 `nest start` 不会自动加载 `.env`；`start:prod` 直接执行 `node dist/main`，同样不会加载。
- [`README.md`](../../README.md#L94) 声称 `nest start` 会加载 `.env`，与实际行为不符。

**影响**

- 目前只有 `PORT` 一个环境变量，且因为未被读取而回退到 3000，所以 Hello World 还能跑。
- 一旦接入 Postgres/Redis，`DATABASE_URL`、`REDIS_URL`、密码等全部拿不到，会出现“本地能启动、连依赖就失败”的问题。
- Docker Compose 会自动读取 `.env` 做变量插值，但不会把变量注入未来的应用容器；应用侧仍需显式加载。
- 没有启动时校验，缺少关键变量时不会 fail-fast，而是在第一次访问数据库/队列时才报错。

**建议**

接入 `@nestjs/config`，并用 Zod 做启动时校验（项目已安装 `zod`）：

```ts
// src/config/env.ts
import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  // DB / 队列模块落地前可先 optional()，落地后改为必填并 fail-fast
  DATABASE_URL: z.string().url().optional(),
  REDIS_URL: z.string().url().optional(),
});

export type Env = z.infer<typeof envSchema>;
```

```ts
// src/app.module.ts
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ['.env.local', '.env'],
  validate: (raw) => envSchema.parse(raw),
});
```

`@nestjs/config` 本身会加载 `.env`，接入后可移除重复的 `dotenv` 依赖。过渡方案也可以给 start 脚本加 `--env-file .env`（Node 20.6+ 支持），但生产仍应依赖部署环境变量，并通过 ConfigModule 做校验。

### P1-2 E2E 测试与生产启动配置不一致

**位置**

- [`src/main.ts`](../../src/main.ts#L6) 设置了 `app.setGlobalPrefix('/api/v1')`
- [`test/app.e2e-spec.ts`](../../test/app.e2e-spec.ts#L10-L24) 用 `createNestApplication()` 创建应用，没有设置前缀，并请求 `/`

**证据**

- 生产启动后：`GET /` 返回 404，`GET /api/v1` 返回 200。
- E2E 测试请求 `/`，却返回 200 并通过。
- 测试只覆盖了 controller 的 `getHello()` 路径，没有覆盖真实前缀、全局管道、过滤器、拦截器等启动配置。

**影响**

- 前缀写错、全局管道缺失、过滤器未注册等问题，E2E 都不会发现。
- 未来把 `main.ts` 的配置抽离或修改时，测试无法起到回归保护作用。
- 当前 E2E 的“绿灯”会给人“生产路由已验证”的错觉。

**建议**

把应用启动配置抽成一个共享函数，让 `main.ts` 和 E2E 使用同一套配置：

```ts
// src/app.setup.ts
import type { INestApplication } from '@nestjs/common';

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
  // 后续在这里统一注册 ValidationPipe、过滤器、拦截器、Swagger 等
}
```

```ts
// main.ts 与 e2e 都调用
configureApp(app);
```

测试改为请求 `/api/v1`，并补一个 404 断言验证前缀边界。全局管道/过滤器接入后，也应在 E2E 中覆盖。

### P1-3 依赖已安装但未接线，项目完成度与依赖声明不一致

**现状对照**

| 依赖                                            | 预期用途     | 当前状态                                             |
| ----------------------------------------------- | ------------ | ---------------------------------------------------- |
| `drizzle-orm` / `pg`                            | 数据库访问   | 无 `drizzle.config.*`、无 schema、无 DB 模块、无迁移 |
| `drizzle-kit`                                   | 迁移与生成   | 无配置文件，无 `db:generate` / `db:migrate` 脚本     |
| `bullmq` / `@nestjs/bullmq`                     | 异步队列     | 无 `BullModule`、无队列注册、无 processor            |
| `@nestjs/config` / `dotenv`                     | 配置加载     | 未接入，见 P1-1                                      |
| `@nestjs/swagger`                               | OpenAPI 文档 | 未注册 `SwaggerModule`，无 `/docs`                   |
| `zod` / `class-validator` / `class-transformer` | 请求校验     | 无全局校验管道，无 DTO                               |
| `source-map-support`                            | 生产堆栈映射 | 未导入，`start:prod` 也未开启 source map             |
| `pgvector` 镜像                                 | 向量检索     | 项目内没有启用步骤（无 init SQL、无迁移）            |

**影响**

- 依赖体积、安装时间和攻击面都已经增加，但实际能力仍只有 `GET /`。
- 新人或评审者容易误判项目已具备数据库、队列、校验、文档能力。
- 后续接入时如果缺少整体设计，容易出现“每加一个模块就补一套初始化”的碎片化。

**建议**

二选一，尽快让依赖与代码一致：

1. **按计划落地**：先做一个最小垂直切片（Config + DB + 一个真实业务模块 + 健康检查），再逐步加队列、Swagger、校验。
2. **暂缓落地**：把尚未使用的依赖从 `dependencies` 中移除，等对应模块开始开发时再加回，避免空壳依赖。

如果目标是交付 DeskPilot，建议优先顺序：配置 → 数据库 → 健康检查 → 第一个业务模块 → 队列 → 校验/文档。

### P1-4 环境变量模板缺失，`.gitignore` 覆盖不完整

**位置**

- [`.gitignore`](../../.gitignore#L41-L46) 仅忽略 `.env`、`.env.development.local`、`.env.test.local`、`.env.production.local`、`.env.local`
- [`.env`](../../.env#L1-L2) 存在于工作区，但未被 Git 跟踪
- 项目中没有 `.env.example`

**证据**

- `git ls-files .env` 报错，说明 `.env` 未被提交（这一点是正确的）。
- `git check-ignore .env.production` 无输出，说明 `.env.production` 不会被忽略。
- 新克隆仓库后缺少 `.env`，直接执行 `docker compose up` 会触发 [`docker-compose.yml`](../../docker-compose.yml#L10) 的 `${POSTGRES_PASSWORD:?...}` 并启动失败。

**影响**

- 新环境无法按文档一键启动，必须猜测需要哪些变量。
- `.env.production`、`.env.staging` 等文件可能被误提交，存在泄露真实密码的风险。
- `.env` 与 Compose 的默认值不一致（`.env` 中 `POSTGRES_DB=deskpilot_dev`，Compose 默认是 `deskpilot`），缺少变量时行为会悄然变化。

**建议**

- 提交 `.env.example`，只放占位值，并列出 `NODE_ENV`、`PORT`、`POSTGRES_*`、`DATABASE_URL`、`REDIS_URL` 等变量。
- 将 [`.gitignore`](../../.gitignore#L41-L46) 改为：

```gitignore
.env*
!.env.example
```

- 本地 `.env` 使用 `chmod 600`，不要复用开发密码到生产。
- README 中写明 `cp .env.example .env` 以及各端口的用途。

### P2-1 数据库层缺失，pgvector 扩展未启用

**现状**

- [`docker-compose.yml`](../../docker-compose.yml#L3) 使用 `pgvector/pgvector:0.8.7-pg18-bookworm`，镜像标签本身有效（已在 Docker Hub 核对）。
- 项目没有 `drizzle.config.ts`，没有 `src/db/`，没有 schema、迁移文件或数据库连接模块。
- [`package.json`](../../package.json#L35-L36) 已安装 `drizzle-orm` 和 `pg`，但没有被任何代码引用。
- 即使启动 Postgres，项目里也没有启用扩展的初始化脚本或迁移；需要在目标数据库中执行 `CREATE EXTENSION IF NOT EXISTS vector;`。

**影响**

- 数据库相关功能完全不可用。
- 如果 DeskPilot 计划做向量检索/语义搜索，忘记启用 extension 会在第一次建表或查询时失败。
- 没有迁移机制，后续 schema 变更不可重复、不可审计。

**建议**

- 新增 `drizzle.config.ts`，从 `ConfigService` 读取 `DATABASE_URL`（开发默认 `postgres://deskpilot:...@127.0.0.1:5433/deskpilot_dev`）。
- 新增 `src/db/schema.ts`、`src/db/db.module.ts`，在 `onModuleDestroy` 中关闭连接池。
- 增加脚本：`db:generate`、`db:migrate`、`db:studio`。
- 如果使用 pgvector，增加初始化脚本或迁移：

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

初始化脚本只在空数据卷时执行；已有数据卷需要通过迁移执行。可以把初始化 SQL 挂载到 `docker-entrypoint-initdb.d`，同时保留迁移作为可重复路径。

### P2-2 队列层缺失，Redis 服务无人使用

**现状**

- [`docker-compose.yml`](../../docker-compose.yml#L24-L41) 启动了 Redis 8，并配置了 AOF 和健康检查。
- [`package.json`](../../package.json#L25) 安装了 `@nestjs/bullmq` 和 `bullmq`，但 `src/` 中没有 `BullModule`、队列注册或 processor。
- Redis 没有配置密码；当前仅绑定 `127.0.0.1`，作为本地开发可以接受，但生产环境不能沿用。

**影响**

- Redis 容器空转，BullMQ 能力未落地。
- 一旦开始接入异步任务，如果同时引入数据库与队列，缺少统一关闭逻辑会导致停机时任务丢失。

**建议**

- 用 `BullModule.forRootAsync` 从配置读取 Redis 连接，注册至少一个队列和 `WorkerHost`。
- 在 `main.ts` 中启用 `app.enableShutdownHooks()`，确保 SIGTERM 时关闭 worker 和连接。
- 为队列补充集成测试（可使用 Testcontainers 或 Compose 服务）。

### P2-3 请求校验与 API 文档缺失，且校验方案重复

**现状**

- 同时安装了 `zod`、`class-validator`、`class-transformer`，但没有注册任何全局校验管道，也没有 DTO。
- [`src/app.module.ts`](../../src/app.module.ts#L5-L9) 没有 `SwaggerModule`，`@nestjs/swagger` 未被使用。
- 未来新增写接口时，请求体不会被校验，存在无效输入、字段注入和批量赋值风险。

**建议**

选定一种校验方案，不要长期保留两套：

- **方案 A（推荐，符合 [`AGENTS.md`](../../AGENTS.md#L20) 的方向）**：`StandardSchemaValidationPipe` + Zod，删除 `class-validator`/`class-transformer`（除非 Swagger 的 DTO 生成确实需要它们）。
- **方案 B**：`ValidationPipe` + `class-validator`，保留 DTO 装饰器，移除 Zod。

Swagger 建议在 `configureApp()` 中统一注册；生产环境可关闭或加访问控制。至少提供一个 `/docs`（或 `/api/docs`）入口，并在 README 中说明。

### P2-4 没有健康检查与优雅停机

**现状**

- [`src/main.ts`](../../src/main.ts#L4-L8) 只创建应用并监听端口，没有 `app.enableShutdownHooks()`。
- Compose 为 Postgres/Redis 配置了健康检查，但应用自身没有 `/health` 端点。
- 没有数据库/Redis 连接，因此目前还看不出停机问题；接入后 SIGTERM 可能直接中断请求或队列任务。

**建议**

- 引入 `@nestjs/terminus`，提供 `/health`（或 `/api/v1/health`），检查数据库和 Redis。
- 在 `configureApp()` 中调用 `app.enableShutdownHooks()`。
- 数据库连接池、BullMQ worker 在 `onModuleDestroy` 中显式关闭。
- 部署时把应用健康检查接到 Compose/K8s，并设置合理的 `stop_grace_period`。

### P2-5 安全基线缺失，开发凭据偏弱

**现状**

- 没有 Helmet、CORS 配置、速率限制或认证/授权。
- 运行时响应包含 `X-Powered-By: Express`。
- [`docker-compose.yml`](../../docker-compose.yml#L12) 和 [`docker-compose.yml`](../../docker-compose.yml#L34) 都只绑定 `127.0.0.1`，这是正确的本地开发做法。
- [`.env`](../../.env#L1) 的密码是占位值 `your_secure_password`；Redis 无密码。
- 数据库/Redis 端口绑定在本机，风险暂时可控；一旦改为对外暴露，这些配置不能直接复用。

**建议**

- 至少加入 `helmet`，关闭 `x-powered-by`，明确 CORS 白名单策略。
- 对认证、登录、写入类接口加 `@nestjs/throttler` 限流。
- 生产环境使用强密码/密钥管理服务，不要复用开发 `.env`。
- 如果 API 面向公网，认证与授权需要单独设计，当前项目完全没有。

### P2-6 README 仍是默认模板，且包含与实际不符的描述

**现状**

- [`README.md`](../../README.md#L24-L26) 的 Description 仍是 “Nest framework TypeScript starter repository”。
- README 没有说明 DeskPilot 是什么、如何启动 Compose、需要哪些环境变量、API 前缀、端口（3000/5433/6379）、数据库/队列如何初始化。
- [`README.md`](../../README.md#L94) 声称 `nest start` 会加载 `.env`，但实际不会（见 P1-1）。
- [`AGENTS.md`](../../AGENTS.md#L26-L28) 说明生产遥测应接入 NestJS Observe，但 `ObserveModule` 未注册，README 的 Observe 章节也没有实际落地。

**建议**

重写 README 的快速开始部分，至少包含：

1. 环境要求（Node >= 20、pnpm、Docker）。
2. `pnpm install`、`cp .env.example .env`、`docker compose up -d`。
3. `pnpm start:dev`、`pnpm test`、`pnpm test:e2e`。
4. 端口与路由说明（API `http://127.0.0.1:3000/api/v1`，Postgres `127.0.0.1:5433`，Redis `127.0.0.1:6379`）。
5. 数据库迁移、队列启动、Swagger 地址（实现后补充）。
6. 修正 Observe/`.env` 相关描述，避免误导。

### P2-7 可观测性与 CI 缺失

**现状**

- [`AGENTS.md`](../../AGENTS.md#L26-L28) 要求生产遥测走 NestJS Observe，但 `ObserveModule` 未注册，当前没有任何 traces/metrics/error tracking。
- 没有 `.github/workflows`，没有 CI 跑 build/lint/typecheck/test。
- `test:cov` 没有覆盖率阈值；当前 100% 只覆盖了 2 个文件，不能代表真实覆盖率。
- 没有 `format:check`、`typecheck` 脚本；质量门禁依赖人工记忆。

**建议**

- 增加 CI：`pnpm install --frozen-lockfile` → `pnpm build` → `pnpm lint` → `npx tsc --noEmit` → `pnpm test` → `pnpm test:e2e`。
- 真实业务代码出现后设置覆盖率阈值（例如 lines/functions >= 70–80%）。
- 生产环境接入 Observe 或 OpenTelemetry；本地保留结构化日志与请求 ID。
- 增加 `format:check` 脚本，并把 Prettier 检查纳入 CI。

### P3-1 工程配置与依赖卫生问题

| 问题                                                                    | 位置                                                                             | 建议                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `strictPropertyInitialization: false` 削弱了 `strict`                   | [tsconfig.json](../../tsconfig.json#L20)                                         | 用 `!` 标记 DTO 必填字段，或开启该选项                                                                                                                                                                                               |
| `types` 在基础 tsconfig 中包含 `vitest/globals`，测试全局类型泄漏到构建 | [tsconfig.json](../../tsconfig.json#L21)                                         | 拆出 `tsconfig.spec.json`，基础配置只保留 `node`                                                                                                                                                                                     |
| 生成了 source map，但 `start:prod` 未开启 `--enable-source-maps`        | [package.json](../../package.json#L16)、[tsconfig.json](../../tsconfig.json#L14) | 改为 `node --enable-source-maps dist/main`，或导入 `source-map-support/register`                                                                                                                                                     |
| `source-map-support` 已安装但未使用                                     | [package.json](../../package.json#L55)                                           | 使用它，或删除依赖                                                                                                                                                                                                                   |
| `dotenv` 与 `@nestjs/config` 功能重复                                   | [package.json](../../package.json#L27)、[package.json](../../package.json#L34)   | 接入 ConfigModule 后删除 `dotenv`                                                                                                                                                                                                    |
| 缺少 `engines` 和 `packageManager` 固定                                 | [package.json](../../package.json#L1-L8)                                         | `@nestjs/core` 要求 Node >= 20；`pnpm-workspace.yaml` 使用了当前 pnpm 12 的 `allowBuilds` 配置，不固定 packageManager 时不同 pnpm 版本行为可能不一致；建议固定 `"engines": { "node": ">=20" }` 与 `"packageManager": "pnpm@12.15.0"` |
| `start:prod` 未设置 `NODE_ENV=production`                               | [package.json](../../package.json#L16)                                           | 用 `cross-env` 或在部署环境显式设置                                                                                                                                                                                                  |
| `bootstrap()` 失败时没有捕获和日志                                      | [src/main.ts](../../src/main.ts#L4-L8)                                           | 加 `try/catch` 并用 `Logger` 输出，确保退出码非 0                                                                                                                                                                                    |
| `setGlobalPrefix('/api/v1')` 硬编码版本                                 | [src/main.ts](../../src/main.ts#L6)                                              | 当前可正常工作（已验证），但建议用 `enableVersioning` 管理版本                                                                                                                                                                       |
| `.env` 权限为 644                                                       | [`.env`](../../.env#L1-L2)                                                       | 本地 `chmod 600`；生产使用密钥管理                                                                                                                                                                                                   |
| 仓库无第一个 commit                                                     | Git 状态                                                                         | 完成本轮调整后建立基线 commit，便于后续 review/diff                                                                                                                                                                                  |
| `test:cov` 无覆盖率门槛                                                 | [package.json](../../package.json#L20)                                           | 真实业务落地后设置阈值                                                                                                                                                                                                               |

## 4. 建议的修复顺序

### 第一阶段：配置与测试基线（优先）

1. 新增 `.env.example`，修正 [`.gitignore`](../../.gitignore#L41-L46) 为 `.env*` + `!.env.example`。
2. 接入 `ConfigModule.forRoot()` + Zod 校验，移除重复的 `dotenv`。
3. 抽出 `configureApp()`，让 [`src/main.ts`](../../src/main.ts) 与 [`test/app.e2e-spec.ts`](../../test/app.e2e-spec.ts) 共用前缀/管道/停机配置。
4. E2E 改为访问 `/api/v1`，并补 404 断言。
5. 加 `app.enableShutdownHooks()` 和 `/health`。

### 第二阶段：最小业务切片

1. Drizzle 配置、schema、DB 模块、迁移脚本。
2. 启用 pgvector extension（如果要做向量检索）。
3. 一个真实业务模块 + 对应单元/E2E 测试。
4. BullMQ 队列（有明确异步任务后再加，避免空转）。

### 第三阶段：质量与交付

1. 校验方案二选一，注册全局管道；Swagger 文档。
2. Helmet、CORS、限流等安全基线。
3. README 重写、架构文档、Observe/日志接入。
4. CI 流水线与覆盖率门槛。
5. 清理 TS 配置、source map、`engines`/`packageManager` 等卫生问题。

## 5. 已确认正常 / 不建议改动

- `pnpm build`、`npx tsc -p tsconfig.json --noEmit`、`pnpm lint`、`pnpm test`、`pnpm test:e2e`、`pnpm test:cov`、Prettier 检查全部通过。
- ESM 迁移做得一致：相对导入均带 `.js`，未使用 `__dirname`，`"type": "module"` 与 `module: nodenext` 匹配；`node dist/main` 可正常启动。
- 构建产物目录结构正确，`start:prod` 的 `node dist/main` 可解析到 `dist/main.js`。
- [`docker-compose.yml`](../../docker-compose.yml) 使用 `127.0.0.1` 绑定数据库/Redis 端口，避免默认暴露到局域网；健康检查、`stop_grace_period`、`init: true` 配置合理。
- pgvector 镜像标签 `0.8.7-pg18-bookworm` 经 Docker Hub 核对存在；PostgreSQL 18 官方镜像的数据目录约定下，挂载 `/var/lib/postgresql` 父目录是正确方向（仍建议实际启动一次验证）。
- `pnpm-lock.yaml` 覆盖了 `package.json` 中的全部 33 个依赖；`@nestjs/bullmq`、`@nestjs/config`、`@nestjs/swagger` 等 peer 依赖满足。
- `.env` 未被 Git 跟踪，`dist`、`node_modules`、`*.tsbuildinfo` 均被忽略；没有发现已提交的真实密钥。

## 6. 审查限制

- 本机未安装 Docker，无法执行 `docker compose config/up`，Compose 结论来自静态检查和镜像标签核对。
- 项目没有 commit，无法对比历史变更或确认哪些文件是“新引入”的。
- 没有生产环境访问权限，也没有接入 NestJS Observe，无法基于真实流量/错误数据做运行态分析。
- 运行时 `.env` 探测临时修改过文件，已还原；未修改任何源码。
- 对“数据库/队列/Swagger/校验未实现”的判断基于当前工作区，不排除其他分支已有实现。

## 附录 A：关键文件

- [package.json](../../package.json)
- [src/main.ts](../../src/main.ts)
- [src/app.module.ts](../../src/app.module.ts)
- [test/app.e2e-spec.ts](../../test/app.e2e-spec.ts)
- [docker-compose.yml](../../docker-compose.yml)
- [.gitignore](../../.gitignore)
- [.env](../../.env)
- [README.md](../../README.md)
- [AGENTS.md](../../AGENTS.md)
- [tsconfig.json](../../tsconfig.json)
- [vitest.config.ts](../../vitest.config.ts)

## 附录 B：建议的 `.env.example`

```dotenv
NODE_ENV=development
PORT=3000

# PostgreSQL（对应 docker-compose 的 127.0.0.1:5433）
POSTGRES_DB=deskpilot_dev
POSTGRES_USER=deskpilot
POSTGRES_PASSWORD=change-me
POSTGRES_PORT=5433
DATABASE_URL=postgresql://deskpilot:change-me@127.0.0.1:5433/deskpilot_dev

# Redis（对应 docker-compose 的 127.0.0.1:6379）
REDIS_URL=redis://127.0.0.1:6379
```

> 注意：如果密码包含 `@`、`:`、`/` 等字符，写入 `DATABASE_URL` 时需要做 URL 编码；生产环境不要把真实密码写入任何提交文件。
