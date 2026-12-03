# DeskPilot × 技术根据地：AI 时代项目规划（最终版 v1.0）

> **合并来源：** ① 《AI 时代，如何经营自己的技术根据地》 ② 《DeskPilot 业务领域设计与业务规则》 ③ 《DeskPilot 数据库设计（PostgreSQL / Drizzle / pgvector）》 ④ 《DeskPilot AI Knowledge Assistant 从 0 到 1 实施指南》
>
> **规划基准：** 每周 14 小时（日均约 2 小时），52 周，假设 2026-12-01 启动。
>
> **文档定位：** 本文取代四份文档中互相冲突的部分，作为后续 PRD、API、测试计划和开发任务的唯一上位规划。四份原文保留为细节参考。

---

## 0. 一页纸摘要

| 问题 | 最终结论 |
|---|---|
| 做什么 | **DeskPilot**：面向 5～30 人 B2B SaaS 客服 / 客户成功团队的多租户 AI 知识助手，核心价值是“带可验证来源的回答 + 知识改进闭环” |
| 谁来承载技术成长 | DeskPilot 是**唯一**长期产品；路线手册中的 MemoFlow 不再单独立项，其“多端”愿景降级为 DeskPilot 的移动端问答客户端 |
| 技术栈 | TypeScript + NestJS + PostgreSQL/pgvector + Drizzle + Redis/BullMQ + Next.js；Swift/SwiftUI 在 V1 试点之后进入 |
| 先做什么 | **先做 RAG 原型 + 评测集（第 3～5 周）**，再搭多租户平台。最大的不确定性是检索质量，不是登录注册 |
| 怎么用 AI 开发 | 规格先行、测试护栏、评测驱动；把任务分为“自己写 / 结对审 / 委托”三档，**核心机制必须自己能讲清楚** |
| 节奏 | 6 个月达到 V1 Alpha → 2 个月真实试点与检索优化 → 决策门 → 2.5 个月第二增长曲线 → 2 个月沉淀职业资产 |
| 第一原则 | 每个阶段以**可验证的交付**结束；没达标就延长阶段或按削减清单砍范围，**不降质量门** |

---

## 1. 输入材料分析

### 1.1 四份文档各自负责什么

| 文档 | 层次 | 核心价值 | 主要缺口 |
|---|---|---|---|
| 技术根据地手册 | 个人战略 | 定位、技术取舍、阶段主攻、复盘机制、职业资产 | 载体产品（MemoFlow）与 DeskPilot 重叠；未考虑 AI 辅助开发对学习方式的影响 |
| 业务领域与规则 | 产品 / 业务 | ICP、角色权限矩阵、规则编号（WS/MEM/INV/DOC/AI/FB）、验收场景、指标、待验证问题 | 所有市场假设未验证；无 UI/交互设计；示例以英文为主 |
| 数据库设计 | 数据 / 约束 | 表结构、复合外键、部分唯一索引、事务边界、RLS 取舍、删除策略 | 无 API 契约；检索性能只给了方向，没给基准方案 |
| 实施指南 | 工程 / AI 原理 | 两条流水线、RAG 各环节原理、模块结构、M0–M9 里程碑、原型任务 | 评测放在 M8，偏晚；状态与命名与另两份不一致 |

### 1.2 四份文档的共识（保持不变）

1. **模块化单体**，不拆微服务；API 与 Worker 可独立进程部署。
2. **PostgreSQL 是业务事实来源**；Redis / BullMQ 只做队列和缓存。
3. **Workspace 是唯一租户边界**；权限由 NestJS 后端判定，**模型不参与权限决策**。
4. **引用由后端控制**：模型只返回 `sourceIds`，文件名、页码、章节由后端映射并校验。
5. **文档不可信**：检索内容当作数据，不当作指令；V1 不让 AI 执行有副作用的动作。
6. **版本化发布**：新版本失败不影响旧版本；只有已发布版本参与检索。
7. **先原型后系统；先验证检索，再接入 LLM。**
8. **参数（Chunk 大小、Top-K、相似度阈值）都是待评测的假设，不是行业常数。**

### 1.3 冲突与裁决

| # | 议题 | 各文档说法 | 最终裁决 |
|---|---|---|---|
| 1 | 长期产品载体 | 手册：MemoFlow（跨平台知识管理）；其余：DeskPilot（企业知识助手） | 只做 DeskPilot；MemoFlow 的多端愿景并入 DeskPilot 移动端（§4 Track B） |
| 2 | 文档状态 | 指南：`uploaded→…→indexed`；领域：`UPLOADED…PUBLISHED/ARCHIVED/DELETED`；DB：`…ready_for_review/published/superseded` | 以 **DB 文档的 `document_versions.status`** 为业务状态；`ingestion_runs.stage` 记录技术阶段；废弃 `indexed`，由 `ready_for_review` 取代（见 §2.5） |
| 3 | 角色 | 指南 3 角色；领域/DB 4 角色 | **4 角色**：OWNER / ADMIN / KNOWLEDGE_MANAGER / MEMBER；权限矩阵集中定义在代码，角色存于 `workspace_members.role` |
| 4 | Chunk 关联版本 | 指南：`document_id + document_version(int)`；DB：`document_version_id` | 采用 `document_version_id`，并保留 `workspace_id`、`knowledge_base_id` 冗余列 + 复合外键 |
| 5 | 表名 | `memberships / workspace_members`、`invitations / workspace_invitations`、`usage_records / ai_usage_events` | 统一采用 DB 文档表名；领域语言（Membership、Invitation）保持不变 |
| 6 | 发布步骤 | 指南：入库即可检索；领域/DB：人工发布 | **默认人工发布**；每个知识库的自动发布开关放入 Plus 范围 |
| 7 | 评测时机 | 指南：M8；领域/DB：必须有评测集 | **评测前置到第 3 周**（Eval-first），此后每阶段回归 |
| 8 | ORM | 手册：Drizzle 或 Prisma；指南：Drizzle | **Drizzle**（SQL 贴近、pgvector 有官方指南） |
| 9 | 测试工具 | 手册：Vitest/Jest；指南：Jest + Supertest | 后端 Jest + Supertest（NestJS 默认生态）；Web 与纯 TS 包 Vitest；端到端 Playwright |
| 10 | 移动端时机 | 手册：第 7 月起 Swift 主线；DeskPilot V1 只有 Web | **后置到 V1 试点之后**，作为“提问 + 看引用”客户端，用 OpenAPI 契约对接 |
| 11 | 时间分配 | 手册：四方向并行 40/25/20/15；DeskPilot：M0–M9 全量 | 改为**阶段主攻**（§4.3），不再四向均分 |
| 12 | 上传与队列一致性 | 指南：直接投递；DB：Outbox 或补偿 | V1 用“数据库状态为准 + 定时补偿重投递”；Outbox 放入 Plus |
| 13 | 向量存储形态 | DB：Chunk 与向量一对一，换模型再拆表 | 采用；V1 固定一个模型和维度 |

### 1.4 我的评估：优势与隐患

**值得保留的优势：** 业务 → 数据 → 实施的层次清楚；安全优先（租户隔离、引用后端控制、不信任前端 ID）；验收标准可直接转成测试；“复合外键 + 部分唯一索引”把一致性放进数据库而不是只靠代码。

**需要正视的隐患：**

1. **范围对单人 14 小时/周偏大。** 4 角色、版本 + 审核发布、审计、用量、RLS、Outbox、Hybrid Search 同时做，会拖垮节奏。→ 见 §2.4 的 Core / Plus / Deferred 分层和 §7 削减清单。
2. **市场假设全部未验证。** 领域文档自己也承认这点，但原路线没有安排验证动作。→ 客户验证写入第 1 阶段。
3. **“文档问答”本身正在商品化。** 通用的上传文档 + 聊天，通用 AI 助手和各类笔记工具都能做。DeskPilot 的差异只能来自：**知识生命周期（版本/发布/归档）、引用可验证、负反馈与“无答案问题”形成的知识缺口闭环、中文场景质量**。路线应围绕这四点投入。
4. **中文场景没有被认真对待。** 示例全是英文。中文影响三件事：Embedding 模型选型、Chunk 的 Token 估算、全文检索分词（PostgreSQL 内置全文检索对中文分词支持有限，通常需要 zhparser / pg_jieba、PGroonga / pg_bigm 之类扩展，或应用层分词；能否安装取决于托管环境）。
5. **向量检索 + 租户过滤的召回风险。** DB 文档已提醒：HNSW 是近似索引，叠加过滤条件后返回条数可能偏少。必须用真实数据做基准，而不是默认“建了索引就好”。
6. **技术面铺得过宽。** Web + iOS + Android + NestJS + AI 在一年内并行，深度会被稀释。→ 阶段主攻 + 决策门。
7. **AI 辅助开发会绕过学习。** 手册的目标是“独立设计、解释权衡”，但如果代码都由 AI 生成，能力不会自动增长。→ §3 的三档分工。

---

## 2. 最终战略决策

### 2.1 定位

**个人定位：** AI 原生全栈产品工程师（AI-Native Full-Stack Product Engineer）。
**产品定位：** DeskPilot —— *Let AI handle the routine, focus on what matters.* 一个有企业边界、知识生命周期、权限控制、检索依据和反馈闭环的 AI Knowledge Assistant，**不是通用聊天机器人**。

### 2.2 唯一载体产品

DeskPilot 同时承载：多租户后端（NestJS/PG）、AI 工程（RAG/评测/可观测）、Web（Next.js）、移动端（iOS 优先）、交付运维（Docker/CI）。这满足手册第 5 节“一个长期产品承载全部积累”的原则，且业务深度远高于笔记类产品。

### 2.3 技术栈冻结表

| 层次 | 决定 | 说明 |
|---|---|---|
| 语言 / 后端 | TypeScript + NestJS（模块化单体） | API 与 Worker 同仓库、可分进程部署 |
| 数据库 | PostgreSQL + pgvector | 业务事实来源，租户过滤用 SQL 表达 |
| 数据访问 | Drizzle ORM + Drizzle Kit migration | Repository 方法显式接收 `workspaceId` |
| 队列 / 缓存 | Redis + BullMQ | 队列不作为业务状态权威 |
| 对象存储 | S3 兼容（本地 MinIO） | 数据库只存 `storage_key`、哈希、元数据 |
| 解析 | `pdfjs-dist`（文本型 PDF）、`unified/remark`（Markdown） | 扫描件 V1 明确报“不支持”，不假装成功 |
| AI | `LLMProvider` / `EmbeddingProvider` 接口 + 具体适配器 | 业务层不依赖任何厂商 SDK |
| API 契约 | REST + OpenAPI | Web、iOS、Android 各自生成客户端 |
| Web | React + Next.js | 垂直切片增量交付，不等后端全部完成 |
| 移动端 | Swift + SwiftUI（V1 之后） | Kotlin/Compose 视 G4 / G5 决策 |
| 测试 | Jest + Supertest / Vitest / Playwright | 见 §3.4 门禁 |
| 交付 | Docker + CI/CD + 结构化日志 + LLM 调用追踪 | |

**必须在写业务代码前冻结的三项**（来自 DB 文档 §22.1，并补充第 4 项）：

1. Workspace 是唯一租户边界。✅ 已决定。
2. 一个 Conversation 只绑定一个 Knowledge Base（可为空表示未选择）。✅ 已决定。
3. Embedding 模型与向量维度 —— **在第 5 周评测后冻结（G0）**，不是现在。
4. LLM / Embedding 供应商及数据合规边界 —— 在 G0 一并确认（见 §6.4）。

**关于向量维度的实现提示：** `vector` 类型的 HNSW 索引有维度上限（约 2000 维）；若选择更高维度的模型，应使用模型支持的降维输出，或评估 `halfvec` 等方案，并以 pgvector 官方文档为准。

### 2.4 V1 范围：Core / Plus / Deferred

| 层 | 内容 | 时机 |
|---|---|---|
| **Core**（试点必需） | 注册登录（JWT + `refresh_sessions`）；Workspace / Membership / Invitation；4 角色 RBAC；Knowledge Base；Document + Version + 人工发布 / 归档；Markdown + 文本型 PDF 入库；`ingestion_runs` 状态与重试；Chunk + 向量；已发布版本检索；带引用的问答与 4 种回答状态；点赞点踩 + 负面原因；`ai_usage_events`；关键操作写 `audit_logs` | 第 6～26 周 |
| **Plus**（试点期按证据加） | RLS 加固；Outbox；自动发布开关；审计查看页；用量 / 知识缺口看板；Hybrid Search（含中文分词）、Rerank、Query Rewrite；OCR / DOCX | 第 27～34 周 |
| **Deferred**（V1 不做） | 工单系统、多渠道接入、自动对客户回复、Agent 自动执行、SSO / SCIM、复杂组织树、支付计费、多模态 | V2 / V3 |

**文件范围：** 文本型 PDF 与 Markdown。扫描 PDF、空文档、0 Chunk 文档一律明确失败并提示，不得进入发布。

### 2.5 统一数据模型与状态机

**规范表清单**（以 DB 文档为准）：

```text
Identity / Tenant : users, refresh_sessions, workspaces, workspace_members, workspace_invitations
Knowledge         : knowledge_bases, documents, document_versions
Pipeline          : ingestion_runs   (Plus: outbox_events)
RAG               : document_chunks  (含 embedding VECTOR(N)、embedding_model)
Chat              : conversations, messages, message_sources, answer_feedback
Ops               : ai_usage_events, audit_logs
```

**文档版本状态（业务）** 与 **入库运行（技术）** 分层：

```mermaid
stateDiagram-v2
    [*] --> uploaded
    uploaded --> queued
    queued --> processing: Worker 领取
    processing --> ready_for_review: 解析/切分/向量化全部成功
    processing --> failed
    queued --> failed
    failed --> queued: 有权限者重试
    ready_for_review --> published: 发布（事务内切换 is_published）
    ready_for_review --> archived: 放弃
    published --> superseded: 新版本发布
    published --> archived: 归档
    superseded --> archived
```

- `document_versions.status` 表达业务阶段；`processing` 内部的 `download / parse / normalize / chunk / embed / store` 记录在 `ingestion_runs.stage`，失败时保存 `error_code` 与脱敏的 `error_message`。
- 同一文档最多一个 `is_published = true`（部分唯一索引）。**新版本失败不得影响旧发布版本。**
- 幂等：`UNIQUE(document_version_id, chunk_index)`、确定性的 Job ID、写入用事务或 Upsert。

**回答状态：** `ANSWERED` / `INSUFFICIENT_EVIDENCE` / `NEEDS_HUMAN_REVIEW` / `FAILED`。无检索结果时不调用模型编造答案。

**检索铁律（SQL 层）：**

```sql
-- 必须同时满足：租户 + 知识库 + 已发布版本
SELECT c.id, c.content, c.page_start, c.page_end, c.heading_path,
       c.embedding <=> $1::vector AS distance
FROM document_chunks c
JOIN document_versions v ON v.id = c.document_version_id AND v.is_published
WHERE c.workspace_id = $2 AND c.knowledge_base_id = $3
ORDER BY c.embedding <=> $1::vector
LIMIT $4;
```

---

## 3. AI 时代的工作方式

### 3.1 与传统项目规划的差别

| 维度 | 传统做法 | 本规划做法 |
|---|---|---|
| 编码成本 | 实现是主要瓶颈 | 实现成本降低，**瓶颈转为：规格是否清晰、验收是否可自动判定、是否真懂系统** |
| 验证 | 功能完成即算完成 | **评测集 + 门禁测试**才算完成；AI 功能“能返回 200”不算成功 |
| 学习 | 写得多就学得多 | 区分“学习关键”与“可委托”；用“不看代码能否讲清楚”检验掌握度 |
| 风险 | 进度、技术债 | 增加：AI 生成代码的安全缺陷、幻觉依赖、模型成本失控、数据合规 |
| 文档 | 事后补 | **文档即规格**，同时是给 AI 编码助手的上下文 |

### 3.2 三档分工：自己写 / 结对审 / 委托

| 档位 | 内容 | 做法 |
|---|---|---|
| **A. 自己先写**（AI 只做事后评审） | 租户隔离与 Guard / 授权服务；事务边界（建 Workspace、接受邀请、发布切换）；入库状态机与幂等；Chunking 策略与评测脚本；检索 SQL 与索引；引用校验；Prompt 注入防护的设计 | 这些是手册要求的“可迁移底层能力”和系统可信度的根基；自己手写，再让 AI 找漏洞 |
| **B. 结对**（AI 起草，逐行审） | Drizzle schema 与 migration；NestJS 模块、DTO、Pipe；Parser；BullMQ Processor；集成测试；LLM Provider 适配器 | AI 出初稿，你逐行审并能解释每个设计选择；schema 和 migration 必须你亲自核对约束与索引 |
| **C. 委托**（验证行为即可） | CRUD 样板；OpenAPI 客户端生成；UI 组件与样式；测试数据；文档排版；脚手架脚本 | 通过行为测试和人工试用验收 |

**掌握度检验（每周复盘必答）：** 本周 A 档内容，能否在不看代码、不问 AI 的情况下，讲清楚“为什么这样设计、哪里会出错、怎么测试”？答不出的内容，下周先补，再继续新功能。

### 3.3 给 AI 编码助手的协作协议（写入仓库 `AGENTS.md`）

1. **规格先行：** 动手前读 `docs/` 中对应的业务规则编号（如 DOC-007、AI-006）和验收清单；改行为先改文档。
2. **租户硬规则：** 任何 Repository 查询必须显式带 `workspaceId`；禁止仅凭 `documentId` / `conversationId` 取数据；禁止信任请求体中的 `workspaceId`。
3. **事务硬规则：** 不得在数据库事务中调用 LLM / Embedding / 对象存储；外部副作用与事务分离。
4. **引用硬规则：** 模型输出的 `sourceIds` 必须经后端校验属于本次检索结果；不得让模型生成文件名、页码。
5. **日志硬规则：** 不记录 API Key、邀请 Token 明文、完整文档内容。
6. **小步提交：** 一个 PR 对应一个里程碑子任务；必须附测试；涉及选型写 ADR。
7. **依赖卫生：** AI 建议的第三方包，先核实其真实存在、维护状态和下载量再安装；锁定版本，避免“幻觉包名”被恶意抢注的风险。
8. **数据卫生：** 不把客户真实文档、密钥或个人信息贴给任何 AI 工具，除非已核查该服务商的数据留存与训练政策。

### 3.4 CI 质量门禁（缺一不可合并）

| 门禁 | 内容 | 来源 |
|---|---|---|
| 基础 | lint、format、typecheck、单元测试 | 手册 §10 |
| 迁移 | Drizzle migration 能在空库和最新库上应用成功 | DB §17 |
| **租户隔离套件** | Workspace A 成员无法读取 B 的 KB / Document / Chunk / Conversation，检索结果不含 B 的 Chunk | DB §19.2、领域 §16 |
| **引用伪造测试** | 模型返回不存在或不属于本次检索的 `sourceId` 时，系统丢弃，不展示伪造引用 | 领域 AI-006 |
| **Prompt 注入夹具** | 文档中含“忽略之前规则 / 读取其他租户数据”的文本，不影响权限与输出范围 | 领域 AI-009 |
| **幂等测试** | 同一 Job 重复消费不产生重复 Chunk | DB §14、指南 §14.2 |
| **版本回退测试** | v2 入库失败时 v1 仍为发布版本且可检索 | 领域 §16.5 |
| **检索评测回归** | 固定评测集上 Recall@K / MRR 不低于基线（允许小幅容差） | §3.5 |

### 3.5 评测驱动开发（Eval-driven）

- **评测集：** 30～100 个真实业务问题，每题标注期望命中的文档 / 章节与答案要点；同时包含**应当拒答**的问题与**跨租户**问题。第 2 周开始收集语料，第 3 周完成首版。
- **分层评测：**
  1. **检索层（廉价、确定性，进 CI）：** Recall@K、Precision@K、MRR。
  2. **引用层（确定性）：** Citation Validity、Citation Accuracy。
  3. **生成层（昂贵，周期性运行）：** Groundedness、Answer Relevance、No-answer Accuracy。可用模型评审，但必须人工抽样复核，**不能只靠模型自评或点赞数**。
- **参数实验：** Chunk 大小（起点 400～700 Tokens）、Overlap（起点 50～100）、Top-K（起点 5～8）、拒答阈值，全部记录在 `docs/eval-log.md`：实验假设、数据、结论、取舍。
- **成本纪律：** `ai_usage_events` 从第一个 LLM 调用起就写入；每个 Workspace 设用量上限；记录价格快照，不事后按当前价格回算。

---

## 4. 52 周路线图

### 4.1 总览

| 阶段 | 周 | 小时 | 主题 | 出口门 |
|---|---|---:|---|---|
| P0 | W1–2 | 28 | 冻结与启动 | 工程基线绿灯 |
| P1 | W3–5 | 42 | RAG 原型 + 评测 v0 | **G0** 检索基线与选型 |
| P2 | W6–13 | 112 | 多租户平台骨架（MS0–MS1） | **G1** 租户与上传链路通过 |
| P3 | W14–21 | 112 | 入库、检索、问答（MS2–MS6） | **G2** 端到端场景通过 |
| P4 | W22–26 | 70 | 可靠性、反馈、可观测、部署（MS7–MS9） | **G3** V1 Alpha |
| P5 | W27–34 | 112 | 真实试点与检索优化 | **G4** 产品方向决策 |
| P6 | W35–44 | 140 | 第二增长曲线（按 G4 选 Track） | **G5** 阶段成果 |
| P7 | W45–52 | 112 | 沉淀职业资产与下一年规划 | 年度复盘 |

> 里程碑 **MS0–MS9** 沿用实施指南的 M0–M9，改名以避免和“第 N 月”混淆。

### 4.2 各阶段详情

#### P0（W1–2）冻结与启动

- 建仓库（pnpm monorepo：`apps/api`、`apps/web`、`packages/contracts`、`docs/`、`evals/`）。
- 把四份原文整理进 `docs/`；写 `AGENTS.md`；写首批 ADR（技术栈、租户边界、Conversation 绑定、数据分层）。
- `docker compose`：PostgreSQL（含 pgvector）、Redis、MinIO；本地一键启动。
- CI：lint / format / typecheck / test。
- **语料与验证：** 收集 15～30 份真实文档（中英文都要，来自真实或贴近真实的客服场景）；联系 3～5 位潜在用户做简短访谈，验证领域文档 §20.1 的核心假设（重复问题占比、资料存放位置、是否愿意上传第三方 SaaS）。
- **出口：** `docker compose up` 可用；CI 绿灯；语料就绪；至少约好 3 次访谈。

#### P1（W3–5）RAG 原型 + 评测 v0

- 按实施指南 §19 实现：Markdown Parser → 结构感知 Chunker → Embedding（批处理）→ pgvector → 相似度检索 CLI；补一份文本型 PDF（`pdfjs-dist`）。
- 评测 v0：30 题评测集 + `Recall@K / MRR` 脚本。
- 对比实验：Chunk 大小 / Overlap / Top-K；**至少两个 Embedding 候选**（含默认 `text-embedding-3-small` 与至少一个对中文 / 多语言表现更强的模型，以评测为准）。
- W5 末尾接入最小 LLM 生成（带 `sourceIds`），验证“检索对了，回答才可能对”。
- **G0 出口门：**
  - 记录检索基线数值（本规划建议初始目标 Recall@5 ≥ 80%，**以基线实测校准，不是行业标准**）；
  - 冻结 Embedding 模型、维度、Chunk 参数起点、LLM 供应商；
  - 若检索质量远低于预期且调参无改善 → 暂停平台建设，先排查语料、Chunk 策略与 Embedding 选型。

#### P2（W6–13）多租户平台骨架（MS0–MS1，对应 DB-01～DB-04）

| 周 | 内容 |
|---|---|
| W6–7 | NestJS 骨架、Drizzle、`users` / `workspaces` / `workspace_members`；JWT + `refresh_sessions`；RBAC Guard；**建 Workspace 事务**（Workspace + Owner Membership 同事务） |
| W8 | `workspace_invitations`：Token 哈希、过期、撤销、一次性；**接受邀请事务**（行锁 + 唯一约束防并发重复） |
| W9 | `knowledge_bases`、`documents`、`document_versions`；上传：权限、大小、真实类型校验、SHA-256、不可预测 `storage_key` |
| W10–11 | BullMQ、`ingestion_runs`、状态机、确定性 Job ID；补偿重投递（定时扫描卡在 `queued` 的版本） |
| W12–13 | Web 切片 1（Next.js）：登录、Workspace 切换、知识库列表、上传与状态轮询；OpenAPI 契约生成；**租户隔离测试套件 v1 进 CI** |

**G1 出口：** 租户隔离套件通过；邀请并发与过期测试通过；上传 → `queued` 链路演示；Web 切片可用；录屏。

#### P3（W14–21）入库、检索、问答（MS2–MS6，对应 DB-05～DB-07）

| 周 | 内容 |
|---|---|
| W14–15 | Parser（Markdown AST、PDF 文本与页码）；Normalizer；扫描件 / 空文本识别并明确失败 |
| W16 | Chunker：结构感知 + Token 上限 + Overlap；保存标题路径、页码、`content_hash`；Chunk 查看页 |
| W17 | `EmbeddingsModule`：批量、并发限制、超时、退避重试、用量记录；`document_chunks` + 复合外键；**HNSW 索引前先做基准**（延迟、召回、内存、构建时间） |
| W18 | `RetrievalModule`：租户 + 知识库 + 已发布版本过滤；检索评测进 CI |
| W19–20 | `AIChatModule`：Context Builder、`LLMProvider`、结构化输出 `{answer, sourceIds, status}`、引用校验、4 种回答状态、冲突与高风险 → `NEEDS_HUMAN_REVIEW`、流式返回；注入夹具与伪造引用测试进 CI |
| W21 | Web 切片 2：问答界面、引用卡片、点击来源（**后端重新鉴权**）、发布按钮 |

**G2 出口：** 领域文档 §16.5 的四个端到端场景全部通过（退款问答、无依据、跨 Workspace、版本更新失败）；检索指标不低于 G0 基线；引用伪造 / 注入测试通过。

#### P4（W22–26）可靠性、反馈、可观测、部署（MS7–MS9，对应 DB-08）

- Worker 重试策略、死信处理、幂等测试；“新版本失败保留旧版本”测试。
- `answer_feedback` + 负面原因（`ANSWER_INCORRECT / SOURCE_IRRELEVANT / SOURCE_OUTDATED / MISSING_INFORMATION / ANSWER_UNCLEAR / OTHER`）。
- `ai_usage_events`、`audit_logs`（成员变更、角色变更、知识库与文档发布 / 归档 / 删除）。
- 可观测：结构化日志；LLM 调用记录模型、提示词版本、延迟、Token、成本、重试；健康检查。
- 部署：API 与 Worker 镜像、预发环境、备份与恢复手册、密钥管理、每 Workspace 限流与用量上限。
- 删除与保留：按 DB §18 实现“先禁用检索、再异步清理 Chunk 与对象存储”。
- 安全复查：上传限制、注入夹具、日志脱敏、依赖审计。

**G3 出口（V1 Alpha，约第 6 个月）：** 可部署；有运行手册；有 5 分钟演示；README、架构图、ADR 齐备；门禁全绿。

#### P5（W27–34）真实试点与检索优化

- 接入 1～3 个真实团队（若暂无外部客户，则用真实业务文档自用，并明确标注样本局限）。每周固定回收：负面反馈原因分布、“资料不足”问题清单、引用有效率、激活率。
- **只按证据优化**，候选清单（每项都要有“假设 → 实验 → 结论”）：
  - Hybrid Search（向量 + 全文，含中文分词方案评估）；
  - Rerank、Query Rewrite、多轮上下文预算；
  - OCR（若真实资料中扫描件占比高）、DOCX；
  - RLS 加固、Outbox、自动发布开关；
  - **知识缺口看板**：把“资料不足”和负面反馈聚合成管理员可行动的清单 —— 这是 DeskPilot 区别于通用文档问答的关键。
- 访谈补充：付费意愿、部署顾虑、数据合规要求。

**G4 出口（产品方向决策）：** 用试点数据回答下面三个问题，再选 Track：

1. 用户是否持续使用（活跃 Workspace、问答频次）？
2. 回答是否可信（引用有效率、负面反馈率、拒答质量）？
3. 用户最迫切的是更好的知识问答、客服工作流，还是移动 / Agent 场景？

#### P6（W35–44）第二增长曲线：按 G4 选一条主线

| Track | 触发条件 | 内容 | 对应手册能力 |
|---|---|---|---|
| **A 产品深化**（V2 Support Copilot） | 试点显示客服工作流是核心需求 | 工单 Inbox、AI 建议回复 + **人工审核后发送**、知识缺口驱动文档补全 | 后端深度、产品 |
| **B 移动端**（默认推荐） | 无强烈相反信号 | **iOS SwiftUI 问答客户端**：登录、选知识库、提问、流式回答、引用跳转、历史、最近会话离线缓存；用 OpenAPI 生成的模型对接，不强行共享代码 | Swift 并发、本地持久化、生命周期、权限 |
| **C Agent / MCP** | 有明确的工具场景 | 把检索暴露为受 Workspace 授权约束的**只读工具 / MCP 服务**；写操作一律人工确认；调用审计 | Tool Calling、权限、可观测 |

- **默认组合：** 主线 B（约 6 小时/周）+ C 的只读切片（约 2 小时/周）；若 G4 证据支持 A，则 A 变主线，B 缩为维护。
- 任何 Track 都必须沿用 §3.4 门禁，并新增对应的契约测试。
- Android（Kotlin / Compose）仅在 iOS 客户端稳定、且岗位 JD 抽样显示需要时启动，用最小问答客户端验证即可。

**G5 出口：** 所选 Track 的核心功能可演示；门禁全绿；更新评测集与指标。

#### P7（W45–52）沉淀职业资产与下一年规划

- 工程资产：架构图、数据模型图、OpenAPI、ADR 全集、性能与评测报告、故障复盘、本地开发 / 部署 / 恢复手册。
- 职业资产：高质量 README、可访问的演示或录屏、**2～3 篇技术文章**（建议主题：多租户 RAG 的隔离边界；让引用可验证；评测驱动的 RAG 迭代；中文检索的取舍）。
- 目标岗位研究：每月抽样 15～20 个真正愿意投递的岗位，统计语言、框架、数据库、云平台、英语和学历要求，据此修正下一年路线（手册 §7）。
- 年度复盘：五维自评（后端与数据 / Web / 移动端 / AI 工程 / 系统基础），每项附证据；写下一年的路线图。

### 4.3 时间分配（每周 14 小时，阶段主攻）

| 阶段 | 后端 / 数据库 | AI / RAG / 评测 | Web | 移动端 | 工程 / 运维 / 产品 |
|---|---:|---:|---:|---:|---:|
| P0–P1（W1–5） | 5 | 6 | 1 | 0 | 2 |
| P2（W6–13） | 7 | 1.5 | 3.5 | 0 | 2 |
| P3（W14–21） | 4 | 5 | 3 | 0 | 2 |
| P4（W22–26） | 5 | 3 | 2.5 | 0 | 3.5 |
| P5（W27–34） | 3 | 5 | 3 | 0 | 3 |
| P6（W35–44，默认 Track B+C） | 3 | 3 | 2 | 6 | 0 |
| P7（W45–52） | 0 | 0 | 0 | 4 | 10（资产、文章、复盘、JD 研究） |

> 与手册原比例（40/25/20/15）的差异是有意为之：**V1 之前不投入原生移动端**，以保证 V1 的质量门与试点按时到达；移动端在 P6 集中补上。每个阶段只设一个主要突破目标，其余方向维持最低限度（阅读官方文档、保持环境可用）。

---

## 5. 复盘节奏与度量

### 5.1 每周（30 分钟）

- 本周完成了哪个**可运行**功能？对应哪条验收清单？
- A 档内容能否不看代码、不问 AI 讲清楚？（§3.2）
- 是否补上测试、日志、失败路径？
- 评测指标本周有无变化？变化原因是什么？
- 下周最重要的一个交付是什么？

### 5.2 每月

- 是否发布了可演示版本？主项目新增了哪些用户价值？
- 哪些技术债需要偿还？哪个知识点仍只能照抄？
- 评测基线与成本曲线（Token、费用）是否正常？
- 目标岗位要求有无变化？

### 5.3 每季度：五维自评

1 分 = 只能照教程；3 分 = 能独立完成常见任务；5 分 = 能设计方案、解释权衡、处理复杂问题。每项必须附证据（代码、测试、文档、复盘）。

| 维度 | 证据示例 |
|---|---|
| 后端与数据系统 | 事务、并发、迁移、索引、部署案例 |
| Web 工程 | 复杂页面、性能、E2E 测试、发布 |
| 原生移动端 | 生命周期、离线缓存、系统 API |
| AI 工程 | 检索评测、引用有效率、拒答质量、成本控制 |
| 系统与工程基础 | 故障定位、可观测性、网络与 OS 理解 |

---

## 6. 产品验证与指标

### 6.1 验证优先级（沿用领域文档 §20，按本路线落点）

| 假设 | 验证方式 | 时间 |
|---|---|---|
| 目标客户确实是 5～30 人的 B2B SaaS 客服 / 客户成功团队 | 访谈 3～5 人 | W1–5 |
| 重复问题多、知识查找耗时 | 访谈 + 观察一次真实查找过程 | W1–5 |
| 愿意上传内部文档到第三方 SaaS | 访谈，记录具体顾虑 | W1–5，P5 复核 |
| 检索 + 引用确实改善查找效率 | 试点中的 Time-to-Answer 对比（试点前后） | P5 |
| 付费意愿与单位（Workspace / 席位 / 用量） | 试点后访谈 | P5 |

### 6.2 指标（先建基线，再设目标）

| 类别 | 指标 |
|---|---|
| 产品 | Workspace Activation、Active Workspaces、Time to Answer、No-answer Rate、Negative Feedback Rate、Knowledge Coverage |
| AI 质量 | Recall@K、Precision@K、MRR、Citation Validity / Accuracy、Groundedness、Abstention Quality |
| 工程 | 门禁通过率、入库成功率与耗时、P95 问答延迟、失败重试率 |
| 成本 | 每次问答 Token、每 Workspace 月成本、Embedding 与 LLM 成本占比 |

### 6.3 差异化投入（回应 §1.4 的“商品化”风险）

1. **知识生命周期**：版本、人工发布、归档、过期提醒。
2. **可验证引用**：后端校验、点击跳转、重新鉴权。
3. **改进闭环**：负面反馈原因 + 无答案问题 → 知识缺口看板 → 补文档 → 重新发布。
4. **中文与多语言质量**：以评测集证明，不凭感觉。

### 6.4 数据与合规提醒

- 第三方 Embedding / LLM 服务会接收文档内容与问题：上线前核查服务商的数据留存、训练使用政策，并在产品中向客户说明。
- 面向中国大陆客户时，模型服务的可用性与数据合规要求需要单独评估；本文不构成法律意见。**通过 `LLMProvider` / `EmbeddingProvider` 接口保持可替换**，切换供应商的成本才可控（切换 Embedding 模型需要整库 Re-embedding）。
- 反馈数据不直接用于模型训练；任何训练用途需另行授权（领域 FB-006）。

---

## 7. 风险登记表与削减清单

### 7.1 风险登记

| 风险 | 概率 | 影响 | 缓解 |
|---|---|---|---|
| 检索质量不达标 | 中 | 高 | P1 评测前置；G0 门；参数实验日志；必要时更换 Embedding / 调整 Chunk |
| 范围膨胀拖垮节奏 | 高 | 高 | Core / Plus / Deferred；削减清单；阶段延长而非堆需求 |
| 租户数据泄露 | 低 | 极高 | 应用层 + SQL 层过滤 + 复合外键；隔离套件进 CI；可选 RLS 加固 |
| AI 生成代码含安全缺陷 | 中 | 高 | A 档手写；门禁测试；依赖核查；安全复查 |
| 学习被 AI 替代、能力不增长 | 中 | 高 | 三档分工；每周“不看代码讲清楚”检验 |
| 模型成本失控 | 中 | 中 | 用量事件从第一天记录；Workspace 上限；评测集控制调用量 |
| 市场不存在真实需求 | 中 | 高 | P0 访谈；P5 试点；G4 决策门可转向或收缩 |
| 供应商 / 模型变更导致重建索引 | 中 | 中 | Provider 接口；保存 `embedding_model`；重建计划 |
| 向量过滤后召回偏低 | 中 | 中 | HNSW 前基准；评估 iterative scan、部分索引、分区 |
| 单人维护精力不足 | 高 | 中 | 14 小时/周是上限而非下限；保证每周至少一个可见结果 |

### 7.2 削减清单（落后时按顺序砍）

1. RLS 加固  
2. 审计查看页（保留写入）  
3. 自动发布开关、Outbox  
4. 用量 / 知识缺口看板的美化（保留数据）  
5. Hybrid Search / Rerank（用评测证明需要时再做）  
6. Web 界面打磨（保持可用即可）  
7. Android 客户端  
8. Track C

**绝对不能砍：** 租户隔离测试、引用校验、幂等与版本回退测试、评测集、运行手册。

---

## 8. 工程资产与文档集

### 8.1 仓库结构

```text
deskpilot/
├── AGENTS.md                      # 给 AI 助手与协作者的规则
├── apps/
│   ├── api/                       # NestJS（modules/ infrastructure/ workers/）
│   └── web/                       # Next.js
├── packages/contracts/            # OpenAPI 与生成的客户端类型
├── evals/                         # 评测集、脚本、基线结果
├── docs/
│   ├── 00-source-docs/            # 四份原始文档
│   ├── 01-product-requirements.md
│   ├── 02-domain-model-and-er.md
│   ├── 03-database-schema.md
│   ├── 04-api-specification.md
│   ├── 05-ai-rag-design.md
│   ├── 06-technical-architecture.md
│   ├── 07-test-plan.md
│   ├── 08-development-roadmap.md  # 即本文的落地版
│   ├── adr/                       # 架构决策记录
│   ├── eval-log.md                # 实验日志
│   └── runbook.md                 # 部署、备份、恢复
└── docker-compose.yml
```

> 01～08 的命名沿用领域文档 §22.1 的建议顺序。优先产出 `03`、`04`、`05`、`07`，其余随开发补全。

### 8.2 必写的 ADR（首批）

1. 模块化单体与 Worker 分进程
2. Workspace 作为唯一租户边界
3. 版本与发布模型（`is_published` + 部分唯一索引）
4. Embedding 模型与维度（G0 后补）
5. 引用由后端控制与回答状态机
6. Drizzle 与 Migration 策略
7. 检索策略（纯向量 → Hybrid 的演进条件）
8. 删除、归档与数据保留

---

## 9. 未来 30 天行动清单（W1–W4）

### 第 1 周：冻结与立项
- [ ] 建仓库、目录、`AGENTS.md`；把四份原文放进 `docs/00-source-docs/`
- [ ] 写前 3 篇 ADR（技术栈、租户边界、版本发布）
- [ ] `docker compose` 跑起 PostgreSQL+pgvector、Redis、MinIO
- [ ] 列出 15～30 份候选语料，联系 3～5 位潜在用户

### 第 2 周：工程基线与语料
- [ ] CI（lint / typecheck / test）绿灯
- [ ] Drizzle + 首个 migration 流程跑通
- [ ] 完成至少 1～2 次访谈；整理访谈记录
- [ ] 语料脱敏并入库到 `evals/corpus/`

### 第 3 周：RAG 原型（检索，不接 LLM）
- [ ] Markdown Parser → Chunker → Embedding → pgvector → 检索 CLI
- [ ] 写出首版评测集（≥ 30 题，含拒答题）与 `Recall@K / MRR` 脚本
- [ ] 跑出第一个基线数值并记录到 `docs/eval-log.md`

### 第 4 周：对比实验
- [ ] 对比 Chunk 大小 / Overlap / Top-K
- [ ] 对比至少两个 Embedding 候选（含中文表现）
- [ ] 补文本型 PDF 解析与页码
- [ ] 记录每组实验的假设、数据、结论

### 第 5 周起：G0
- [ ] 接入最小 LLM 生成与 `sourceIds`
- [ ] 冻结 Embedding 模型、维度、Chunk 起点参数、LLM 供应商
- [ ] 评估 G0 结论，决定进入 P2 还是继续排查检索

---

## 10. 十条最终原则

1. **先证明检索可行，再建设平台。** 评测集在第 3 周就存在。
2. **一个长期产品。** DeskPilot 承载全部积累，不再另起炉灶。
3. **权限由后端判定，引用由后端控制。** 模型永远不是授权者。
4. **规格即上下文。** 文档同时服务于人和 AI 助手。
5. **核心机制自己写，样板交给 AI。** 能讲清楚才算掌握。
6. **验收靠门禁，不靠感觉。** 隔离、引用、幂等、回退、评测，全部自动化。
7. **阶段主攻，决策门取舍。** 用试点证据选择下一条增长曲线。
8. **差异化来自知识闭环与中文质量**，而不是又一个“上传文档聊天”。
9. **成本与数据合规从第一天可观测。**
10. **成果可展示：** 代码、测试、评测、文档、演示、文章共同构成职业资产。

---

## 附录 A：需要你拍板的待确认项

| # | 问题 | 本文默认 | 最晚确认时间 |
|---|---|---|---|
| 1 | 是否接受“MemoFlow 并入 DeskPilot、移动端后置” | 接受 | W1 |
| 2 | 首批目标客户是否仍为 B2B SaaS 客服团队 | 是（待访谈验证） | W5 |
| 3 | 能否获得真实文档与问题做评测 | 需要至少 15 份文档、30 个问题 | W2 |
| 4 | Embedding / LLM 供应商及数据合规边界 | G0 评测后决定 | W5 |
| 5 | 每周 14 小时是否稳定可用 | 是（否则整体顺延，不压缩质量门） | W1 |
| 6 | V1 是否需要多语言（中 / 英 / 日） | 中英优先 | W3 |
| 7 | 部署环境（云厂商 / 自托管） | 预发前确定 | W20 |

## 附录 B：源文档章节索引

| 主题 | 去哪里看细节 |
|---|---|
| 个人定位、技术边界、复盘机制 | 技术根据地手册 §1、§6、§8 |
| 规则编号与权限矩阵 | 领域文档 §4、§7、§8.4、§10.3 |
| 验收场景与异常边界 | 领域文档 §16、§19 |
| 表结构、约束、索引 | 数据库文档 §6–§12 |
| 事务与一致性、删除策略 | 数据库文档 §14、§18 |
| RAG 各环节原理、原型任务 | 实施指南 §5–§11、§19 |
| 安全与测试清单 | 实施指南 §18；数据库文档 §19 |
