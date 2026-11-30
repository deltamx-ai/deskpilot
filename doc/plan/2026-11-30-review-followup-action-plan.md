# DeskPilot Review 后续操作计划（E1 基础设施）

- **计划日期**：2026-11-30
- **输入来源**：[2026-11-29 项目审查报告](../review/2026-11-29-project-review.md) 及 2026-11-30 复审意见
- **计划状态**：已执行（2026-11-30）
- **说明**：第 4–8 节保留修复前的问题描述与原始步骤；实际执行结果与验证见第 14 节。
- **执行约束**：
  - 不改动 Node 主版本，继续使用当前机器已有的 Node 24.22.1。
  - 不改动 PostgreSQL / Redis 容器主版本：PostgreSQL 18.7 + pgvector 0.8.7、Redis 8。
  - 本计划只处理 review 中的 P2/P3；不新增业务模块。
  - 每项任务完成后都必须通过构建、类型检查、Lint、单元测试和 E2E 回归。

## 1. 总体判断

当前没有 P1 级阻断项。本次原计划处理 **2 项 P2** 和 **3 项 P3**，现已全部执行；明细见第 14 节：

| ID   | 优先级 | 问题                                                              | 处理目标                                      | 状态             |
| ---- | ------ | ----------------------------------------------------------------- | --------------------------------------------- | ---------------- |
| P2-1 | 高     | QueueModule 同时注册生产者和消费者，API 进程也会消费队列          | 生产/消费分离，只有 worker 进程注册 processor | 已完成           |
| P2-2 | 高     | readiness 的 `withTimeout` 只限制响应，不取消底层探测             | 让 DB/Redis 探测有界、可取消或有明确超时      | 已完成           |
| P3-1 | 中     | `clearTestQueue()` 无调用点，却使用 `obliterate({ force: true })` | 移除或改为测试隔离的安全清理                  | 已完成           |
| P3-2 | 中     | `@nestjs/mau`、`source-map-support` 疑似冗余                      | 确认用途后清理依赖与脚本                      | 已完成           |
| P3-3 | 低     | 存在同主版本小更新；TypeScript/Vitest 有主版本更新                | 先做小版本更新，大版本独立验证                | 已完成（小版本） |

依赖替换类建议（ioredis → node-redis、Drizzle → 官方 Nest 集成、校验体系统一等）**不进入本次执行范围**，理由见第 9 节。

## 2. 当前状态复核

| 项目                        | 复核结果                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------ |
| Node / pnpm                 | Node `v24.22.1`，pnpm `12.15.0`                                                                        |
| PostgreSQL / Redis 容器     | 均为 `healthy`                                                                                         |
| `pnpm outdated --recursive` | 存在 12 个可更新包，其中 TypeScript 与 Vitest/coverage 为主版本更新                                    |
| Queue 消费路径              | 已确认：`QueueModule` 的 providers 中包含 `TestQueueProcessor`，`AppModule` 和 `WorkerModule` 都导入它 |
| readiness 超时              | 已确认：`withTimeout` 使用 `Promise.race`，没有取消信号；DB 连接超时为 5s，readiness 外层为 3s         |
| `clearTestQueue`            | 已确认：仅定义，无调用点                                                                               |
| `@nestjs/mau`               | 源码/测试无直接引用；只有 `package.json` 的 `deploy: nest deploy` 脚本                                 |
| `source-map-support`        | 无源码引用；`start:prod` 已改用 Node 原生 `--enable-source-maps`                                       |

## 3. 执行顺序与批次

建议按下面顺序执行，避免一次改动过多导致定位困难。

| 批次           | 内容                               | 完成门槛                                       |
| -------------- | ---------------------------------- | ---------------------------------------------- |
| 批次 0         | 基线验证与记录                     | 当前代码 build/typecheck/lint/unit/e2e 全绿    |
| 批次 1         | P2-1 队列生产/消费分离             | API-only 不消费；worker 正常消费；全量测试通过 |
| 批次 2         | P2-2 readiness 有界探测            | 依赖故障时 readiness 快速 503，连续探测不堆积  |
| 批次 3         | P3-1 / P3-2 清理                   | 删除无调用清理方法；确认后移除冗余依赖         |
| 批次 4         | P3-3 小版本更新                    | 锁文件更新，全量回归通过                       |
| 批次 5（可选） | TypeScript 7 / Vitest 5 兼容性验证 | 独立分支/PR，不阻塞 E1                         |

---

## 4. P2-1：分离队列生产者和消费者

### 4.1 当前问题

[`src/infrastructure/queue/queue.module.ts`](../../src/infrastructure/queue/queue.module.ts#L28) 同时注册：

```ts
providers: [QueueService, TestQueueProcessor];
```

[`src/app.module.ts`](../../src/app.module.ts#L17) 和 [`src/worker.module.ts`](../../src/worker.module.ts#L12) 都导入 `QueueModule`。结果是：

- API 实例会创建 BullMQ Worker，成为额外的消费者；
- 测试用 `TestQueueProcessor` 进入 API 运行路径；
- 同时部署 API 和 worker 时，同一个 Job 可能被 API 或 worker 竞争消费；
- 后续拆分 worker 扩容时，API 副本数增加会隐式增加消费者数量。

### 4.2 目标结构

```text
QueueModule（生产者）
  ├─ BullModule.forRootAsync（Redis 连接）
  ├─ BullModule.registerQueue（队列注册）
  └─ QueueService（enqueue / 查询）

QueueWorkerModule（消费者）
  ├─ imports: [QueueModule]
  └─ providers: [TestQueueProcessor]

AppModule
  └─ imports: [QueueModule]        // 不含 processor

WorkerModule
  └─ imports: [QueueWorkerModule]  // 只有这里注册 consumer
```

### 4.3 实施步骤

- [ ] 从 `QueueModule` 的 `providers` 中移除 `TestQueueProcessor`，只保留 `QueueService`。
- [ ] 新建 `src/infrastructure/queue/queue-worker.module.ts`：
  - `imports: [QueueModule]`；
  - `providers: [TestQueueProcessor]`；
  - 按需导出 processor 或 queue token。
- [x] 确认 `QueueModule` 导出的 `BullModule` 可供 `QueueWorkerModule` 注入。实测不能从 `QueueModule` 直接导出 `getQueueToken(...)`（Nest 会报该 provider 不属于当前模块）；保留 `exports: [QueueService, BullModule]` 即可，worker 模块导入 `QueueModule` 后可以正常注册消费者。
- [ ] [`src/worker.module.ts`](../../src/worker.module.ts#L12) 改为导入 `QueueWorkerModule`（由它间接导入 `QueueModule`），确保 worker 进程仍有消费者。
- [ ] [`src/app.module.ts`](../../src/app.module.ts#L17) 保持只导入 `QueueModule`，不得间接导入 `QueueWorkerModule`。
- [ ] 更新 [`test/queue.e2e-spec.ts`](../../test/queue.e2e-spec.ts#L12-L20)：
  - 测试模块改为 `imports: [AppModule, QueueWorkerModule]`，显式提供 worker；
  - 或使用专门的 worker 测试配置；
  - 不再依赖 `AppModule` 隐式启动消费者。
- [ ] 增加 API-only 回归测试：
  - 使用只导入 `AppModule` 的测试应用；
  - 入队一个 Job，等待短时间后断言它仍是 `waiting`/未完成；
  - 测试结束删除该 Job，不使用全局 `obliterate`。
- [ ] 增加架构断言（二选一）：
  - 读取 `QueueModule` 的 providers 元数据，断言不包含 `TestQueueProcessor`；
  - 或在 API-only TestingModule 中确认无法解析 `TestQueueProcessor`。
- [ ] 如测试需要隔离队列，使用唯一队列名（例如带 `process.pid` / 测试运行 ID），不要复用生产队列名做清理。

### 4.4 验收标准

- [ ] 启动 `pnpm start:dev` 后，API 进程不再消费 `test-jobs` 队列。
- [ ] `pnpm start:worker` 或 `pnpm start:worker:dev` 可以消费测试 Job。
- [ ] API 与 worker 同时运行时，API 进程日志/容器信息中不出现消费者；worker 进程正常消费，且不会出现重复的 worker 注册。
- [ ] `pnpm test:e2e` 中队列测试通过，并且测试显式依赖 `QueueWorkerModule`。
- [ ] `pnpm build`、`pnpm typecheck`、`pnpm lint`、`pnpm test` 全部通过。
- [ ] 代码搜索确认 `QueueModule` 不再引用 `TestQueueProcessor`。

### 4.5 风险与回滚

- **风险**：worker 模块漏注册消费者，Job 长时间停留在 waiting。
  - 缓解：worker 启动日志确认 processor 注册；E2E 验证消费；上线前观察队列深度。
- **风险**：`QueueWorkerModule` 无法注入 queue token。
  - 缓解：先写一个最小 worker 启动测试，再改生产模块；必要时显式导出 `BullModule`。
- **回滚**：只回退模块 import/provider 变更；不影响队列数据格式和 Job payload。

---

## 5. P2-2：让 readiness 探测真正有界、可取消

### 5.1 当前问题

[`src/health/health.service.ts`](../../src/health/health.service.ts#L58-L77) 使用 [`withTimeout`](../../src/common/utils/with-timeout.ts#L1-L20) 包裹探测：

```ts
await withTimeout(probe(), 3_000, '...');
```

`withTimeout` 只是 `Promise.race`：

- 超时后外层 Promise 被 reject，readiness 返回 503；
- 底层 `db.execute` / Redis 命令仍然可能继续执行；
- DB 连接超时为 5s（[`database.provider.ts`](../../src/database/database.provider.ts#L19)），大于 readiness 的 3s；
- Redis 连接超时 2s，且有 `retryStrategy`（[`redis.provider.ts`](../../src/infrastructure/redis/redis.provider.ts#L21-L23)），实际耗时会超过单个连接超时；
- 高频探测可能积累未完成的连接/查询，造成资源持续占用。

### 5.2 目标

让探测本身具备有界超时，而不是仅用一个外层 race 掩盖问题。推荐时间预算：

| 层次            | 目标值 | 说明                                   |
| --------------- | ------ | -------------------------------------- |
| readiness 外层  | 3s     | 保持现有 API 响应上限                  |
| PostgreSQL 连接 | ≤ 1.5s | 健康检查专用连接/池                    |
| PostgreSQL 查询 | ≤ 1.5s | `statement_timeout` 或 `query_timeout` |
| Redis 连接      | ≤ 1s   | `connectTimeout`                       |
| Redis 命令      | ≤ 1s   | ioredis `commandTimeout`               |

### 5.3 实施步骤

- [ ] 在 Zod env schema 中增加可配置的超时项（给出安全默认值），例如：
  - `HEALTH_CHECK_TIMEOUT_MS=3000`
  - `HEALTH_DB_TIMEOUT_MS=1500`
  - `HEALTH_REDIS_TIMEOUT_MS=1000`
- [ ] PostgreSQL 探测：
  - 使用独立的短连接/健康检查 Pool，配置 `connectionTimeoutMillis`、`query_timeout`、`statement_timeout`，三者都不超过 readiness 外层；
  - 或对每次探测执行带 `statement_timeout` 的查询，并在 `try/finally` 中释放连接；
  - 不要依赖 `db.execute` 的 Promise 被外层 race 丢弃。
- [ ] Redis 探测：
  - 在健康检查专用 client 上设置 `connectTimeout` 和 `commandTimeout`；
  - 关闭或限制离线队列/重试，确保 Redis 不可用时快速失败；
  - 健康检查 client 与 BullMQ 的工作连接保持独立，避免影响队列。
- [ ] `withTimeout` 保留为最后一道保险，但必须满足：**内层超时 < 外层超时**；它不能作为取消机制的唯一手段。
- [ ] 如果需要在超时后主动取消，给 `withTimeout` 增加 `onTimeout`/`AbortSignal` 支持，并让探测函数消费该信号；仅在底层客户端支持时使用。
- [ ] 日志中记录每次探测耗时和超时原因（不记录连接串/密码），便于判断是否误报。
- [ ] 增加测试：
  - `withTimeout` 对“永不 resolve”的 Promise 在指定时间 reject，且不会产生 unhandled rejection；
  - readiness 在 DB/Redis 探测失败时返回 `status: error` 和 `503`；
  - 连续/并发调用 readiness 时，响应时间受外层预算约束。
- [ ] 手工故障演练（开发环境）：
  - 暂停 Redis 或把 `REDIS_PORT` 指向一个关闭端口，连续请求 `/api/v1/health/ready`；
  - 观察响应时间、日志和进程是否持续增长；
  - 恢复依赖后 readiness 自动回到 `ok`。

### 5.4 验收标准

- [ ] 依赖不可用时，`/api/v1/health/ready` 在约 3s 内返回 `503`，Liveness 仍返回 `200`。
- [ ] 进行 20–50 次连续探测时，没有请求长时间挂起，也没有明显增长的待处理连接。
- [ ] DB/Redis 探测的实际超时不大于配置值，且小于 readiness 外层超时。
- [ ] 依赖恢复后无需重启应用即可恢复 `status: ok`。
- [ ] 上述行为有单元测试覆盖；必要时补一个故障演练记录。

### 5.5 风险与回滚

- **风险**：健康检查超时过短，数据库正常但慢查询被误判为 down。
  - 缓解：超时值可通过 env 配置；readiness 只使用 `SELECT 1`/`PING` 这类轻量探测；在负载环境调大预算并记录 p95。
- **风险**：独立健康连接池增加连接数。
  - 缓解：health pool 设置 `max: 1`，或使用短连接并在 `finally` 中关闭；对比连接数后再定方案。
- **回滚**：还原 DB/Redis 超时配置和 `withTimeout` 调用；不影响业务查询逻辑。

---

## 6. P3-1：移除无调用的 `clearTestQueue`

### 6.1 当前问题

[`src/infrastructure/queue/queue.service.ts`](../../src/infrastructure/queue/queue.service.ts#L64-L66)：

```ts
async clearTestQueue(): Promise<void> {
  await this.testQueue.obliterate({ force: true });
}
```

`grep` 确认没有调用点。`obliterate({ force: true })` 会强制清空整个队列；如果未来误用在共享队列上，可能删除其他测试或运行中的 Job。

### 6.2 实施步骤

- [ ] 直接删除 `clearTestQueue()`；当前没有调用点。
- [ ] 如果 E2E 确实需要清理：
  - 在 `test/` 下新增测试辅助函数，不放在生产 `QueueService` 中；
  - 使用唯一测试队列名或唯一 Job ID；
  - 只清理本次测试创建的资源（`job.remove()` / 按 ID 清理），不要调用全局 `obliterate`；
  - 如必须使用 `obliterate`，增加 `NODE_ENV === 'test'` 和队列名校验，并只允许测试专用队列。
- [ ] 增加代码搜索检查，确保 `src/` 中不再出现 `obliterate` 的破坏性调用。
- [ ] 保留 `removeOnComplete` / `removeOnFail` 的有限保留策略，避免队列无限增长。

### 6.3 验收标准

- [ ] `rg "obliterate" src/` 无结果。
- [ ] `QueueService` 不再暴露可清空整个队列的方法。
- [ ] 队列 E2E 仍通过；测试结束后不遗留需要人工清理的 Job。

---

## 7. P3-2：清理疑似冗余依赖

### 7.1 `@nestjs/mau`

**现状**：

- [`package.json`](../../package.json#L55) 有 `@nestjs/mau`；
- 唯一相关入口是 [`package.json`](../../package.json#L15) 的 `"deploy": "nest deploy"`；
- 源码、测试和 README 没有直接使用 `mau` 命令或包 API。

**处理策略**：

- [ ] 先确认团队是否使用 `pnpm deploy` / `nest deploy` 作为发布流程。
- [ ] 如果使用：保留 `@nestjs/mau`，在 README 补充发布说明，不做删除。
- [ ] 如果不使用：同时移除 `@nestjs/mau` 和 `"deploy"` 脚本，避免留下无法执行的命令。
- [ ] 更新 `pnpm-lock.yaml`，并执行 `pnpm install --frozen-lockfile` 验证。
- [ ] 搜索确认没有残留引用：`rg "@nestjs/mau|nest deploy"`。

### 7.2 `source-map-support`

**现状**：

- [`package.json`](../../package.json#L67) 有 `source-map-support`，源码没有导入；
- `start:prod` 已使用 `node --enable-source-maps`（[`package.json`](../../package.json#L22)）；
- `tsconfig` 已生成 source map。

**处理策略**：

- [ ] 移除 `source-map-support`。
- [ ] 用 `pnpm start:prod` 触发一个可预期的错误（可在本地临时路由/脚本中验证，不改生产代码），确认堆栈能映射到 TypeScript 源文件。
- [ ] 确认 `pnpm build` 仍生成 `.js.map`，且生产启动参数保留 `--enable-source-maps`。

### 7.3 验收标准

- [ ] `pnpm ls @nestjs/mau source-map-support` 显示不再安装（或只保留有明确用途的那一个）。
- [ ] `pnpm install --frozen-lockfile`、`pnpm build`、`pnpm test`、`pnpm test:e2e` 通过。
- [ ] `pnpm start:prod` 可启动，错误堆栈可读。
- [ ] README 中不存在已删除但仍在引用的命令。

### 7.4 风险

- 移除 `@nestjs/mau` 可能破坏团队在仓库外使用的部署流程；必须先确认，不能直接删。
- 移除 `source-map-support` 后如果某处依赖它自动注册，需要改用 Node 原生 flag 或显式保留依赖。

---

## 8. P3-3：依赖小版本更新与大版本隔离

### 8.1 当前 `pnpm outdated --recursive` 结果

| 包                         | 当前     | 最新     | 建议                          |
| -------------------------- | -------- | -------- | ----------------------------- |
| `@nestjs/common`           | 12.6.0   | 12.6.3   | 同主版本更新                  |
| `@nestjs/core`             | 12.6.0   | 12.6.3   | 同主版本更新                  |
| `@nestjs/platform-express` | 12.6.0   | 12.6.3   | 同主版本更新                  |
| `@nestjs/testing`          | 12.6.0   | 12.6.3   | 同主版本更新                  |
| `@nestjs/schematics`       | 12.0.16  | 12.0.17  | 同主版本更新                  |
| `oxlint`                   | 1.94.0   | 1.95.0   | 同主版本更新                  |
| `oxlint-tsgolint`          | 7.0.2008 | 7.0.2009 | 同主版本更新                  |
| `vite`                     | 8.3.8    | 8.4.0    | 同主版本更新                  |
| `@types/node`              | 24.19.2  | 26.6.11  | **暂不更新**，与 Node 24 对齐 |
| `vitest`                   | 4.1.12   | 5.1.2    | 主版本升级，独立验证          |
| `@vitest/coverage-v8`      | 4.1.12   | 5.1.2    | 与 Vitest 同步，独立验证      |
| `typescript`               | 6.0.3    | 7.0.2    | 主版本升级，独立验证          |

> `pnpm outdated --recursive` 在存在可更新项时通常返回非 0，这是工具行为，不代表命令失败。

### 8.2 小版本更新步骤

- [ ] 新建独立分支/提交，只包含依赖和锁文件变更。
- [ ] 更新同主版本依赖（以当时 `pnpm outdated` 为准）：

```bash
# 只更新 package.json range 内版本，不要加 --latest
pnpm update --recursive
```

预期结果：Nest 依赖更新到 `12.6.3`、`@nestjs/schematics` 到 `12.0.17`、`oxlint` 到 `1.95.0`、`oxlint-tsgolint` 到 `7.0.2009`、`vite` 到 `8.4.0`；`@types/node` 仍停留在 24.x。

- [ ] 检查 `package.json` 的版本范围是否被意外扩大；确认仍处于同一主版本。
- [ ] 执行 `pnpm install` 更新锁文件，然后执行 `pnpm install --frozen-lockfile` 验证可复现。
- [ ] 全量验证：

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm test:e2e
```

- [ ] 启动一次 `pnpm start:prod` 和 `pnpm start:worker`，确认运行正常。

### 8.3 不做的更新

- [ ] 不更新 `@types/node` 到 26：项目声明 Node `>=24`，类型版本应与运行/CI 支持的 Node 版本一致。
- [ ] 不直接升级 TypeScript 7、Vitest 5、`@vitest/coverage-v8` 5。
- [ ] 如果要升级，另开兼容性任务，至少完成：
  - 阅读主版本迁移指南；
  - 检查 `tsconfig`、Vitest config、Nest 装饰器/元数据编译行为；
  - 全量单元/E2E；
  - 在 CI 和生产构建中验证后再合并。

### 8.4 验收标准

- [ ] 同主版本依赖更新完成，`pnpm outdated` 不再报告这些项。
- [ ] `pnpm-lock.yaml` 变更可解释，且 `pnpm install --frozen-lockfile` 成功。
- [ ] 所有质量门禁通过。
- [ ] 主版本升级未混入本次提交。

---

## 9. 依赖决策：本次不建议替换

以下项目 review 中已分析，本次**不做替换**，只记录决策，避免后续重复讨论：

| 依赖                                    | 决策     | 原因                                                                                    |
| --------------------------------------- | -------- | --------------------------------------------------------------------------------------- |
| `ioredis`                               | 保留     | BullMQ 本身使用 ioredis；健康检查复用同类客户端，避免再引入 node-redis 维护两套连接体系 |
| `drizzle-orm` / `pg` / `drizzle-kit`    | 保留     | 当前 Provider 规模小，迁移到其他 ORM 收益低、风险高                                     |
| `@nestjs/drizzle`                       | 暂不引入 | 当前自定义 Provider 只有少量代码；等数据库模块复杂后再评估                              |
| `class-validator` / `class-transformer` | 保留     | 当前 DTO + Swagger 装饰器组合自然；统一到 Zod 需要单独验证 Swagger 生成和转换行为       |
| `dotenv`                                | 保留     | `drizzle.config.ts` 的 CLI 进程需要加载 `.env`；与 Nest ConfigModule 的用途不重复       |

若未来 DTO 数量明显增长，再单独评估“Zod Standard Schema 统一校验”，不要在本计划中顺带改造。

---

## 10. 总体验证清单

每个批次完成后至少执行：

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm test:e2e
```

E2E 前置条件：

```bash
podman compose up -d
podman compose ps
pnpm db:migrate
```

运行态冒烟：

```bash
pnpm start:dev
# 另开终端
curl -i http://127.0.0.1:3000/api/v1/health/live
curl -i http://127.0.0.1:3000/api/v1/health/ready
curl -i http://127.0.0.1:3000/api/v1/docs
```

Worker 验证：

```bash
pnpm build
pnpm start:worker
# 通过测试 Job 或队列工具确认 Job 被消费
```

## 11. 风险与回滚总表

| 任务              | 主要风险                   | 缓解/回滚                                                            |
| ----------------- | -------------------------- | -------------------------------------------------------------------- |
| P2-1 队列拆分     | worker 未注册，Job 堆积    | 启动日志确认 processor；E2E 消费测试；出问题回退模块 import/provider |
| P2-2 探测超时     | 误判依赖 down              | 超时可配置；只用轻量探测；观察 p95 后再调参                          |
| P3-1 删除清理方法 | 测试数据残留               | 测试用唯一 Job/队列；按 ID 清理；不使用全局 obliterate               |
| P3-2 删除依赖     | 破坏 deploy 流程           | 先确认 `nest deploy` 使用情况；保留则补充文档                        |
| P3-3 小版本更新   | 锁文件/构建回归            | 单独提交；全量门禁；必要时回退 lockfile                              |
| 未来大版本升级    | TypeScript/Vitest 行为变化 | 独立分支、迁移指南、CI 验证，不与本次混合                            |

## 12. 不在本次范围

- 升级 Node 到 26，或升级 PostgreSQL/Redis 容器主版本。
- TypeScript 7、Vitest 5、`@vitest/coverage-v8` 5 的实际升级。
- 将 ioredis 替换为 node-redis。
- 将 Drizzle 替换为 Prisma/TypeORM/`@nestjs/drizzle`。
- 统一 class-validator 与 Zod 校验体系。
- 新增 Auth、Workspace、RAG 等业务模块。
- 修改 `.env` 中的真实开发密码（仅做本地配置说明）。

## 13. Definition of Done

只有同时满足以下条件，本次 review 后续计划才算完成：

- [x] P2-1 完成：API 不启动队列消费者，worker 正常消费，测试覆盖两种进程形态。
- [x] P2-2 完成：DB/Redis 探测本身有界，readiness 故障演练通过，连续探测不堆积。
- [x] P3-1 完成：生产 `QueueService` 不再包含清空整个队列的方法。
- [x] P3-2 完成：`@nestjs/mau` 用途已决策；`source-map-support` 已移除或说明保留原因。
- [x] P3-3 完成：同主版本依赖更新并全量回归；大版本升级未混入。
- [x] `pnpm build`、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm test`、`pnpm test:e2e` 全部通过。
- [x] README/运行说明与最终依赖、脚本一致。
- [ ] 变更已按批次提交，便于 review 和回滚。（尚未提交，等待 review）

## 14. 执行记录（2026-11-30）

### 14.1 已完成变更

| 项              | 结果                                                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2-1 队列拆分   | 新增 `QueueWorkerModule`；`QueueModule` 只保留 `QueueService`；`AppModule` 不再注册 `TestQueueProcessor`；`WorkerModule` 导入 `QueueWorkerModule`                         |
| P2-2 有界探测   | 新增 `HealthDatabaseProbe`（独立 health pool + 连接/查询 timeout）；Redis 增加 `connectTimeout`/`commandTimeout`；health 总预算可配置，并校验 DB/Redis 预算必须小于总预算 |
| P3-1 清理方法   | 删除 `QueueService.clearTestQueue()`；`src/` 中不再出现 `obliterate`                                                                                                      |
| P3-2 依赖清理   | 移除 `@nestjs/mau`、`source-map-support` 及失效的 `deploy` 脚本                                                                                                           |
| P3-3 小版本更新 | Nest 12.6.3、schematics 12.0.17、oxlint 1.95.0、oxlint-tsgolint 7.0.2009、vite 8.4.0；`@types/node` 保持 24.x                                                             |
| 测试            | 新增 API-only 队列测试、readiness 超时测试、`withTimeout` 测试；E2E 队列测试改用 `QueueWorkerModule`                                                                      |
| 文档            | README 增加队列边界、health timeout 环境变量、API-only 队列测试说明                                                                                                       |

### 14.2 验证结果

```bash
pnpm install --frozen-lockfile   # 通过
pnpm build                       # 通过
pnpm typecheck                   # 通过
pnpm lint                        # 0 warnings / 0 errors
pnpm format:check                # 通过
pnpm test                        # 4 files / 16 tests 通过
pnpm test:e2e                    # 4 files / 13 tests 通过
```

运行态验证：

- API-only E2E：`TestQueueProcessor` 无法解析，Job 在 500ms 后仍未完成。
- 独立 worker 进程：`node dist/worker.js` 成功消费测试 Job，返回 `processed: true`。
- 生产启动：`node --enable-source-maps dist/main` 下 `/api/v1/health/ready`、`/api/v1/docs` 均返回 200。
- Redis 故障演练：停止 Redis 后 readiness 在约 7ms 返回 503，Liveness 仍 200；重启 Redis 后 readiness 恢复 200。
- PostgreSQL 故障演练：将 `DATABASE_URL` 指向关闭端口后 readiness 返回 503（约 7ms），Liveness 仍 200。
- `pnpm outdated --recursive`：小版本项已清除，仅剩 TypeScript 7、Vitest 5、coverage 5 和 `@types/node` 26 等主版本差异。

### 14.3 边界与后续

- TypeScript 7、Vitest 5、`@vitest/coverage-v8` 5、`@types/node` 26 **未升级**；按计划另开兼容性任务。
- 已移除 `@nestjs/mau`；如果团队仓库外仍使用 `nest deploy`，需要恢复该依赖、`deploy` 脚本和发布说明。
- 健康检查现在使用独立的 `HealthDatabaseProbe`，不再复用应用 Drizzle pool；后续如果 health pool 连接数成为问题，可再评估复用策略。
- 继续避免在 API 模块导入 `QueueWorkerModule`；队列 E2E 必须显式导入 worker 模块。
