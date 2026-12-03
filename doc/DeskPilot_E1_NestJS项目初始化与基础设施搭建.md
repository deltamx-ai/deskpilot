# DeskPilot E1：NestJS 项目初始化与基础设施搭建

> **项目：** DeskPilot — AI Knowledge Assistant  
> **阶段：** E1 工程骨架与基础设施  
> **开发方式：** Guided（循序渐进：先理解、再实现、最后验收）  
> **前端策略：** 暂缓前端，先完成后端 API   
> **AI 接入：** 后续通过 OpenAI Provider 接入；本阶段不调用 AI API  
> **技术基线：** NestJS 12 + TypeScript + pnpm + PostgreSQL 18 + Drizzle + pgvector + Redis 8 + BullMQ  
> **文档用途：** 按步骤执行、记录结果和排查问题

---

## 目录

1. [E1 的目标与边界](#1-e1-的目标与边界)
2. [最终架构](#2-最终架构)
3. [技术版本基线](#3-技术版本基线)
4. [E1.1 创建 NestJS 项目](#4-e11-创建-nestjs-项目)
5. [E1.2 使用 Docker Compose 启动 PostgreSQL 和 Redis](#5-e12-使用-docker-compose-启动-postgresql-和-redis)
6. [安装基础依赖](#6-安装基础依赖)
7. [后续目录结构](#7-后续目录结构)
8. [E1 的剩余实施任务](#8-e1-的剩余实施任务)
9. [阶段验收清单](#9-阶段验收清单)
10. [常见问题排查](#10-常见问题排查)
11. [下一课：ConfigModule](#11-下一课configmodule)
12. [官方资料](#12-官方资料)

---

# 1. E1 的目标与边界

这次不是实现业务功能，而是先建立可持续扩展的 NestJS 后端工程。后续 Auth、Workspace、Knowledge Base、Document、RAG 和 AI Chat 都建立在这套基础设施上。

## 1.1 E1 拆分

| 任务 | 内容 | 交付结果 |
|---|---|---|
| E1.1 | NestJS 初始化 | 项目可以启动、构建和测试 |
| E1.2 | Docker Compose | PostgreSQL、Redis 可以启动并通过健康检查 |
| E1.3 | ConfigModule | 环境变量加载、类型转换和启动时校验 |
| E1.4 | DatabaseModule | Drizzle 连接 PostgreSQL，后续管理 pgvector 和 Migration |
| E1.5 | QueueModule | Redis + BullMQ 可以通过 Nest DI 使用 |
| E1.6 | HTTP 基础设施 | 全局前缀、ValidationPipe、异常处理、日志、Request ID、Swagger |
| E1.7 | Health Check 与测试 | Liveness、Readiness、基础测试通过 |

## 1.2 本阶段暂时不做

- 不实现 Auth、Users、Workspace 等业务模块。
- 不创建最终全部业务数据表。
- 不实现 PDF Parser、Chunker、Embedding 和 RAG。
- 不接入前端。
- 不拆微服务，也不部署 Kubernetes。

先确保 API、数据库和 Redis 的运行基础可靠，再逐步添加业务能力。

---

# 2. 最终架构

```mermaid
flowchart TB
    Client["API Client / curl"] --> API["NestJS Application"]

    API --> CONFIG["ConfigModule"]
    API --> DBMOD["DatabaseModule"]
    API --> QUEUE["QueueModule"]
    API --> HEALTH["HealthModule"]

    DBMOD --> DRIZZLE["Drizzle ORM"]
    DRIZZLE --> PG[("PostgreSQL 18 + pgvector")]

    QUEUE --> BULL["BullMQ"]
    BULL --> REDIS[("Redis 8")]

    API --> HTTP["Global Validation / Filter / Logger / Request ID"]
```

各模块的职责：

- **ConfigModule：** 读取并验证环境变量，提供统一配置入口。
- **DatabaseModule：** 创建并管理 PostgreSQL 连接池和 Drizzle 实例。
- **QueueModule：** 注册 BullMQ，统一管理队列和 Redis 连接配置。
- **HealthModule：** 检查 API、数据库和 Redis 是否可用。
- **HTTP 基础设施：** 统一参数校验、异常响应、日志和请求追踪。

后续的业务模块通过 Nest DI 注入这些 Provider，不应各自创建数据库连接池或 Redis 客户端。

---

# 3. 技术版本基线

| 技术 | 选择 | 用途 |
|---|---|---|
| Node.js | 26 LTS | JavaScript 运行时 |
| NestJS | 12.x | 后端框架 |
| TypeScript | Strict Mode | 类型安全 |
| HTTP Adapter | Express | Nest 默认 HTTP Adapter |
| Package Manager | pnpm | 依赖管理 |
| ORM | Drizzle ORM | 数据库访问 |
| PostgreSQL | 18 | 业务数据库 |
| pgvector | 0.8.7 | 向量类型、索引和相似度检索 |
| Redis | 8 | BullMQ 队列存储，后续也可用于缓存 |
| Queue | BullMQ | 后台异步任务 |
| Config Validation | Zod | 环境变量配置校验 |
| DTO Validation | class-validator + class-transformer | HTTP DTO 验证与转换 |
| API Documentation | @nestjs/swagger | OpenAPI / Swagger UI |
| Testing | Jest + Supertest | 单元测试和 E2E 测试 |

**版本说明：** 以上是本项目当前约定的主版本基线。初始化时通过 `node -v`、`pnpm -v`、`pnpm list` 和容器镜像标签核对实际版本；依赖解析后保留 `pnpm-lock.yaml`，团队成员通过 `pnpm install --frozen-lockfile` 使用同一依赖树。不要在项目进行中随意升级主版本。

NestJS 12 的 CLI 支持显式选择 CommonJS：`--type cjs`。CommonJS 模板使用 Jest；默认 ESM 模板使用 Vitest。因为本项目前面已确定 Jest，所以本阶段选择 CommonJS。

---

# 4. E1.1 创建 NestJS 项目

## 4.1 检查开发环境

项目放在 WSL 的 Linux 文件系统中，不建议放在 `/mnt/c` 等 Windows 挂载目录，以减少文件系统性能和 `node_modules` 权限问题。

建议路径：

```text
/home/<linux-user>/workspace/ai/deskpilot-api
```

检查工具：

```bash
node -v
pnpm -v
docker --version
docker compose version
```

Node.js 应使用 26.x LTS。若使用 nvm，执行：

```bash
nvm install 26
nvm use 26
nvm alias default 26
```

如果系统未安装 Docker，先完成 Docker Desktop WSL Integration 或 WSL 内 Docker Engine 配置，再继续本手册。

## 4.2 创建项目

```bash
mkdir -p ~/workspace/ai
cd ~/workspace/ai

pnpm dlx @nestjs/cli@latest new deskpilot-api \
  --package-manager pnpm \
  --type cjs \
  --skip-git \
  --no-observe \
  --skip-skills
```

参数含义：

| 参数 | 作用 |
|---|---|
| `pnpm dlx` | 临时下载并执行 CLI |
| `@nestjs/cli@latest` | 使用当前 CLI 版本 |
| `new deskpilot-api` | 创建名为 deskpilot-api 的项目 |
| `--package-manager pnpm` | 使用 pnpm |
| `--type cjs` | 生成 CommonJS 项目，使用 Jest 测试模板 |
| `--skip-git` | 暂不自动初始化 Git |
| `--no-observe` | 暂不接入 Nest Observe |
| `--skip-skills` | 暂不安装 NestJS Agent Skills |

## 4.3 认识初始化目录

```text
deskpilot-api/
├── src/
│   ├── app.controller.ts
│   ├── app.controller.spec.ts
│   ├── app.module.ts
│   ├── app.service.ts
│   └── main.ts
├── test/
│   ├── app.e2e-spec.ts
│   └── jest-e2e.json
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── nest-cli.json
└── eslint.config.mjs
```

先理解以下文件：

| 文件 | 作用 |
|---|---|
| `main.ts` | Nest 应用启动入口 |
| `app.module.ts` | 根模块，负责组织应用模块 |
| `app.controller.ts` | 默认 HTTP Controller |
| `app.service.ts` | 默认 Service Provider |
| `app.controller.spec.ts` | 默认单元测试 |
| `test/app.e2e-spec.ts` | 默认端到端测试 |
| `package.json` | 依赖和项目脚本 |
| `pnpm-lock.yaml` | 锁定依赖版本 |

## 4.4 启动和验证

```bash
cd ~/workspace/ai/deskpilot-api
pnpm start:dev
```

另开一个终端：

```bash
curl http://localhost:3000
```

预期响应：

```text
Hello World!
```

执行基础质量检查：

```bash
pnpm test
pnpm test:e2e
pnpm build
```

如果 Nest CLI 模板生成的脚本名称有所差异，先查看：

```bash
cat package.json
```

不要在尚未理解脚本的情况下直接覆盖整个 `package.json`。

> `--skip-git` 表示 CLI 不初始化 Git。如果准备使用 Git，可在确认项目文件后执行 `git init`，再添加 `.gitignore` 并提交初始骨架。

**E1.1 验收：** 应用可以启动；默认 API 返回 `Hello World!`；单元测试、E2E 测试和 build 通过。

---

# 5. E1.2 使用 Docker Compose 启动 PostgreSQL 和 Redis

## 5.1 架构

```mermaid
flowchart TB
    N["NestJS in WSL"]
    N -->|"127.0.0.1:5432"| P
    N -->|"127.0.0.1:6379"| R

    subgraph Docker["Docker Compose"]
      P["PostgreSQL 18 + pgvector"]
      R["Redis 8"]
      PV[("postgres_data volume")]
      RV[("redis_data volume")]
      P --- PV
      R --- RV
    end
```

当前让 NestJS 在 WSL 中运行，PostgreSQL 和 Redis 在 Docker 中运行。因此连接主机使用 `127.0.0.1`。未来如果 NestJS 也放进同一个 Compose 网络，数据库主机应改为服务名 `postgres`，Redis 主机应改为 `redis`，不能继续使用容器内的 `127.0.0.1`。

## 5.2 创建 docker-compose.yml

在项目根目录创建 `docker-compose.yml`：

```yaml
services:
  postgres:
    image: pgvector/pgvector:0.8.7-pg18-bookworm
    restart: unless-stopped
    environment:
      POSTGRES_DB: ${POSTGRES_DB:-deskpilot}
      POSTGRES_USER: ${POSTGRES_USER:-deskpilot}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}
    ports:
      - "127.0.0.1:${POSTGRES_PORT:-5432}:5432"
    volumes:
      - postgres_data:/var/lib/postgresql
    healthcheck:
      test:
        - CMD-SHELL
        - pg_isready -U ${POSTGRES_USER:-deskpilot} -d ${POSTGRES_DB:-deskpilot}
      interval: 5s
      timeout: 5s
      retries: 10
      start_period: 10s

  redis:
    image: redis:8-alpine
    restart: unless-stopped
    command:
      - redis-server
      - --appendonly
      - "yes"
    ports:
      - "127.0.0.1:${REDIS_PORT:-6379}:6379"
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 10

volumes:
  postgres_data:
  redis_data:
```

**PostgreSQL 18 卷路径特别提醒：** PostgreSQL 18 官方容器调整了数据目录布局，镜像声明的持久化卷路径为 `/var/lib/postgresql`。这里按 PostgreSQL 18 的布局挂载，不要将旧版本教程里的 `/var/lib/postgresql/data` 原样复制到 PostgreSQL 18 镜像中。

镜像标签固定为 `pgvector/pgvector:0.8.7-pg18-bookworm`，这样能固定 PostgreSQL 主版本和 pgvector 版本，避免 `latest` 标签变化导致开发环境不一致。

## 5.3 创建 .env.example

```dotenv
NODE_ENV=development
PORT=3000

POSTGRES_DB=deskpilot
POSTGRES_USER=deskpilot
POSTGRES_PASSWORD=deskpilot_local_password
POSTGRES_PORT=5432

DATABASE_URL=postgresql://deskpilot:deskpilot_local_password@127.0.0.1:5432/deskpilot

REDIS_HOST=127.0.0.1
REDIS_PORT=6379
```

复制为本地文件：

```bash
cp .env.example .env
```

`.gitignore` 至少包含：

```gitignore
.env
.env.*
!.env.example
node_modules/
dist/
coverage/
```

**安全要求：** `.env` 只放本机，不要提交 Git，不要把数据库密码、OpenAI API Key、Refresh Token 或其他 Secret 发到聊天或截图里。以后连接真实 OpenAI API 时，密钥只通过服务器环境变量或 Secret Manager 提供，不进入前端代码。

上面的数据库密码只是本地开发示例，不可用于生产。

## 5.4 启动容器

```bash
docker compose up -d
```

查看服务状态：

```bash
docker compose ps
```

预期两个服务均为 `Up (healthy)`。容器的实际名称以当前 Compose 项目为准，不必与教程中的示例名称一致。

查看日志：

```bash
docker compose logs -f postgres
docker compose logs -f redis
```

## 5.5 验证 PostgreSQL

```bash
docker compose exec postgres \
  pg_isready -U deskpilot -d deskpilot
```

预期看到类似：

```text
/var/run/postgresql:5432 - accepting connections
```

## 5.6 验证 Redis

```bash
docker compose exec redis redis-cli ping
```

预期：

```text
PONG
```

## 5.7 启用并验证 pgvector

开发阶段先手动验证容器扩展可用：

```bash
docker compose exec postgres psql \
  -U deskpilot \
  -d deskpilot \
  -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

查看版本：

```bash
docker compose exec postgres psql \
  -U deskpilot \
  -d deskpilot \
  -c "SELECT extversion FROM pg_extension WHERE extname = 'vector';"
```

预期版本为：

```text
0.8.7
```

说明：这一步用于确认镜像内的扩展可用。进入正式数据库工程后，应将 `CREATE EXTENSION IF NOT EXISTS vector` 纳入 Drizzle Migration 或受控的数据库初始化流程，而不是依赖开发人员手动执行。

**E1.2 验收：** PostgreSQL 与 Redis 容器为 healthy；PostgreSQL 能连接；Redis 返回 PONG；pgvector 扩展可创建并查询版本。

---

# 6. 安装基础依赖

在项目根目录执行。

## 6.1 运行时依赖

```bash
pnpm add \
  @nestjs/config \
  zod \
  drizzle-orm \
  pg \
  dotenv \
  @nestjs/bullmq \
  bullmq \
  ioredis \
  @nestjs/swagger \
  class-validator \
  class-transformer
```

## 6.2 开发依赖

```bash
pnpm add -D \
  drizzle-kit \
  @types/pg
```

## 6.3 依赖职责

| 依赖 | 在 DeskPilot 中的作用 |
|---|---|
| `@nestjs/config` | Nest 配置模块 |
| `zod` | 环境变量结构、类型和约束验证 |
| `drizzle-orm` | TypeScript ORM 与查询构建器 |
| `pg` | node-postgres 驱动 |
| `drizzle-kit` | Schema 差异与 Migration 工具 |
| `dotenv` | Drizzle CLI 等非 Nest 进程读取 `.env` |
| `@nestjs/bullmq` | BullMQ 与 Nest DI 集成 |
| `bullmq` | Queue、Job、Worker 核心实现 |
| `ioredis` | Redis 客户端，可用于连接检查和后续缓存 |
| `@nestjs/swagger` | 生成 OpenAPI 文档和 Swagger UI |
| `class-validator` | HTTP DTO 字段验证 |
| `class-transformer` | DTO 类型转换 |
| `@types/pg` | PostgreSQL 驱动的 TypeScript 类型 |

**校验职责划分：** 本项目用 Zod 验证环境变量，用 `class-validator` / `class-transformer` 验证 HTTP DTO。不要在一个 DTO 上重复建立两套互相冲突的校验体系。

Drizzle 使用 `node-postgres` 驱动连接 PostgreSQL。后续 `DatabaseModule` 会创建连接池并将 Drizzle 实例作为 Nest Provider 暴露。

安装后检查：

```bash
pnpm list --depth 0
```

提交 `package.json` 和 `pnpm-lock.yaml`。后续在干净环境复现时使用：

```bash
pnpm install --frozen-lockfile
```

---

# 7. 后续目录结构

随着 E1 逐步完成，建议目录演进为：

```text
src/
├── main.ts
├── app.module.ts
│
├── config/
│   ├── config.module.ts
│   ├── env.validation.ts
│   └── env.schema.ts
│
├── database/
│   ├── database.module.ts
│   ├── database.provider.ts
│   ├── database.constants.ts
│   └── schema/
│
├── infrastructure/
│   ├── queue/
│   │   ├── queue.module.ts
│   │   └── queue.constants.ts
│   └── storage/
│       └── storage.interface.ts
│
├── health/
│   ├── health.module.ts
│   ├── health.controller.ts
│   └── health.service.ts
│
└── common/
    ├── filters/
    ├── interceptors/
    ├── middleware/
    └── decorators/

drizzle/
test/
docker-compose.yml
drizzle.config.ts
.env.example
package.json
```

这是 E1 完成后的目标结构，不要求在第一天一次性建立所有目录。每个目录应在对应功能开始时创建，避免空壳模块。

## 7.1 基础模块依赖图

```mermaid
flowchart TB
    APP["AppModule"]
    APP --> CONFIG["ConfigModule"]
    APP --> DATABASE["DatabaseModule"]
    APP --> QUEUE["QueueModule"]
    APP --> HEALTH["HealthModule"]

    CONFIG --> ZOD["Zod Environment Schema"]
    DATABASE --> DBPROVIDER["Drizzle Provider"]
    DBPROVIDER --> PG[("PostgreSQL Pool")]
    QUEUE --> BULL["BullModule"]
    BULL --> REDIS[("Redis")]
    HEALTH --> DBPROVIDER
    HEALTH --> REDIS
```

---

# 8. E1 的剩余实施任务

## E1.3 ConfigModule

目标：将配置集中管理并在应用启动阶段验证。

任务：

- [ ] 创建 Zod 环境变量 Schema。
- [ ] 配置 `ConfigModule.forRoot()`。
- [ ] 明确 `.env` 加载路径和测试环境配置。
- [ ] 验证 `PORT`、`DATABASE_URL`、Redis Host/Port。
- [ ] 对缺少的必需配置快速失败。
- [ ] 通过 `ConfigService` 注入配置，避免业务代码直接读取 `process.env`。

验收：删除 `DATABASE_URL` 后应用应在启动配置阶段失败，并给出清晰错误，而不是等到某个 API 被调用后才失败。

## E1.4 DatabaseModule

目标：建立统一 PostgreSQL 连接和 Drizzle Provider。

任务：

- [ ] 使用 `pg.Pool` 创建连接池。
- [ ] 使用 `drizzle-orm/node-postgres` 初始化 Drizzle。
- [ ] 定义数据库注入 Token。
- [ ] 将 Pool 和 Drizzle DB 暴露为 Provider。
- [ ] 提供模块关闭时的 Pool 释放逻辑。
- [ ] 创建 `drizzle.config.ts`。
- [ ] 测试 `SELECT 1`。
- [ ] 将 pgvector extension 的启用纳入 Migration。

验收：NestJS 可以通过 DI 获取 Drizzle 实例，数据库断开时 Readiness 能识别失败。

## E1.5 QueueModule

目标：建立统一 BullMQ 配置。

任务：

- [ ] 使用 `BullModule.forRoot()` 注册 Redis 连接。
- [ ] 将 Redis Host/Port 从 ConfigService 读取。
- [ ] 创建一个最小测试 Queue。
- [ ] 验证 Producer 能添加 Job。
- [ ] 验证测试 Worker 能消费 Job。
- [ ] 为 Worker 预留独立进程启动入口（后续阶段再拆分）。

验收：可以从 Nest Provider 添加一个测试 Job，并观察它被 Worker 成功消费。

## E1.6 HTTP 基础设施

目标：建立一致的 API 行为。

任务：

- [ ] 设置统一前缀 `/api/v1`。
- [ ] 配置全局 `ValidationPipe`：`whitelist`、`transform`、`forbidNonWhitelisted`。
- [ ] 建立统一异常处理策略。
- [ ] 建立结构化 Logger。
- [ ] 为请求生成或接收 Request ID。
- [ ] 接入 Swagger / OpenAPI。
- [ ] 不记录密码、Token、API Key 和完整敏感请求体。

验收：无效 DTO 返回统一错误格式；Swagger 页面可访问；日志能够关联 Request ID。

## E1.7 Health Check 与测试

目标：区分应用进程存活和依赖服务就绪。

建议端点：

- `GET /api/v1/health/live`：Liveness，只确认应用进程和事件循环能响应。
- `GET /api/v1/health/ready`：Readiness，检查 PostgreSQL 和 Redis 等必需依赖。

验收：数据库或 Redis 不可用时，Readiness 返回失败状态；Liveness 不应因为短暂外部依赖故障而误报应用进程已经死亡。

---

# 9. 阶段验收清单

以下清单可在执行过程中逐项勾选。

## E1.1 NestJS 项目

- [ ] Node.js 26.x 可用。
- [ ] pnpm 可用。
- [ ] NestJS 项目创建成功。
- [ ] `pnpm start:dev` 可以启动。
- [ ] `curl http://localhost:3000` 返回默认内容。
- [ ] `pnpm test` 通过。
- [ ] `pnpm test:e2e` 通过。
- [ ] `pnpm build` 通过。

## E1.2 Docker 基础设施

- [ ] `docker compose up -d` 成功。
- [ ] PostgreSQL 显示 healthy。
- [ ] Redis 显示 healthy。
- [ ] PostgreSQL 连接检查成功。
- [ ] Redis 返回 `PONG`。
- [ ] pgvector 扩展可以创建并查出版本。
- [ ] `.env` 已加入 `.gitignore`。

## E1.3～E1.7 基础模块

- [ ] 环境变量通过 Zod 校验。
- [ ] Drizzle Pool 和 DB Provider 可注入。
- [ ] Drizzle 能执行 `SELECT 1`。
- [ ] Queue 能添加并消费测试 Job。
- [ ] 全局 ValidationPipe 生效。
- [ ] 统一异常响应生效。
- [ ] Request ID 能在日志和响应中追踪。
- [ ] Swagger UI 可以访问。
- [ ] Liveness 和 Readiness 按定义工作。
- [ ] 基础测试和 build 全部通过。

---

# 10. 常见问题排查

## 10.1 端口 5432 或 6379 已被占用

检查：

```bash
ss -ltnp | grep -E ':5432|:6379'
```

如果本机已经运行 PostgreSQL 或 Redis，可以在 `.env` 修改映射端口，例如：

```env
POSTGRES_PORT=5433
REDIS_PORT=6380
```

同时修改 `DATABASE_URL` 对应端口和 Redis 配置。

## 10.2 PostgreSQL 容器一直 unhealthy

检查日志：

```bash
docker compose logs --tail=200 postgres
```

检查：

- `.env` 中 `POSTGRES_PASSWORD` 是否存在。
- 端口是否冲突。
- Docker 磁盘空间是否充足。
- `docker-compose.yml` 缩进是否正确。
- 健康检查中的用户名和数据库名是否一致。

## 10.3 Redis 返回 Connection Refused

检查：

```bash
docker compose ps
docker compose logs --tail=100 redis
docker compose exec redis redis-cli ping
```

确认 NestJS 连接的是 WSL 主机映射地址 `127.0.0.1:6379`，不是 Redis 容器内部地址或错误端口。

## 10.4 修改 PostgreSQL 密码后仍无法登录

PostgreSQL 官方镜像的初始化环境变量只在空数据目录首次初始化时应用。已有 `postgres_data` volume 后，修改 `.env` 中密码不会自动修改数据库内部用户密码。

开发环境若确定数据可删除，可以销毁 Volume 后重新初始化：

```bash
docker compose down -v

docker compose up -d
```

**警告：** `docker compose down -v` 会删除 Compose 管理的持久化卷，PostgreSQL 数据和 Redis 数据都会丢失。不要在有需要保留的数据时执行。真实环境应通过 SQL 修改密码并做好备份。

## 10.5 WSL 文件权限问题

- 项目放在 `~/workspace/...` 等 Linux 文件系统路径。
- 不从 Windows 目录复制 `node_modules` 到 WSL。
- 不要用 `sudo pnpm install` 安装项目依赖，以免产生 root 所有权文件。
- 遇到权限异常先检查 `ls -la` 和文件所有者，再修复具体目录权限。

## 10.6 pgvector 扩展不存在

确认镜像确实使用：

```text
pgvector/pgvector:0.8.7-pg18-bookworm
```

然后查看：

```bash
docker compose exec postgres psql \
  -U deskpilot -d deskpilot \
  -c "SELECT name, default_version FROM pg_available_extensions WHERE name = 'vector';"
```

如果查询不到 `vector`，说明容器镜像或数据库实例不是预期配置。

---

# 11. 下一课：ConfigModule

完成 E1.1 和 E1.2 后，下一课先实现 ConfigModule，再实现 DatabaseModule。

需要理解的问题：

1. 为什么不应该在每个 Service 里直接读取 `process.env`？
2. `ConfigModule.forRoot()` 如何把配置注册进 Nest DI 容器？
3. 为什么需要 Zod 验证环境变量？
4. `PORT` 为什么要从字符串转换成数字？
5. `get()` 与 `getOrThrow()` 有什么区别？
6. 缺少 `DATABASE_URL` 时，为什么应该在启动时失败？
7. development、test、production 的配置如何区分？

下一步的实现顺序：

```text
.env.example
    ↓
Zod Environment Schema
    ↓
ConfigModule.forRoot()
    ↓
ConfigService
    ↓
DatabaseModule / QueueModule
```

建议先不要自行跳过 ConfigModule 直接写数据库 Provider。配置边界是后续数据库、Redis、OpenAI 和对象存储等基础设施的共同入口。

---

# 12. 官方资料

## Node.js

- Releases / LTS 状态：<https://nodejs.org/en/about/previous-releases>
- Node.js 26 LTS 发布信息：<https://nodejs.org/en/blog/release/v26.13.0>

## NestJS

- First Steps：<https://docs.nestjs.com/first-steps>
- Nest CLI Usage：<https://docs.nestjs.com/cli/usages>
- Configuration：<https://docs.nestjs.com/techniques/configuration>
- Validation：<https://docs.nestjs.com/techniques/validation>
- OpenAPI / Swagger：<https://docs.nestjs.com/openapi/introduction>
- Testing：<https://docs.nestjs.com/fundamentals/testing>

## PostgreSQL / pgvector

- pgvector GitHub：<https://github.com/pgvector/pgvector>
- pgvector Docker Tags：<https://hub.docker.com/r/pgvector/pgvector/tags>
- PostgreSQL Docker Official Image：<https://hub.docker.com/_/postgres>

## Drizzle ORM

- PostgreSQL Getting Started：<https://orm.drizzle.team/docs/get-started/postgresql>
- Schema Declaration：<https://orm.drizzle.team/docs/sql-schema-declaration>
- Migrations：<https://orm.drizzle.team/docs/migrations>
- Vector Similarity Search：<https://orm.drizzle.team/docs/guides/vector-similarity-search>

## BullMQ

- BullMQ with NestJS：<https://docs.bullmq.io/guide/nestjs>
- Retry：<https://docs.bullmq.io/guide/retrying-failing-jobs>

---

# 本阶段完成定义

E1 不是“创建了一个 NestJS 文件夹”就算完成。只有满足以下条件，才算具备进入 E2（Auth + Workspace）的基础：

- NestJS 应用能够稳定启动和构建；
- PostgreSQL + pgvector、Redis 能通过 Docker Compose 启动；
- 配置缺失会在启动阶段给出明确错误；
- Drizzle 通过 Nest DI 连接 PostgreSQL；
- BullMQ 通过 Nest DI 连接 Redis 并能够处理测试 Job；
- HTTP 全局配置、日志、Request ID 和 Swagger 可用；
- Liveness / Readiness 能正确反映运行状态；
- 单元、集成或 E2E 的基础测试通过；
- `.env` 和 Secret 没有进入 Git。

完成后进入 **E2：Auth + Workspace + Membership**，开始实现 DeskPilot 的第一个真实业务闭环。
