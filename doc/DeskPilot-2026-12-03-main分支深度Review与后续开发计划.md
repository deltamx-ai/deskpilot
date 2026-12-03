# DeskPilot — 2026-12-03 最新 main 分支深度 Review 与后续开发计划

> Review 日期：2026-12-03  
> 仓库：<https://github.com/deltamx-ai/deskpilot>  
> 审查对象：当前公开 `main` 分支可见源码、迁移、测试及项目文档  
> 目标：评估 E2.3 Workspace、Membership、Invitation 的落地情况，识别从 Organization 向 Workspace 租户模型迁移时的集成风险，并规划下一阶段 E3 Knowledge Base / Document Ingestion。

---

## 0. Review 范围与结论边界

本次 Review 通过 GitHub 当前公开页面检查代码和文件内容，重点覆盖：

- NestJS 模块注册与路由入口；
- Workspace / Membership / Invitation / Refresh Session 的领域模型和服务；
- Drizzle schema 汇总、迁移历史；
- Knowledge Base / Document / Chunk / Conversation / Feedback / Usage / Audit 的数据库基础；
- E2E 测试设计和 README / 领域文档的一致性。

**限制说明：**本次没有在你的 WSL 环境运行 `pnpm build`、`pnpm test` 或 `pnpm test:e2e`。因此，下文对测试的评价是“仓库中存在相应测试及其覆盖意图”，不是声称我在当前环境重新执行并通过了测试。合并前仍需要你本机运行全量验收命令。

## 1. 总体结论

### 1.1 一句话结论

DeskPilot 已经从单纯的 NestJS 基础设施项目，推进到具备 SaaS 用户、Workspace 成员关系、邀请流程，以及 RAG 所需数据库结构的阶段。**当前最重要的工作不是继续增加新模块，而是完成一次架构迁移后的集成收尾：明确租户模型、清理旧 Organization 代码入口、补齐 Refresh Session 的实际认证流程，并加固邀请与成员权限的并发边界。**

### 1.2 当前阶段判断

| 领域 | 当前观察 | Review 判断 |
|---|---|---|
| NestJS / 基础设施 | Config、Database、Redis、Queue、Health 等基础设施已存在 | 基础底座已建立 |
| User / Auth | 注册、登录、当前用户和 Access Token Guard 已有实现 | 主流程已有，Refresh Session 尚未形成完整 HTTP 闭环 |
| Workspace | CRUD、Owner 创建、用户范围查询 | 核心功能已实现 |
| Membership | 成员列表、角色/状态管理、移除、主动退出 | 核心流程已实现，授权检查有并发加固空间 |
| Invitation | 创建、列表、撤销、接受、过期与邮箱校验 | 生命周期主体已实现，重复邀请存在并发/过期状态边界 |
| Knowledge Base / Document | 已存在数据库 schema 和 migrations | 数据库准备先于应用服务，不能因此视为文档入库功能完成 |
| Chunk / Embedding | `vector(1536)` 数据列已存在 | 还需确认 embedding provider、索引和实际检索实现 |
| Conversation / Feedback / Usage / Audit | 数据库结构已出现 | 需要后续逐一完成服务、API 和端到端业务闭环 |
| README | 对当前实际进度描述落后 | 必须同步，避免项目状态失真 |

### 1.3 本次最重要的判断

本次代码显示，项目的租户模型正在发生一个重要变化：

- 早期设计是 `Organization -> Workspace`，即一个企业可以包含多个 Workspace；
- 当前 `workspace.md` 和 `0003_create_workspaces` 迁移，采用的是 **Workspace 直接作为 V1 租户隔离边界**，并把旧的 `organizations` / `organization_members` 表重命名为 `workspaces` / `workspace_members`。

这可以是合理的 MVP 简化，但它不是单纯的命名调整，而是产品领域模型的变化。必须在继续开发 E3 前明确：DeskPilot 的产品是否需要“一个企业下面有多个 Workspace”。如果答案是需要，当前迁移会让后续 Knowledge Base、Document 等数据都直接绑定 Workspace，之后再恢复 Organization 层会带来更大的迁移成本。

---

## 2. 做得好的地方

### 2.1 Workspace 创建时原子创建 Owner

Workspace 创建流程通过数据库事务完成：

1. 创建 Workspace；
2. 在同一个事务中创建 Owner Membership；
3. 任何一步失败，整个事务回滚。

这是正确的聚合创建方式。避免出现“Workspace 已经创建，但没有任何 Owner 成员”的半完成状态。

### 2.2 查询范围基于当前用户的 Membership

Workspace Repository 的查询不只是按 `workspaceId` 取数据，而是将当前用户的 Membership 关系纳入查询，并要求成员状态有效。这是多租户系统的关键基础：**资源 ID 不能替代授权条件**。

### 2.3 Membership 有 Owner 不变量保护

成员角色或状态变更、成员移除时，Repository 对目标成员加锁，并检查是否会移除/降级最后一个 active Owner。相关测试也覆盖了最后一个 Owner 不能被降级、暂停或移除的场景。

这比单纯在 Service 里 `count(owner)` 后再执行更新更可靠，因为数据库事务和行锁可以降低并发情况下同时移除多个 Owner 的风险。

### 2.4 Invitation 接受流程有并发保护

接受邀请时，Repository 在事务内锁定邀请记录，再检查状态、有效期、邮箱匹配和 Workspace 状态，之后创建 Membership 并标记邀请已接受。邀请原始 token 不以明文存储，列表接口也不返回原始 token。

这是比较好的安全设计方向。

### 2.5 测试不是只测 Happy Path

仓库中已有 Workspace、Membership、Invitation 的 E2E / Repository 测试。覆盖意图包括：

- 未认证访问；
- 非成员访问；
- 普通成员不能执行管理员操作；
- 只有 Owner 可以授予 Owner 角色；
- 最后一个 Owner 不能被移除；
- suspended 成员失去访问能力；
- 邀请邮箱不匹配、撤销、过期和重复接受；
- Workspace 创建事务回滚。

这些是 SaaS 后端真正需要的测试方向，而不只是检查接口返回 200。

---

## 3. 问题清单（按优先级）

> P0：阻断发布/安全风险；P1：进入下一业务阶段前建议处理；P2：当前可继续，但应进入近期技术债；P3：文档或工程体验问题。

### P1-01：Organization → Workspace 迁移后，旧 Organization 模块仍然留在应用入口

**观察到的情况**

- 迁移 `0003_create_workspaces` 将 `organizations` 改名为 `workspaces`，将 `organization_members` 改名为 `workspace_members`。
- 旧的 `organizations.schema.ts`、Organization Repository / Service / Controller 代码仍然存在。
- `AppModule` 当前仍然导入 `OrganizationsModule`。
- 旧 Organization Repository 仍然引用旧表定义。

**风险**

如果当前 `OrganizationsModule` 仍注册旧的 Organization Controller / Service，那么旧 `/organizations` 路由可能会查询已经重命名的数据库表，运行时出现 relation does not exist；更重要的是，项目会同时保留两套互相冲突的租户模型。

由于需要结合 `organizations.module.ts` 的实际导出/注册关系才能最终判定模块是否已被刻意改造成聚合模块，因此此项应作为**必须核实的集成问题**，而不是仅凭文件残留就断言当前一定报错。

**建议处理**

二选一，不能长期处于混合状态：

方案 A（当前 Workspace 直接作为 Tenant）：

1. 将 `WorkspacesModule`、`MembershipsModule`、`InvitationsModule` 明确注册到应用模块或一个命名清晰的 `TenantModule`；
2. 从 AppModule 的业务路由中移除旧 `OrganizationsModule`；
3. 删除旧 Organization Controller / Service / Repository / Schema，或将其移到明确的 deprecated 历史目录；
4. 删除旧 `/organizations` API 文档；
5. 确认没有任何生产查询继续引用 `organizations` / `organization_members`。

方案 B（产品需要 Organization > Workspace）：

1. 保留 Organization 作为企业实体；
2. Workspace 增加 `organization_id` 外键；
3. WorkspaceMember 与 OrganizationMember 分开建模；
4. 在 E3 之前设计完整的数据迁移，避免 Knowledge Base / Document 直接依赖错误的租户边界。

**验收标准**

- `AppModule` 的业务模块依赖一眼可读；
- 当前 API 路由只暴露被选定的领域模型；
- 全仓搜索不再有无意保留的旧表查询；
- `pnpm test:e2e` 能验证真实 AppModule 的所有 Workspace 路由。

### P1-02：Refresh Session 有 Service / Migration，但还没有接入 Auth HTTP 闭环

**观察到的情况**

- 已经有 `refresh_sessions` 数据库迁移和 RefreshSessionsService，包含 token hash、session family、轮换和重放处理方向。
- 当前可见的 AuthController 主要提供 register、login、me；没有看到 refresh、logout 路由。
- 当前 AuthService 登录流程只签发 Access Token，没有明显调用 RefreshSessionsService 创建 Refresh Session。

**风险**

现在的实现可以支持 Access Token 认证，但不能因为 Refresh Session 表和 Service 已经存在，就认为“刷新 Token / 登出 / Token Rotation”已经完成。Service 代码如果没有通过 AuthService 和 Controller 暴露并纳入测试，尚未成为产品能力。

**建议处理**

1. 登录成功时创建 Refresh Session；
2. 增加 `POST /auth/refresh`，在事务中验证旧 Refresh Token、撤销旧 token 并创建新 token；
3. 增加 `POST /auth/logout`，撤销当前 Refresh Session；
4. 定义 Refresh Token 的传输方式（优先考虑 HttpOnly + Secure Cookie；若采用 Cookie，需要明确 CSRF 防护）；
5. 不将 Refresh Token 明文写入数据库或日志；
6. 增加 rotation、过期、撤销、重复使用旧 token、family revoke、用户禁用等测试。

**验收标准**

- 登录返回 Access Token 并建立 Refresh Session；
- Access Token 过期后可以通过有效 Refresh Token 获取新 Access Token；
- 旧 Refresh Token 不能再次使用；
- 重放旧 token 时按既定策略撤销整个 token family；
- Logout 后 Refresh Token 不再可用。

### P1-03：E3 数据表缺少跨 Workspace 的复合一致性约束

**观察到的情况**

当前知识库相关表中，多个 `workspace_id`、`knowledge_base_id`、`document_id`、`document_version_id` 是分别建立外键，但没有在关键关系上建立复合外键来确保它们属于同一个 Workspace / Document。

例如：

- Document 有 workspaceId 和 knowledgeBaseId，但数据库约束没有直接保证该 Knowledge Base 属于同一 Workspace；
- IngestionRun 分别引用 workspace、document、documentVersion，但没有保证 document 和 version 与 run 的 workspace 对应；
- Conversation 的 workspaceId 和 knowledgeBaseId 分别引用，但没有复合约束保证两者是同一 Workspace。

**风险**

即使 Service 层当前会先检查 Workspace，未来某个新 API、Worker 或后台脚本漏掉检查时，数据库仍可能接受跨 Workspace 的错误关联。这属于多租户系统的数据完整性和纵深防御问题。

**建议处理**

在正式开发文档上传和检索前，逐一梳理聚合关系，考虑采用：

- `knowledge_bases` 增加 `UNIQUE (workspace_id, id)`；
- `documents` 增加 `UNIQUE (workspace_id, id)` 和适当的复合唯一键；
- `documents (workspace_id, knowledge_base_id)` 复合外键指向 `knowledge_bases`；
- `document_versions` 通过 `(document_id, id)` 或可行的复合唯一键，确保 version 属于指定 document；
- `ingestion_runs` 复合引用 Workspace + Document + Version；
- `conversations (workspace_id, knowledge_base_id)` 复合外键约束。

需要结合 Drizzle 对复合 FK 的支持和现有迁移设计确定具体实现，不要直接复制上述字段组合而不验证唯一键的目标。

**验收标准**

通过直接 SQL 或 Repository 测试，尝试把 Workspace A 的 Document 关联到 Workspace B 的 Knowledge Base，数据库必须拒绝；其它跨租户错配也应被拒绝。

### P2-01：过期但状态仍为 pending 的邀请可能阻塞重新邀请

**观察到的情况**

查找待处理邀请的逻辑主要按 `workspace_id + email + status = pending` 判断，没有同时排除 `expires_at <= now()` 的记录。邀请只有在接受时才会被检测为过期并更新状态。

**风险**

如果一条邀请已经过期，但没有人提交它的 token，数据库中的 status 仍是 pending。再次邀请相同邮箱时，可能被旧 pending 记录挡住。另一方面，“先查是否存在，再插入”如果不在事务和唯一约束保护下，也可能在并发请求中创建两条 pending 邀请。

**建议处理**

1. 创建邀请时，在事务内先将同一 Workspace + Email 的过期 pending 邀请更新为 expired；
2. 再查询是否存在仍有效的 pending 邀请；
3. 用部分唯一索引保护同一 Workspace + Email 只能有一条 pending 邀请；
4. 捕获唯一冲突并映射为稳定的业务错误；
5. 增加“过期邀请未被接受时可以重新邀请”的测试；
6. 增加并发创建相同邀请的测试。

注意：部分索引条件应基于稳定的 `status = 'pending'`；不能把 `NOW()` 放进要求 immutable 的索引谓词。过期状态应由业务事务显式清理。

### P2-02：Membership / Workspace 更新中的授权检查和写入存在 TOCTOU 窗口

**观察到的情况**

部分 Service 流程先读取 Actor Membership 并检查 Owner/Admin 权限，随后再调用 Repository 更新目标 Membership 或 Workspace。Repository 更新目标记录时有事务和目标行锁，但 Actor 的权限状态没有在同一个事务中重新确认。

**风险**

两个并发请求可能发生：请求 A 检查 Actor 是 Admin；请求 B 将 Actor 降级或暂停；请求 A 随后仍执行成功。具体风险大小取决于并发窗口、事务隔离级别和写入路径，但授权和状态变更分离会让权限判断不够原子。

**建议处理**

把管理操作封装为 Repository 的事务性命令：

1. 在事务内读取并锁定 Actor Membership；
2. 验证 Actor 仍为 active Owner/Admin；
3. 读取并锁定 Target Membership；
4. 检查角色变更规则和最后一个 Owner 规则；
5. 执行更新/删除；
6. 在同一事务内写 Audit Log，或写 Outbox Event。

不需要为每一个普通只读请求都加锁；重点是角色、状态、移除、转移 Owner 这些管理命令。

### P2-03：Audit Log 写入与业务变更分离

部分邀请和成员管理操作是在主业务写入完成后再写 Audit Log。如果审计写入失败，API 可能返回错误，但业务数据已经提交。

如果 Audit Log 是产品合规/管理能力的一部分，建议：

- 简单情况下，将审计记录与业务变更放入同一数据库事务；
- 如果未来要投递外部消息或任务，考虑 Transactional Outbox；
- 明确哪些事件必须审计：创建邀请、撤销邀请、接受邀请、角色变更、成员暂停/恢复、成员移除、主动退出、Owner 转移。

### P2-04：`document_chunks.embedding` 有向量列，但尚未看到 ANN 向量索引

当前 Chunk Schema 使用 `vector(1536)`，但相应迁移/schema 中目前看到的主要是 Workspace、Document Version 等 B-tree 索引，没有看到 HNSW 或 IVFFlat 向量索引。

这不影响少量数据下的正确性，但随着 Chunk 数增加，向量相似度检索可能需要扫描大量行。

建议在 E4 检索阶段、基于实际距离运算符和查询过滤条件，评估并添加 HNSW（通常可作为首选实验）或 IVFFlat 索引，并通过 `EXPLAIN (ANALYZE, BUFFERS)` 验证查询计划。不要只因为创建了 vector 列就认为向量检索性能已经完成。

### P2-05：Document 当前发布版本指针需要数据库级约束

`documents.current_published_version_id` 当前看起来没有建立指向 `document_versions` 的外键约束，也没有约束保证它指向同一个 Document 的版本。

建议在文档版本发布流程确定后，增加正确的 FK / 复合 FK，或以明确的发布版本关系表表达。至少要避免指针指向不存在的 version 或另一个 Document 的 version。

### P3-01：README 和领域文档的阶段信息不一致

README 仍主要列出 Organization API 和较早的 E2.1/E2.2 进度；而 `doc/domain/workspace.md` 已经描述 Workspace、Membership、Invitation 和 Refresh Session，并声称可以进入 E3。

建议更新 README：

- 产品租户模型的最终决策；
- 当前已实现 API 路由；
- 已完成的阶段；
- 哪些是数据库 schema 已有、哪些已经有完整 API/Worker；
- 下一阶段 E3 的目标。

不要把“migration 已存在”写成“业务功能完成”。

### P3-02：Schema Type Exports 可以进一步完整

当前 schema 汇总文件已经导入并注册主要表，整体方向正确。建议逐步统一导出实体类型和 Insert 类型，例如 DocumentChunk、Conversation、Message、MessageSource、Feedback、UsageEvent、AuditLog 的 select/insert 类型，降低业务模块重复定义类型的概率。

这属于开发体验优化，不是当前阻塞项。

---

## 4. 本次 Review 的一个关键设计决策：Organization 是否真的要从 V1 删除？

在继续开发前，建议你明确回答产品层面的这个问题：

### 选项 A：Workspace 就是租户（当前代码方向）

```text
User
  N:M
WorkspaceMember
  N:1
Workspace  <---- V1 Tenant Boundary
  1:N
KnowledgeBase
  1:N
Document
  1:N
Conversation
```

优点：

- 模型更简单；
- 数据隔离边界直接；
- 适合早期个人/小团队工作空间产品；
- E3 文档和 RAG 查询更容易统一加 `workspace_id`。

代价：

- Organization 不再是独立企业实体；
- 同一个企业若需要多个 Workspace，当前模型需要升级；
- 企业级账单、统一成员管理、跨 Workspace 管理以后需要新建上层组织实体。

### 选项 B：Organization 是企业，Workspace 是企业内空间

```text
User
  N:M
OrganizationMember
  N:1
Organization
  1:N
Workspace
  1:N
KnowledgeBase
  1:N
Document
  1:N
Conversation
```

优点：

- 企业成员身份和具体知识空间分开；
- 更适合企业一个组织下多个部门/项目/知识库空间；
- 未来支持 Organization 统一计费、SSO、企业策略更自然。

代价：

- 增加 OrganizationMember 与 WorkspaceMember 两层权限关系；
- 需要明确继承权限与 Workspace 单独权限；
- E3 的每张表都要考虑组织与 Workspace 的一致性。

### 我的建议

如果 DeskPilot 的目标是“企业知识助手”，长期会有一个企业下面多个部门或多个知识空间，我更倾向选项 B。但如果你为了学习和快速交付 MVP，明确把一个 Workspace 定义为一个租户，也可以选择 A。

**无论选 A 还是 B，都应在 E3 大规模创建 KnowledgeBase / Document 数据前定下来。**

---

## 5. 进入 E3 之前的最小收尾清单

建议按以下顺序完成，不要一次性重写所有模块。

### E2.3 / E2.4 收尾

- [ ] 明确 Workspace 是否等于 V1 Tenant，或恢复 Organization > Workspace 层级。
- [ ] 核查 `OrganizationsModule` 是否仍注册旧 `/organizations` controller；清理旧表查询和 Schema。
- [ ] 确保 AppModule 明确引入正确的 Workspace / Membership / Invitation 功能模块。
- [ ] 更新 README API 路由与阶段状态。
- [ ] 补充 Refresh Session：登录创建、Refresh、Logout、Rotation、Replay Detection。
- [ ] 修复过期 pending Invitation 阻塞重新邀请的问题。
- [ ] 增加并发重复邀请测试。
- [ ] 将 Membership/Workspace 管理命令中的 Actor 权限检查与写入尽可能纳入同一事务。
- [ ] 增加跨 Workspace 复合外键约束设计与迁移测试。

### 本机全量验收

```bash
# 1. 启动基础设施
podman compose up -d
podman compose ps

# 2. 应用 migration
pnpm db:migrate

# 3. 静态检查
pnpm typecheck
pnpm lint

# 4. 测试
pnpm test
pnpm test:e2e

# 5. 构建
pnpm build
```

执行后重点检查：

- migration 在全新空数据库上能否从头应用；
- migration 在已有 E1/E2 数据库上能否无损升级；
- `AppModule` 启动时是否注册预期路由；
- `/workspaces`、`/workspaces/:id/members`、`/workspaces/:id/invitations` 和 `/invitations/accept` 是否可用；
- 旧 `/organizations` 是否被有意移除或保留；
- Refresh Session API 是否真正存在并有 E2E 覆盖。

---

## 6. 下一阶段 E3：Knowledge Base & Document Ingestion

当前 migration journal 已经出现 Knowledge Base、Document、Document Version、Ingestion Run、Document Chunk 等表结构。这是很好的前置工作，但**E3 的验收目标应该是用户上传文档后，系统能可靠地异步处理并产出可检索 Chunk，而不只是数据库里存在这些表。**

### E3.1 Knowledge Base Domain

目标：在 Workspace 内创建、查看、更新和归档 Knowledge Base。

学习重点：

- KnowledgeBase 与 Workspace 的聚合关系；
- Repository 的 Workspace 范围查询；
- Knowledge Base 状态和命名约束；
- 创建/更新/归档的权限矩阵；
- 统一 DTO、Response、错误映射。

建议 API：

```http
POST   /workspaces/:workspaceId/knowledge-bases
GET    /workspaces/:workspaceId/knowledge-bases
GET    /workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId
PATCH  /workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId
DELETE /workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId
```

MVP 可将 DELETE 定义为归档（如果 schema 有 status），避免误删已有文档。

验收：跨 Workspace 的 KnowledgeBase 不能被访问；普通 Member 是否能管理 KnowledgeBase 要在权限表里明确。

### E3.2 File Storage Abstraction

目标：应用不直接依赖某个具体对象存储供应商。

建议抽象：

```text
StorageService
  ├── putObject(key, stream, metadata)
  ├── getObject(key)
  ├── deleteObject(key)
  ├── createSignedUploadUrl(...)
  └── createSignedDownloadUrl(...)
```

设计要求：

- Storage Key 使用服务端生成的随机 ID，不直接使用用户文件名；
- 按 Workspace / Document 分区组织 key，但不能把目录结构当成授权边界；
- 限制文件大小、MIME、扩展名；
- 文件名作为元数据存储并进行输出转义；
- 记录 checksum / size / contentType；
- 上传未完成或数据库事务失败时，要有清理策略。

初期可以实现 LocalStorageAdapter 做开发和测试，再实现 S3 兼容 adapter。不要让 DocumentService 直接调用某个云厂商 SDK。

### E3.3 Document API & Versioning

目标：上传文件后创建 Document 和 DocumentVersion，并记录处理状态。

建议 API：

```http
POST   /workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId/documents
GET    /workspaces/:workspaceId/knowledge-bases/:knowledgeBaseId/documents
GET    /workspaces/:workspaceId/documents/:documentId
POST   /workspaces/:workspaceId/documents/:documentId/reprocess
DELETE /workspaces/:workspaceId/documents/:documentId
```

重点：

- Document 表示逻辑文件；DocumentVersion 表示某次上传内容；
- 每次重新上传创建新 Version，不要覆盖历史文件；
- `current_published_version_id` 只指向已成功发布版本；
- 文件写入对象存储和数据库写入不是一个原子事务，要设计补偿/清理策略；
- 文档归档不应立即删除历史版本和引用来源。

### E3.4 Ingestion State Machine

建议将每个版本的摄取状态明确为状态机，例如：

```text
uploaded
   |
   v
queued
   |
   v
processing
   |-------------------|
   v                   v
completed             failed
                       |
                       v
                    retrying
```

实际状态值以现有 schema enum 为准，不要在多个 Service 中散落随意字符串。

需要考虑：

- 同一 DocumentVersion 重复投递 job；
- Worker 崩溃后任务重新执行；
- 某一步成功、下一步失败时如何恢复；
- job 重试次数和 backoff；
- 删除/归档文档时正在运行的 job 如何处理；
- 处理失败时如何保存可读错误，又不泄露内部堆栈。

关键原则：**Ingestion 必须幂等。** 相同 version 重试，不应该重复产生无法区分的 Chunk 或错误地重复发布。

### E3.5 Parser Pipeline

先支持 PDF 和 Markdown，不要一开始就支持所有格式。

```text
Stored File
    |
    v
File Type Validation
    |
    v
Parser Adapter
    ├── PDF Parser
    └── Markdown Parser
    |
    v
Normalized Text + Metadata
    |
    v
Chunking
```

需要保存：

- 页码或标题等来源定位信息；
- 原始文件 metadata；
- parser 版本；
- 解析结果的统计数据；
- 空文本、加密 PDF、损坏文件的明确失败状态。

### E3.6 Chunking

第一版采用简单、可解释的 chunking 策略即可：

- 先按 Markdown 标题或 PDF 页面/段落切分；
- 再按 token 或字符长度限制 chunk；
- 有适量 overlap，避免句子跨 chunk 时语义断裂；
- 保留 chunk_index、页码、标题路径、字符区间等 metadata；
- 同一 DocumentVersion 的 chunk_index 唯一。

不要先追求复杂的 Semantic Chunking。先用固定策略建立一套可测量的 baseline。

### E3.7 Embedding Provider

建立 provider abstraction：

```text
EmbeddingProvider
  └── embedDocuments(texts): Promise<number[][]>

OpenAIEmbeddingProvider
LocalEmbeddingProvider (test/dev)
```

需要明确：

- 当前 schema 是 `vector(1536)`；
- provider 输出维度必须与数据库列一致；
- batch 大小、速率限制、超时、重试；
- 不要把 API Key 写入日志；
- 模型名称和维度应持久化到版本/任务 metadata，便于未来模型升级。

如果未来切换成不同向量维度的模型，需要设计 re-embedding 和 schema 升级策略，不要直接更换模型后继续往旧列写入。

### E3.8 Chunk Persistence & Retrieval Readiness

将 Chunk 文本、metadata、embedding、workspaceId、knowledgeBaseId、documentId、documentVersionId 一起持久化。

必须确保所有引用属于同一个 Workspace，并通过数据库约束与 Service 校验双重保护。

本章暂时只要求“能正确存入并读取 Chunk”；完整的 Top-K 向量搜索和 RAG 评测放到 E4。

### E3.9 Observability & E2E

至少记录：

- ingestionRunId / jobId；
- workspaceId / documentId / versionId；
- parser / chunker / embedding provider；
- chunk 数量和处理耗时；
- 重试次数；
- 最终状态和经过脱敏的失败原因。

E2E 场景：

1. 上传 PDF/Markdown；
2. 创建 DocumentVersion；
3. job 被 Worker 消费；
4. 解析产生文本；
5. chunking 产生预期块数；
6. embedding 维度正确；
7. chunks 写入数据库；
8. ingestion run 成功；
9. 重试同一个 job 不产生重复 chunk；
10. Workspace B 不能读取 Workspace A 的文件或 chunk。

---

## 7. E4 到 MVP 的后续路线

| 阶段 | 目标 | 主要交付物 |
|---|---|---|
| E4 Retrieval | 从 Workspace 知识库找到相关 Chunk | Vector Search、Top-K、过滤、Citation、检索评测 |
| E5 Assistant | 让 AI 基于检索结果回答 | Chat Session、Message、RAG Orchestrator、OpenAI Chat、SSE Streaming、Prompt Safety |
| E6 Feedback | 建立回答质量闭环 | Helpful/Not Helpful、Feedback API、Usage 统计、离线评测 |
| E7 Production | 具备安全上线基础 | Rate Limit、Audit、Quota、Observability、Backup/Restore、CI/CD |
| E8 Web Console | 可被真实用户使用 | Auth、Workspace、KB、Upload、Chat、Citation、Feedback UI |

### E4 特别注意

- 查询必须带 Workspace / KnowledgeBase 范围；
- 向量检索与普通 SQL 过滤条件必须一起执行；
- 不能先全局查相似度，再在应用层过滤租户；
- Citation 必须能回溯至 DocumentVersion 与 chunk 的页码/标题位置；
- 使用 HNSW / IVFFlat 前后都要检查 query plan 和 recall。

### E5 特别注意

- Prompt 中明确区分 system instructions、用户问题、检索内容；
- 检索到的文档内容属于不可信数据，不能作为系统指令；
- 回答无法找到可靠依据时，允许明确表示知识库没有足够信息；
- Streaming 中要处理客户端断开、模型超时、取消任务和部分输出；
- Message 和 MessageSource 要在同一对话与 Workspace 范围内保持一致。

---

## 8. 推荐的工程推进方式

为了避免一次把所有功能堆进一个超大 PR，建议一个章节一个可 Review 的垂直切片：

1. 领域规则与数据模型；
2. Drizzle Schema / Migration；
3. Repository + 单元测试；
4. Service + 权限测试；
5. Controller / DTO / Swagger；
6. E2E；
7. 文档和 Review。

每个章节结束时都提供：

- 本次 commit hash；
- 改动文件清单；
- `pnpm typecheck`；
- `pnpm lint`；
- `pnpm test`；
- `pnpm test:e2e`；
- `pnpm build`；
- 关键 API 的 curl 或日志结果。

代码 Review 时要区分：

- **功能正确性**：请求是否完成预期业务；
- **安全性**：认证、授权、租户隔离、输入校验；
- **数据一致性**：事务、FK、唯一约束、幂等；
- **可维护性**：模块边界、DI、Repository、异常映射；
- **可运维性**：日志、指标、重试、健康检查、恢复能力。

---

## 9. 下一步可直接执行的任务

### Task 0：先做架构决策，不写代码

请明确：

- [ ] 一个企业是否需要多个 Workspace？
- [ ] 用户在多个 Workspace 中是否可以有不同角色？
- [ ] Workspace 是独立租户，还是 Organization 的子资源？

### Task 1：做 Organization → Workspace 迁移收尾

- [ ] 检查 `OrganizationsModule` 实际注册了什么 Controller / Provider；
- [ ] 统一 AppModule 的业务模块注册；
- [ ] 删除或隔离旧 Organization 表定义和 API；
- [ ] 更新 README / API 文档；
- [ ] 全新数据库执行所有 migrations；
- [ ] 现有数据库验证升级路径。

### Task 2：完善 Refresh Session

- [ ] 登录创建 session；
- [ ] refresh endpoint；
- [ ] logout endpoint；
- [ ] replay detection 测试；
- [ ] session expiry / revoke 测试。

### Task 3：Invitation / Membership 并发加固

- [ ] 过期 pending invite 自动更新为 expired；
- [ ] pending invite 唯一性并发保护；
- [ ] Actor 权限在事务中复核；
- [ ] 审计记录原子性方案。

### Task 4：进入 E3.1 Knowledge Base

上述租户决策和集成收尾完成后，再实现 Knowledge Base API。不要一次性开始 Parser / Embedding / RAG。

---

## 10. Review 文件索引

以下链接指向本次检查涉及的当前 `main` 分支源码或文档，便于逐项核对：

### 核心应用与租户模块

- [AppModule](https://github.com/deltamx-ai/deskpilot/blob/main/src/app.module.ts)
- [Workspace Domain 文档](https://github.com/deltamx-ai/deskpilot/blob/main/doc/domain/workspace.md)
- [Workspace Controller](https://github.com/deltamx-ai/deskpilot/blob/main/src/workspaces/workspaces.controller.ts)
- [Workspace Service](https://github.com/deltamx-ai/deskpilot/blob/main/src/workspaces/workspaces.service.ts)
- [Workspace Repository](https://github.com/deltamx-ai/deskpilot/blob/main/src/workspaces/workspaces.repository.ts)
- [Workspace Schema](https://github.com/deltamx-ai/deskpilot/blob/main/src/database/schema/workspaces.schema.ts)
- [Membership Service](https://github.com/deltamx-ai/deskpilot/blob/main/src/memberships/memberships.service.ts)
- [Membership Repository](https://github.com/deltamx-ai/deskpilot/blob/main/src/memberships/memberships.repository.ts)
- [Invitation Service](https://github.com/deltamx-ai/deskpilot/blob/main/src/invitations/invitations.service.ts)
- [Invitation Repository](https://github.com/deltamx-ai/deskpilot/blob/main/src/invitations/invitations.repository.ts)
- [Refresh Sessions Service](https://github.com/deltamx-ai/deskpilot/blob/main/src/auth/refresh-sessions.service.ts)
- [Auth Controller](https://github.com/deltamx-ai/deskpilot/blob/main/src/auth/auth.controller.ts)
- [Auth Service](https://github.com/deltamx-ai/deskpilot/blob/main/src/auth/auth.service.ts)
- [Schema Registry](https://github.com/deltamx-ai/deskpilot/blob/main/src/database/schema/index.ts)

### 数据库迁移

- [0003 Workspace Migration](https://github.com/deltamx-ai/deskpilot/blob/main/drizzle/0003_create_workspaces.sql)
- [0004 Refresh Sessions](https://github.com/deltamx-ai/deskpilot/blob/main/drizzle/0004_create_refresh_sessions.sql)
- [0005 Workspace Invitations](https://github.com/deltamx-ai/deskpilot/blob/main/drizzle/0005_create_workspace_invitations.sql)
- [0006 Knowledge Bases & Documents](https://github.com/deltamx-ai/deskpilot/blob/main/drizzle/0006_create_knowledge_bases_documents.sql)
- [0007 Document Chunks](https://github.com/deltamx-ai/deskpilot/blob/main/drizzle/0007_create_document_chunks.sql)
- [0008 Conversations & Messages](https://github.com/deltamx-ai/deskpilot/blob/main/drizzle/0008_create_conversations_messages.sql)
- [0009 Feedback / Usage / Audit](https://github.com/deltamx-ai/deskpilot/blob/main/drizzle/0009_create_feedback_usage_audit.sql)

### 测试与说明

- [Workspace E2E](https://github.com/deltamx-ai/deskpilot/blob/main/test/workspaces.e2e-spec.ts)
- [Membership E2E](https://github.com/deltamx-ai/deskpilot/blob/main/test/memberships.e2e-spec.ts)
- [Invitation E2E](https://github.com/deltamx-ai/deskpilot/blob/main/test/invitations.e2e-spec.ts)
- [E2E Config](https://github.com/deltamx-ai/deskpilot/blob/main/vitest.config.e2e.ts)
- [E2E Global Setup](https://github.com/deltamx-ai/deskpilot/blob/main/test/setup/global-setup.ts)
- [README](https://github.com/deltamx-ai/deskpilot/blob/main/README.md)

---

## 最终结论

DeskPilot 当前已具备向 AI Knowledge Assistant MVP 推进的工程基础。下一步不要只追求“再多写几个模块”，而要优先确保租户边界从应用入口、Repository、数据库 FK 到异步 Worker 都一致。

**推荐顺序：先定 Organization / Workspace 最终模型 → 清理旧模块集成 → 完成 Refresh Session → 加固 Invitation / Membership 并发和数据库约束 → 再开始 E3 Knowledge Base & Document Ingestion。**

做到这一步，后续 Parser、Embedding、Vector Search 和 RAG 才能建立在可靠的数据隔离基础上。
