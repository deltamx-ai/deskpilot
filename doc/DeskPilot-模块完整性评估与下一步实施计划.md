# DeskPilot 模块完整性评估与下一步实施计划

> 评估基线：此前可读取的 DeskPilot README、已审查的 E1 / E2.1 / E2.2 / E2.3 实现信息，以及用户提供的本地运行日志。
>
> **重要范围说明：** 本报告不是对 2026-12-03 当前最新 HEAD 的逐文件重新审计。当前 GitHub 连接尚未确认，公开仓库页面无法稳定读取最新 commit diff。因此，凡是只能从 README 或既有审查中确认的功能，均标记为“声明已实现”或“待代码/运行验收”，不等同于本次重新验证通过。

## 1. 总体结论

DeskPilot 已经越过单纯的 NestJS 脚手架阶段，具备 SaaS 身份与 Workspace 领域基础，并且产品主链路所需的核心模块已经有相当一部分代码或接口声明：Knowledge Base、Document、Conversation、Source、Feedback、Usage。

但要区分三个不同层次：

1. **模块存在**：Schema、Module、Service、Controller 或 API 路由已经创建。
2. **模块可用**：正常请求能完成主要业务动作，数据库和外部依赖工作正常。
3. **产品闭环通过**：跨模块真实链路跑通，异常、权限、重试、幂等、租户隔离和 E2E 均有证据。

按此前可见信息，DeskPilot 已有较好的“模块存在”覆盖度；但 AI 知识助手最重要的 Document Ingestion → Retrieval → RAG Answer → Citation 端到端闭环，仍需要以真实环境和完整 E2E 证明。

**当前建议：暂时不要继续大规模增加新业务模块。先做一次纵向集成验收（Vertical Slice），证明现有模块能连成完整产品链路。**

## 2. 模块完整性矩阵

状态定义：

- **已验证**：此前有代码或运行测试证据支持。
- **已实现，需补验收**：此前审查或 README 显示已有实现，但尚无足够证据证明所有关键路径完整。
- **部分实现 / 待集成**：有 Schema、Service 或接口入口，核心跨模块链路仍需确认。
- **未纳入当前 MVP**：可以明确放到后续阶段。

| 模块 | 当前可确认状态 | 完整性判断 | 下一步重点 |
|---|---|---|---|
| 基础设施 E1 | PostgreSQL + pgvector、Redis、NestJS、Drizzle、BullMQ、Health、Swagger、测试已运行 | **已验证基础能力** | 保持稳定；CI 中固定 build、typecheck、lint、unit、E2E、migration 检查 |
| Authentication | Register、Login、Me 的本地 HTTP 成功日志；此前 Auth 负向测试已审查；README 后续声明 Refresh / Logout | **核心认证已实现；Refresh 生命周期需专项验收** | 验证 Refresh Rotation、Reuse Detection、Logout 撤销、Cookie 安全属性、并发刷新 |
| Workspace / Membership | Workspace、成员关系和角色权限已有实现及 E2E 覆盖记录 | **主体已实现** | 固化 Workspace 为租户边界；统一所有 Repository 的 workspace scope；测试 suspended / revoked 状态 |
| Invitation | 邀请相关模型和接受流程已有实现记录 | **主体流程已实现，需安全加固** | 过期邀请重发、重复邀请并发、token 哈希存储、单次使用、跨 Workspace 越权测试 |
| Knowledge Base | README 声明有创建、查询、更新、归档 API；相应数据模型已建立 | **已实现入口，需检查业务闭环** | 验证 KB 归属 Workspace；归档后 Document / Chat 行为；分页、过滤、权限和软删除策略 |
| Document | README 声明上传 PDF / Markdown、异步处理、失败重试、版本发布、Chunk 预览；Schema 已有 Document / Version / Chunk 方向 | **关键模块已铺设；完整入库流水线待端到端验收** | 验证文件保存、任务入队、Worker 消费、解析、Chunk、Embedding、状态更新、失败恢复 |
| File Storage | 需要作为 Document Ingestion 的底层能力；此前信息不足以确认所有实现细节 | **待确认** | 确认本地开发存储与生产对象存储抽象；校验 MIME、扩展名、大小、签名、路径隔离 |
| Parser / Chunking | README 声明自动解析和 Chunk 预览；之前领域模型支持 Chunk | **待确认真实解析覆盖度** | PDF 文本抽取、扫描 PDF 处理策略、Markdown 结构切分、页码/标题元数据、超大文件限制 |
| Embedding | 技术路线确定 OpenAI + pgvector；README 声明自动向量化 | **待验证真实 Embedding 任务** | 模型/维度配置、批量请求、限流、重试、成本、embedding version、失败续跑 |
| Vector Retrieval | pgvector 已部署，向量字段/相关 Schema 已有记录 | **基础设施已验证；检索质量未验证** | 确认相似度查询、索引、workspace/KB 过滤、Top-K、阈值、重复结果和检索评测 |
| Conversation / Chat | README 声明创建会话、历史记录和 RAG 提问 API | **接口已声明；完整对话链路需验收** | 会话归属、消息顺序、上下文窗口、失败消息状态、并发请求与重复提交 |
| RAG Orchestration | 产品路线与 API 声明已包含 RAG 问答；尚无本轮可重新运行的真实链路证据 | **待端到端验收** | Query → Retrieval → Prompt → OpenAI → Answer → Citation 全链路、超时和降级 |
| Citation / Source | README 声明可以验证并获取来源 | **接口已声明；来源正确性需重点验证** | Citation 必须关联真实 Chunk / Document Version；不能只根据模型生成文本拼接来源 |
| Feedback | README 声明支持答案评价的创建和更新 | **已实现入口，需确认数据语义** | 一个用户对一条回答的唯一性、重复提交、修改权限、反馈与消息关联 |
| Usage | README 声明管理员可查看用量 | **查询入口已声明；计量和限制策略待确认** | 明确 Token / Embedding / 文件量计量口径，按 Workspace/租户聚合，配额是否阻断请求 |
| Audit / Observability | HTTP 日志、Request ID、Health 已有基础；业务审计完整度不明 | **基础可观测性已有，业务审计待补** | 关键安全操作 Audit Log、Worker job trace、AI provider latency、错误率和费用指标 |
| Web Console | 前端此前决定为 later | **不属于当前后端优先级** | API 闭环稳定后实现登录、Workspace、文档上传、Chat、Citation、Feedback UI |

## 3. 当前产品完整性判断

### 3.1 SaaS 基础层：基本成型

这一层包括用户身份、Workspace、成员与邀请、权限和基础设施。它是后续所有业务模块的前提。

建议进入下一阶段前确认：

- 所有业务数据都能从认证用户推导出有效 Workspace 范围。
- 客户端传入的 workspaceId 不能绕过 Membership 授权。
- 所有 Repository 查询默认包含 Workspace scope，避免某个新接口忘记加租户条件。
- Refresh Session 和 Logout 的实际撤销语义与 README 一致。

### 3.2 知识入库层：功能面较全，运行闭环最值得验证

Document 不是单个上传 API，而是一条异步状态机：

```text
Upload Request
    |
    v
Validate File + Authorization
    |
    v
Persist Original File
    |
    v
Create Document / Version
    |
    v
Enqueue Ingestion Job
    |
    v
Worker Claims Job
    |
    v
Parse PDF / Markdown
    |
    v
Normalize Text + Metadata
    |
    v
Chunk Text
    |
    v
Create Embeddings
    |
    v
Persist Chunks + Vectors
    |
    v
Mark Version Ready / Publish
```

以上每一步都必须有可追踪状态和错误信息。尤其要确认：

- 文件已保存但入队失败时如何补偿。
- Worker 重复消费同一个 Job 时是否幂等。
- Parser 成功但 Embedding 失败时能否从正确步骤恢复。
- 新版本发布时旧版本是否保持可查询，何时切换 active version。
- 删除 Document 时原始文件、版本、Chunk、向量和队列任务如何清理。

### 3.3 RAG 问答层：接口存在不代表答案质量已达标

完整的问答链路应是：

```text
User Question
    |
    v
Authenticate + Resolve Workspace
    |
    v
Load Conversation Context
    |
    v
Embed Query
    |
    v
Vector Search (Workspace / KB scoped)
    |
    v
Build Grounded Prompt
    |
    v
Call OpenAI
    |
    v
Persist Assistant Message
    |
    v
Persist Citation References
    |
    v
Return Answer + Sources
    |
    v
User Feedback
```

核心验收不是“OpenAI 返回了文字”，而是：

- 检索结果严格限定在当前 Workspace / Knowledge Base。
- 回答引用能追溯到真实 Document Version 和 Chunk。
- 找不到可靠资料时能够明确表示知识库没有足够依据。
- 模型不能凭空生成 documentId、chunkId 或页码作为引用。
- Prompt Injection 文本被视为不可信文档内容，而不是系统指令。
- OpenAI 超时、限流或不可用时，API 和会话状态可恢复。

### 3.4 产品层：MVP 还需要一个可交付的真实体验

前端虽然可以后置，但在产品闭环验收阶段至少需要一个简单的 API Client 或最小 Web Console，能够完成：

1. 注册 / 登录。
2. 创建或选择 Workspace。
3. 创建 Knowledge Base。
4. 上传文件并查看处理状态。
5. 打开 Chat 并提问。
6. 查看 Citation 并跳转到对应文档/片段。
7. 提交 Helpful / Not Helpful。

在此之前可以称为“后端能力已具备”，但不宜称为“完整可用产品”。

## 4. 下一步应实现什么：建议顺序

### P0：Integration & Acceptance Sprint（当前最优先）

暂时不要再新增大模块。用一条真实场景证明现有模块能工作在一起。

**目标：** 一份 Markdown 或 PDF，从上传到 AI 回答并展示真实来源。

任务：

- [ ] 用真实 PostgreSQL + pgvector + Redis 启动 API 和 Worker。
- [ ] 上传一份小型 PDF 和一份 Markdown。
- [ ] 检查 Document / Version 状态变化。
- [ ] 检查 BullMQ Job 入队、消费和失败重试。
- [ ] 检查解析文本和 Chunk 内容。
- [ ] 检查 Embedding 维度与数据库向量列一致。
- [ ] 直接执行 Vector Search，确认返回当前 Workspace 的 Chunk。
- [ ] 使用 Chat API 提问并获得答案。
- [ ] 检查 Citation 指向的 Document / Version / Chunk 是否真实存在。
- [ ] 对答案提交 Feedback。
- [ ] 用另一个 Workspace 的用户尝试访问同一 Document / Conversation，必须失败。

**通过标准：** 至少有一条自动化 E2E 覆盖主要链路，并有一份可重复执行的本地验收脚本或测试说明。

### P1：Document Ingestion Hardening

- [ ] Job Idempotency：同一版本的同一处理阶段不重复产生重复 Chunk。
- [ ] Retry Policy：区分临时错误和永久错误。
- [ ] Dead Letter / Failed Job：达到最大重试次数后可定位、可手动恢复。
- [ ] File Validation：MIME、魔数、大小上限、损坏文件、路径安全。
- [ ] Version Publish：发布操作原子化，active version 指针始终有效。
- [ ] Cleanup：删除或重新处理时清理旧文件、Chunk、Embedding。
- [ ] Worker Concurrency：控制并发，避免 OpenAI 限流和内存峰值。
- [ ] Observability：每个 Job 记录 documentId、versionId、jobId、耗时和失败阶段。

### P1：RAG Quality & Security

- [ ] 所有 Retrieval 查询强制带 workspaceId / knowledgeBaseId scope。
- [ ] Query Embedding 与 Document Embedding 使用兼容模型和维度。
- [ ] Citation 存储结构化引用，不依赖模型自由生成 ID。
- [ ] 增加无答案场景和低相似度阈值。
- [ ] 对文档中的恶意指令进行 Prompt Injection 测试。
- [ ] 记录 Retrieval Top-K、分数、使用的 Chunk 和模型版本。
- [ ] 增加固定问题集，评估 Recall@K、Citation Precision 和回答 Groundedness。
- [ ] 对 OpenAI 超时、429、5xx 做超时、退避和错误映射。

### P2：Usage / Quota / Audit

- [ ] 明确 Token、Embedding、文件存储、文档数的计量口径。
- [ ] 将每次 AI 调用的模型、Token、耗时和费用估算记录为 Usage Event。
- [ ] 管理员查看 Workspace / Tenant 用量。
- [ ] 设置软限制和硬限制，避免只展示 Usage 却无法保护成本。
- [ ] 对成员邀请、角色变更、文档删除、密钥更新等操作建立 Audit Log。

### P3：Web Console（后端链路稳定后）

- [ ] Auth / Session UI。
- [ ] Workspace / Member / Invitation 管理。
- [ ] Knowledge Base 管理。
- [ ] 文档上传、处理状态、失败重试。
- [ ] Chat 页面和流式响应。
- [ ] Citation 面板与来源预览。
- [ ] Feedback 交互。

## 5. 建议的下一轮章节规划

| 章节 | 名称 | 主要学习点 | 交付物 |
|---|---|---|---|
| V1 | Full Vertical Slice | 模块集成、依赖注入、真实环境验证 | Upload → Ask → Citation E2E |
| V2 | Ingestion State Machine | 状态机、异步任务、事务与补偿 | Document Processing 状态图与测试 |
| V3 | Worker Reliability | 幂等、重试、并发、失败恢复 | Worker 稳定性测试 |
| V4 | Retrieval Isolation | pgvector、索引、租户隔离 | Workspace-scoped Retrieval API |
| V5 | RAG Orchestration | Prompt、上下文、模型调用、降级 | Ask API + 结构化回答 |
| V6 | Citation Integrity | Chunk 来源、版本、页码与引用可信度 | Citation E2E |
| V7 | AI Evaluation | Recall@K、Citation Precision、Groundedness | 固定评测集与评估报告 |
| V8 | Usage / Audit | 成本计量、配额、安全审计 | Usage Dashboard API + Audit Log |
| V9 | MVP Release | 部署、备份、告警、最小 UI | 可演示的端到端 MVP |

## 6. 当前不建议做的事情

- 不要为了“架构看起来完整”过早引入复杂 DDD、微服务或多个数据库。
- 不要在 RAG E2E 未通过前加入 Agent、多步工具调用或复杂记忆系统。
- 不要过早做精细 Workspace 子角色系统；先把现有角色与租户边界验证可靠。
- 不要先做复杂前端动画或管理后台报表；先完成知识入库和问答闭环。
- 不要只以 Swagger 200、单元测试通过或 README 功能清单作为完成标准。

## 7. 本次结论

以此前可见的仓库状态判断：

- **SaaS 基础与身份层：** 已较成熟。
- **Workspace / Invitation：** 主体实现已具备，仍需持续安全验收。
- **Knowledge Base / Document：** 模块覆盖面较广，但真实文件入库流水线需要完整 E2E 证明。
- **RAG / Citation：** API 和数据模型方向已建立，答案依据、租户隔离和检索质量仍是核心验收重点。
- **Feedback / Usage：** 已有接口方向，计量、权限、约束和产品化闭环需要进一步确认。
- **Web Console：** 按既定决定放在后面。

**最重要的下一步不是再增加模块，而是完成 V1 Full Vertical Slice：上传一份真实文档，经过独立 Worker 解析、切块、向量化，最终在正确 Workspace 中回答问题，并返回可以验证的真实引用来源。**

只有这条链路稳定通过，才建议把 DeskPilot 判断为 AI Knowledge Assistant 后端 MVP 已经成型。
