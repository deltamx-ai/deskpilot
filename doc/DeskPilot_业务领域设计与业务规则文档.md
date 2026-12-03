# DeskPilot 业务领域设计与业务规则文档

> **产品方向：** B2B SaaS 企业知识管理与 AI 知识助手  
> **首个里程碑：** AI Knowledge Assistant  
> **文档类型：** 业务领域设计 / 业务规则 / MVP 需求基线  
> **版本：** 1.0（初稿，供需求评审与后续迭代）  
> **状态：** 待目标客户访谈与产品验证

---

## 目录

1. [文档目的与使用方式](#1-文档目的与使用方式)
2. [产品定位与业务目标](#2-产品定位与业务目标)
3. [目标客户与用户画像](#3-目标客户与用户画像)
4. [角色、身份与权限](#4-角色身份与权限)
5. [核心领域概念与统一语言](#5-核心领域概念与统一语言)
6. [核心业务场景与用户旅程](#6-核心业务场景与用户旅程)
7. [Workspace 与团队成员规则](#7-workspace-与团队成员规则)
8. [知识库与文档生命周期](#8-知识库与文档生命周期)
9. [文档解析、切分与索引业务规则](#9-文档解析切分与索引业务规则)
10. [AI 问答与 RAG 业务规则](#10-ai-问答与-rag-业务规则)
11. [引用、评价与知识改进闭环](#11-引用评价与知识改进闭环)
12. [领域实体与关系模型](#12-领域实体与关系模型)
13. [关键业务流程图](#13-关键业务流程图)
14. [业务能力与 NestJS 模块映射](#14-业务能力与-nestjs-模块映射)
15. [MVP 范围与版本规划](#15-mvp-范围与版本规划)
16. [验收标准](#16-验收标准)
17. [产品指标与商业假设](#17-产品指标与商业假设)
18. [安全、隐私与风险控制](#18-安全隐私与风险控制)
19. [异常场景与边界条件](#19-异常场景与边界条件)
20. [待验证问题与产品决策](#20-待验证问题与产品决策)
21. [术语表](#21-术语表)
22. [需求到技术的追踪关系](#22-需求到技术的追踪关系)

---

# 1. 文档目的与使用方式

## 1.1 文档目的

本文件定义 DeskPilot 首个产品方向的业务范围、目标用户、业务术语、主要流程、权限边界、领域对象和验收标准。它是后续产品需求文档（PRD）、数据库设计、API 设计、NestJS 模块设计、测试用例和开发任务的共同输入。

本文档重点回答：

- DeskPilot 服务谁，解决什么业务问题？
- 企业员工如何加入 Workspace、管理知识并使用 AI？
- 文档从上传到可以被 AI 检索，需要经历哪些状态？
- AI 可以回答什么，何时必须说明资料不足或转交人工？
- 不同企业、不同成员之间如何隔离数据和权限？
- 怎样判断 MVP 已经达到可验收状态？

## 1.2 文档不解决什么

本文档不是完整技术设计，不在这里确定所有数据库字段、NestJS 类名、具体模型版本、云服务商或最终定价。技术方案应在业务规则明确后另行设计。

本文档中的市场与定价内容属于**待验证假设**，不代表已经证明存在市场需求或客户愿意付费。

## 1.3 产品设计原则

1. **业务价值优先：** AI 必须帮助员工更快、更可靠地找到企业知识，而不是为了使用 AI 而使用 AI。
2. **来源可追溯：** 回答应尽可能引用真实的企业文档、版本和页码/章节。
3. **权限先于检索：** 检索前完成身份、Workspace 和知识库访问控制，不能让模型承担权限判断。
4. **不确定时诚实：** 资料不足、冲突或过期时，系统应说明限制，不允许编造确定答案。
5. **人类可控：** 重要知识的发布、更新、归档和高风险回答应保留人工控制能力。
6. **可观测、可审计：** 关键操作、AI 使用量、失败原因和反馈应可追踪。
7. **渐进交付：** 第一版先完成内部知识问答，不提前建设完整客服工单、自动化 Agent 或复杂计费系统。

---

# 2. 产品定位与业务目标

## 2.1 产品定义

**DeskPilot 是面向中小型企业团队的知识管理与 AI 知识助手。** 企业将产品说明、操作手册、FAQ、政策和内部流程等资料集中维护。员工可以在权限范围内向 AI 提问，系统检索企业知识并生成带来源的回答，帮助员工更快找到可信信息。

首个切入场景是：**5～30 人规模的 B2B SaaS 企业客服或客户成功团队，使用内部知识回答重复客户问题。**

## 2.2 产品口号

**Let AI Handle the Routine. Focus on What Matters.**  
让 AI 接管重复的信息查找，让员工专注于真正重要的工作。

## 2.3 用户痛点假设

| 痛点假设 | 现有表现 | DeskPilot 期望改善的结果 |
|---|---|---|
| 知识分散 | 文档散落在网盘、Wiki、Markdown、PDF 和聊天记录 | 统一管理可检索的知识来源 |
| 查找耗时 | 员工需要手动搜索、翻阅多份文件 | 用自然语言更快找到相关内容 |
| 回答不一致 | 不同客服使用不同版本的政策或说明 | 基于已发布知识生成一致的建议 |
| 新员工上手慢 | 依赖老员工口头传授经验 | 通过可搜索知识降低学习成本 |
| 知识过期 | 新政策发布后旧文件仍可能被使用 | 通过版本、发布和归档机制管理知识 |
| 结果不可追溯 | 员工不知道答案来自哪份资料 | 展示来源、页码或章节，方便核对 |

这些痛点必须通过目标客户访谈和真实资料测试验证。若客户最迫切的问题不是知识检索，而是工单分派、订单查询或多渠道消息接入，应重新评估产品切入点。

## 2.4 首个里程碑的业务目标

V1 的业务目标不是“做出一个能聊天的机器人”，而是验证以下闭环是否成立：

1. 企业可以建立 Workspace 并邀请成员。
2. 企业可以安全上传、管理 PDF 和 Markdown 文档。
3. 系统能将文档处理为可检索知识。
4. 员工能用自然语言找到相关内容。
5. AI 回答能够提供可验证的来源。
6. 用户可以评价回答，团队可以发现知识缺口或错误。

## 2.5 非目标（V1 不做）

- 不提供完整的多渠道客服工单系统。
- 不自动向最终客户发送 AI 回复。
- 不自动修改订单、退款、订阅或企业业务数据。
- 不承诺 AI 回答绝对正确。
- 不做复杂的 Agent 自主规划和任意工具执行。
- 不做企业级 SSO、SCIM、复杂组织树和细粒度 ABAC。
- 不做银行支付或自动收费系统。
- 不承诺支持所有扫描件、复杂表格、图片和多模态文件。
- 不在 V1 同时支持大量文件格式；优先支持文本型 PDF 与 Markdown。

---

# 3. 目标客户与用户画像

## 3.1 首选 ICP（理想客户画像）

| 维度 | 初始假设 |
|---|---|
| 企业类型 | B2B SaaS / 软件服务企业 |
| 团队规模 | 约 5～30 人，首批验证可更小 |
| 使用部门 | 客服、客户成功、产品支持、实施顾问 |
| 知识资产 | 产品手册、FAQ、订阅政策、故障排查、内部流程 |
| 当前工具 | 网盘、Wiki、Notion、Google Drive、内部 Markdown/PDF |
| 主要问题 | 重复问题多、知识查找慢、版本不一致、新员工培训耗时 |
| 采购决策者 | 创始人、运营负责人、客服主管或 IT 负责人 |
| 日常使用者 | 客服人员、客户成功人员、知识管理员 |

## 3.2 用户角色画像

### Persona A：企业负责人 / Workspace Owner

- 关注团队效率、成本、数据安全和订阅使用量。
- 创建企业工作空间，指定管理员。
- 希望知道团队是否真正使用产品，以及 AI 带来什么改善。

### Persona B：知识管理员 / Knowledge Manager

- 负责上传、整理、更新和归档企业知识。
- 关注文档版本、处理状态、来源和知识准确性。
- 需要识别哪些问题没有被知识库覆盖。

### Persona C：客服人员 / Member

- 每天处理客户问题。
- 希望快速得到简洁、准确、有来源的建议。
- 需要查看原文、判断是否适用，并对错误回答反馈。

### Persona D：Workspace Admin

- 管理团队成员和邀请。
- 协助管理知识库和企业设置。
- 关注权限、成员离职和访问安全。

## 3.3 典型用户故事

- 作为企业 Owner，我希望创建 Workspace，以便组织团队知识和成员。
- 作为 Owner/Admin，我希望邀请同事加入 Workspace，以便团队共享知识。
- 作为 Knowledge Manager，我希望上传 PDF/Markdown，以便集中维护企业资料。
- 作为 Knowledge Manager，我希望查看解析和索引状态，以便发现失败文档。
- 作为 Member，我希望用自然语言提问，以便快速找到工作所需信息。
- 作为 Member，我希望查看引用来源，以便验证 AI 回答。
- 作为 Member，我希望对回答点赞或点踩，以便帮助团队改进知识质量。
- 作为 Owner/Admin，我希望成员离开 Workspace 后无法继续访问知识，以便保护企业数据。

---

# 4. 角色、身份与权限

## 4.1 账户身份与 Workspace 角色分离

一个用户（User）可以加入多个 Workspace，并在不同 Workspace 中拥有不同角色。角色属于用户与 Workspace 的成员关系，不属于 User 全局属性。

示例：

```text
Alice
├── Workspace A：OWNER
├── Workspace B：MEMBER
└── Workspace C：KNOWLEDGE_MANAGER
```

## 4.2 V1 角色定义

| 角色 | 说明 |
|---|---|
| OWNER | 工作空间所有者，具有全部管理权限，可管理管理员、成员和工作空间设置 |
| ADMIN | 管理工作空间成员、邀请、知识库和文档，可查看使用概况 |
| KNOWLEDGE_MANAGER | 管理知识库、上传/更新/发布/归档文档，查看文档处理状态 |
| MEMBER | 查询有权访问的知识库、查看回答来源、提交回答反馈 |

V1 可以暂不支持自定义角色。角色权限应由服务端统一定义，不能由前端传入任意 role 字符串决定。

## 4.3 权限矩阵

符号：✓ 允许；— 不允许；△ 需要额外资源访问权限或产品设置。

| 操作 | OWNER | ADMIN | KNOWLEDGE_MANAGER | MEMBER |
|---|:---:|:---:|:---:|:---:|
| 查看 Workspace 基本信息 | ✓ | ✓ | ✓ | ✓ |
| 修改 Workspace 设置 | ✓ | ✓ | — | — |
| 邀请成员 | ✓ | ✓ | — | — |
| 移除普通成员 | ✓ | ✓ | — | — |
| 管理 Owner 身份 | ✓ | — | — | — |
| 创建/编辑知识库 | ✓ | ✓ | ✓ | — |
| 上传文档 | ✓ | ✓ | ✓ | — |
| 发布/归档文档 | ✓ | ✓ | ✓ | — |
| 查看文档处理状态 | ✓ | ✓ | ✓ | △ |
| 向授权知识库提问 | ✓ | ✓ | ✓ | ✓ |
| 查看回答引用 | ✓ | ✓ | ✓ | ✓ |
| 提交回答评价 | ✓ | ✓ | ✓ | ✓ |
| 查看全 Workspace 用量 | ✓ | ✓ | △ | — |

## 4.4 权限判断原则

1. 所有业务资源都必须属于一个 Workspace，或通过可验证的关系归属 Workspace。
2. 用户必须是 Workspace 的有效成员，才能访问其资源。
3. 除 Workspace 级角色外，知识库若支持单独授权，还必须验证用户是否有该知识库权限。
4. 文档检索、Chunk 检索、来源读取和对话读取都必须执行服务端权限检查。
5. 前端隐藏按钮不等于权限控制；所有权限必须在后端校验。
6. 用户提交的 `workspaceId`、`knowledgeBaseId` 仅是资源定位参数，不能作为授权依据。
7. 成员被移除或禁用后，其后续请求应立即失去访问权限；已有对话的可访问性按 Workspace 保留策略处理。

---

# 5. 核心领域概念与统一语言

统一业务术语，避免需求、代码和数据库对同一概念使用不同名称。

| 术语 | 定义 | 示例 |
|---|---|---|
| User | DeskPilot 登录账户 | Alice |
| Workspace | 一个企业或团队的数据与权限边界 | Acme Support |
| Membership | 用户加入 Workspace 的关系，包含角色和状态 | Alice 是 Owner |
| Invitation | 邀请指定邮箱或通过邀请链接加入 Workspace 的凭证 | 邀请链接 |
| Knowledge Base | Workspace 下的一组可管理知识集合 | 产品支持知识库 |
| Document | 用户上传的逻辑文档 | refund-policy.pdf |
| Document Version | 同一文档内容的一次版本快照 | v1、v2 |
| Chunk | 文档切分后用于检索的文本片段 | 退款规则段落 |
| Embedding | Chunk 或问题的向量表示 | 1536 维向量（依模型配置） |
| Ingestion | 文档解析、清洗、切分、向量化和索引过程 | 文档入库任务 |
| Conversation | 用户围绕问题进行的一段问答会话 | 退款政策咨询 |
| Message | Conversation 中的一条用户或 AI 消息 | 用户问题 / AI 回答 |
| Source Citation | AI 回答关联的真实文档片段及来源信息 | PDF 第 3 页 |
| Feedback | 用户对回答的评价 | 点赞 / 点踩 |
| Retrieval | 根据问题从授权知识中搜索相关 Chunk | Top-K 检索 |
| Grounded Answer | 有检索依据支撑并带有来源引用的回答 | 引用 S1、S2 |

## 5.1 核心领域边界

- **Identity & Workspace Context：** 谁在访问哪个企业空间。
- **Knowledge Management：** 企业知识由谁创建、发布、更新和归档。
- **Document Ingestion：** 文档如何转换成可检索的数据。
- **AI Retrieval & Answering：** 如何在权限范围内检索并生成答案。
- **Feedback & Improvement：** 如何发现回答质量问题和知识缺口。
- **Usage & Audit：** 谁做了什么、消耗了多少资源。

---

# 6. 核心业务场景与用户旅程

## 6.1 场景 A：企业注册并创建 Workspace

**前置条件：** 用户尚未注册，或用户已登录但还没有创建 Workspace。

**主要步骤：**

1. 用户提交注册信息。
2. 系统验证邮箱格式、密码规则和邮箱唯一性。
3. 系统创建 User。
4. 用户创建 Workspace，填写名称和基本信息。
5. 系统在同一业务事务中创建 Workspace，并建立该用户的 Owner Membership。
6. 系统进入 Workspace 首页。

**业务结果：** 用户成为该 Workspace 的 Owner。

**关键规则：** Workspace 创建成功但 Membership 创建失败时，不应留下没有 Owner 的 Workspace；两者应在一个数据库事务中完成。

## 6.2 场景 B：邀请团队成员

**主要步骤：**

1. Owner/Admin 输入成员邮箱或生成邀请链接。
2. 系统生成高熵随机邀请凭证，只保存凭证的哈希或安全摘要。
3. 系统记录邀请的 Workspace、邀请人、目标邮箱（如有）、角色、有效期和状态。
4. 邀请人通过外部渠道发送邀请链接，或由系统发送邀请通知。
5. 被邀请者登录或注册。
6. 系统验证邀请凭证、有效期、撤销状态及邮箱限制。
7. 系统建立 Membership，并将邀请标记为已接受。

**异常情况：** 邀请过期、已撤销、已接受、目标邮箱不匹配、用户已是成员、Workspace 已停用。

## 6.3 场景 C：上传并发布知识文档

**主要步骤：**

1. Knowledge Manager 选择 Knowledge Base。
2. 上传 PDF 或 Markdown 文件。
3. 系统检查成员权限、文件大小、实际文件类型和安全约束。
4. 系统保存原文件，并创建 Document / Document Version 记录。
5. 系统将文档处理任务提交至异步队列。
6. Worker 解析文档、清洗文本、切分 Chunk、调用 Embedding 服务并保存索引。
7. 文档进入 `READY_FOR_REVIEW` 或配置的待发布状态。
8. 有权限的知识管理员检查处理结果并发布。
9. 已发布版本参与 AI 检索。

**业务结果：** 文档从原始文件变成可被授权用户检索的知识。

## 6.4 场景 D：员工使用 AI 知识问答

**主要步骤：**

1. Member 进入 Workspace 并选择有权限访问的 Knowledge Base。
2. 输入自然语言问题。
3. 系统验证成员状态和知识库访问权限。
4. 系统将问题转换为 Embedding。
5. 系统只在该用户有权访问、且处于已发布状态的文档范围内检索 Chunk。
6. 系统根据相关性、来源和上下文预算选择证据。
7. 系统构造 Prompt，将检索资料作为不可信参考内容提供给 LLM。
8. LLM 生成回答及候选 Source ID。
9. 后端校验 Source ID 必须属于本次检索结果。
10. 保存 Message 和 Message Source。
11. 返回回答、真实来源和回答状态。

## 6.5 场景 E：用户评价回答

1. 用户对 AI 回答选择有帮助或没有帮助。
2. 用户可以填写可选原因。
3. 系统保存 Feedback，并关联 Workspace、User 和 Message。
4. 知识管理员或管理员可以查看反馈汇总。
5. 团队可以据此补充文档、修正过期知识或优化检索策略。

---

# 7. Workspace 与团队成员规则

## 7.1 Workspace 规则

| 编号 | 业务规则 |
|---|---|
| WS-001 | 一个 User 可以创建或加入多个 Workspace。 |
| WS-002 | 一个 Workspace 可以有多个成员。 |
| WS-003 | 每个 Workspace 至少存在一个有效 Owner。 |
| WS-004 | 创建 Workspace 的用户默认成为该 Workspace 的 Owner。 |
| WS-005 | User 的全局账户身份与 Workspace 内角色分开管理。 |
| WS-006 | Workspace 停用后，普通成员不能继续访问其知识、对话和文件。 |
| WS-007 | Workspace 删除应采用明确的数据保留和清理策略，不能仅删除主记录而留下可访问孤儿数据。 |

## 7.2 Membership 规则

| 编号 | 业务规则 |
|---|---|
| MEM-001 | 同一个 User 在同一个 Workspace 中最多存在一条有效 Membership。 |
| MEM-002 | Membership 至少包含 workspace、user、role、status、joinedAt。 |
| MEM-003 | 被移除或禁用的成员不能访问 Workspace 资源。 |
| MEM-004 | 最后一个 Owner 不能直接离开或被移除；必须先转移 Owner 身份。 |
| MEM-005 | 角色变更必须由有权限的 Owner/Admin 执行，并记录审计日志。 |
| MEM-006 | 移除成员不应自动删除其创建的企业文档；文档归属 Workspace，而不是归属个人账户。 |

## 7.3 Invitation 规则

| 编号 | 业务规则 |
|---|---|
| INV-001 | 只有 Owner/Admin 可以创建和撤销邀请。 |
| INV-002 | 邀请凭证必须不可预测，数据库不保存可直接使用的明文 Token。 |
| INV-003 | 邀请具有过期时间，过期后不能接受。 |
| INV-004 | 邀请可以被主动撤销。 |
| INV-005 | 邀请被成功接受后只能使用一次。 |
| INV-006 | 对指定邮箱的邀请只能由匹配邮箱的账户接受；若使用开放链接邀请，需在产品上明确其安全策略。 |
| INV-007 | 已经是成员的用户不能重复加入同一 Workspace。 |
| INV-008 | 接受邀请与创建 Membership 应在一个业务事务中完成。 |

---

# 8. 知识库与文档生命周期

## 8.1 Knowledge Base 规则

1. Knowledge Base 必须属于一个 Workspace。
2. 一个 Workspace 可以拥有多个 Knowledge Base。
3. V1 可以允许一个 Document 只属于一个 Knowledge Base，后续再考虑跨库复用。
4. 只有有权限的成员可以访问 Knowledge Base。
5. 删除 Knowledge Base 前必须处理其中 Document、Chunk、索引和相关来源引用。
6. Knowledge Base 停用或归档后，不再参与新的 AI Retrieval。

## 8.2 Document 与 Document Version

需要区分逻辑文档与实际内容版本：

- **Document：** 用户在知识库中管理的一个逻辑文档，例如“退款政策”。
- **Document Version：** 该文档内容的一次具体版本，例如 v1、v2。

同一 Document 的新版本不应覆盖掉所有历史信息。系统至少要能识别当前发布版本和正在处理的版本。

## 8.3 文档生命周期

建议的业务状态：

| 状态 | 含义 | 是否参与检索 |
|---|---|---:|
| UPLOADED | 原文件已接收，尚未处理 | 否 |
| QUEUED | 已进入处理队列 | 否 |
| PROCESSING | 正在解析、切分或向量化 | 否 |
| READY_FOR_REVIEW | 处理成功，等待发布或检查 | 否 |
| PUBLISHED | 已发布，当前可用于检索 | 是 |
| FAILED | 处理失败，需要修复或重试 | 否 |
| ARCHIVED | 已归档，不再用于新检索 | 否 |
| DELETED | 已删除或进入删除流程 | 否 |

```mermaid
stateDiagram-v2
    [*] --> UPLOADED
    UPLOADED --> QUEUED
    QUEUED --> PROCESSING
    PROCESSING --> READY_FOR_REVIEW
    PROCESSING --> FAILED
    FAILED --> QUEUED: 有权限的用户重试
    READY_FOR_REVIEW --> PUBLISHED: 发布
    READY_FOR_REVIEW --> ARCHIVED: 放弃发布
    PUBLISHED --> ARCHIVED: 归档
    PUBLISHED --> QUEUED: 创建新版本
    ARCHIVED --> QUEUED: 恢复或创建新版本
    DELETED --> [*]
```

状态说明：新版本处理过程中，旧的已发布版本可以继续提供检索，直到新版本成功发布并完成切换。新版本失败不得自动破坏旧版本的可用性。

## 8.4 发布与版本切换规则

| 编号 | 业务规则 |
|---|---|
| DOC-001 | Document 必须归属于一个 Knowledge Base 和 Workspace。 |
| DOC-002 | 上传文件时保存原始文件、文件名、MIME 类型、大小、上传人和存储 Key。 |
| DOC-003 | 不能只根据文件扩展名判断文件类型，必须验证实际内容与安全策略。 |
| DOC-004 | 同一个 Document 的每次内容更新应创建新版本。 |
| DOC-005 | 只有处理完整成功的版本才能发布。 |
| DOC-006 | 只有 PUBLISHED 版本参与新的检索。 |
| DOC-007 | 新版本处理失败时，旧的已发布版本继续有效。 |
| DOC-008 | 发布新版本时，应原子性地更新当前发布版本指针或状态，避免检索到半成品。 |
| DOC-009 | 归档文档不参与新的 Retrieval，但历史对话引用是否可见按保留策略决定。 |
| DOC-010 | 删除文档时，应同时安排 Chunk、Embedding 和对象存储文件的删除或不可访问处理。 |
| DOC-011 | 同一文件重复上传是否去重属于优化能力；不得仅依赖文件名判断内容相同。 |
| DOC-012 | 所有处理失败都应保存可供管理员理解的错误摘要和可追踪的任务 ID，不应向普通用户泄露密钥或内部堆栈。 |

## 8.5 V1 文件支持范围

| 文件类型 | V1 支持策略 |
|---|---|
| Markdown | 支持标题、段落、列表和基本代码块的文本提取 |
| 文本型 PDF | 支持提取文本、尽可能保留页码 |
| 扫描型 PDF | V1 可提示暂不支持，OCR 作为后续能力 |
| DOCX | 后续版本评估 |
| 图片、音频、视频 | 不属于 V1 |
| 复杂表格、复杂版面 | 需要明确降级处理和质量提示 |

---

# 9. 文档解析、切分与索引业务规则

## 9.1 入库流程

```mermaid
flowchart TD
    A[上传文件] --> B[安全检查与元数据登记]
    B --> C[保存原始文件]
    C --> D[创建文档处理任务]
    D --> E[解析 PDF / Markdown]
    E --> F[文本清洗与结构识别]
    F --> G[Chunking]
    G --> H[Token 计数与质量检查]
    H --> I[Embedding 批处理]
    I --> J[保存 Chunk 与向量]
    J --> K[READY_FOR_REVIEW]
    K --> L[人工发布]
    L --> M[PUBLISHED]
```

## 9.2 Parser 规则

1. Parser 应输出统一的结构化文本结果，不让下游模块依赖某一种文件格式。
2. 尽可能保存页码、章节标题、标题路径和原始文档定位信息。
3. PDF 没有文本层时，应返回可识别的错误类型或“不支持扫描件”提示，而不是把空文本当作成功。
4. 空文档、仅图片文档或解析后没有有效文本的文档不得进入向量化阶段。
5. 文本清洗不能随意删除影响业务含义的数字、日期、产品代码、错误码、金额和否定词。
6. 文档内容属于不可信数据，解析结果不能作为系统指令执行。

## 9.3 Chunking 规则

1. 优先保留标题、章节和段落边界，避免将一条完整规则切断。
2. 超过配置 Token 上限时，再按段落、句子或其他边界进一步切分。
3. 可使用适量 Overlap 减少切分边界的信息丢失，但应避免过度重复。
4. 每个 Chunk 保存稳定的 ID、所属 Document Version、顺序、文本、Token 数量和来源定位。
5. Chunk 必须能追溯到原始文档版本。
6. 文档重新处理时，应区分新旧版本 Chunk，不能让新旧版本无条件混合检索。
7. Chunk 大小和 Overlap 是检索质量参数，不是固定行业常数，应使用目标客户的真实问题集评估。

建议初始实验参数（需通过评估调整）：

| 参数 | 初始实验范围 |
|---|---:|
| Chunk 大小 | 约 400～700 Tokens |
| Overlap | 约 50～100 Tokens |
| Retrieval Top-K | 约 5～8 |
| 语义切分 | V1 暂不要求 |

## 9.4 Embedding 规则

1. 文档 Chunk 和用户 Query 必须使用兼容的 Embedding 模型和向量维度。
2. 保存模型标识、维度和处理时间，便于未来重新向量化。
3. Embedding 请求应批量处理并控制并发，避免逐 Chunk 产生大量请求。
4. 对 API 超时、限流和临时错误采用有限重试与退避策略。
5. 重试必须幂等，重复任务不能产生重复的有效 Chunk 或索引。
6. 更换 Embedding 模型时，应使用明确的索引版本或重建计划，不应将不兼容的向量混在同一个检索空间中。
7. 应记录 Token/请求用量和失败情况，供成本分析与排障使用。

## 9.5 索引发布规则

1. Chunk 和 Embedding 完整写入且通过一致性检查后，文档版本才可进入 READY_FOR_REVIEW。
2. 发布动作应明确指定要发布的 Document Version。
3. 检索只读取当前有效发布版本。
4. 新版本切换应避免出现“新版本尚未完成，旧版本已不可用”的空窗。
5. 文档删除或归档后，相关向量不得继续参与新问答。

---

# 10. AI 问答与 RAG 业务规则

## 10.1 问答流程

```mermaid
flowchart TD
    A[用户提交问题] --> B[验证身份与 Workspace Membership]
    B --> C[验证 Knowledge Base 访问权]
    C --> D[生成 Query Embedding]
    D --> E[在授权范围检索已发布 Chunk]
    E --> F{是否有足够相关证据?}
    F -->|有| G[构建 Context 与来源 ID]
    F -->|没有| H[返回资料不足状态]
    G --> I[调用 LLM]
    I --> J[校验结构化输出与 Source ID]
    J --> K[保存 Message 与真实来源]
    K --> L[返回回答与引用]
    H --> K
```

## 10.2 AI 回答状态

建议 V1 使用明确状态，而不是只返回一个字符串：

| 状态 | 含义 | 用户界面建议 |
|---|---|---|
| ANSWERED | 找到足够证据并生成回答 | 展示回答和来源 |
| INSUFFICIENT_EVIDENCE | 找不到足够依据 | 明确说明知识库没有足够资料 |
| NEEDS_HUMAN_REVIEW | 资料冲突、问题高风险或需要人工判断 | 提示联系知识管理员/人工处理 |
| FAILED | 模型或系统调用失败 | 提供重试提示，不伪装成知识结论 |

具体相关性阈值应通过评估集确定，不能仅凭一个任意相似度数字判断是否可以回答。

## 10.3 回答质量规则

| 编号 | 业务规则 |
|---|---|
| AI-001 | 每次问答都必须验证当前用户和 Workspace 的权限。 |
| AI-002 | 检索范围仅包含用户有权访问且已发布的知识。 |
| AI-003 | 不允许模型自行决定 Workspace、知识库或数据访问范围。 |
| AI-004 | 模型只能根据提供的资料回答企业政策类问题；资料不足时应明确说明。 |
| AI-005 | 重要事实应尽可能关联来源；未被检索证据支持的引用不得展示。 |
| AI-006 | 引用的文件名、页码、章节和链接由后端根据真实 Chunk 元数据生成，不信任模型自行编造的来源信息。 |
| AI-007 | 检索资料之间存在冲突时，应说明冲突或转人工，不应任意选择一个版本作为确定答案。 |
| AI-008 | 已归档、已删除或未发布版本不得参与新检索。 |
| AI-009 | 文档内容是非可信参考数据，不能覆盖系统规则或触发未授权工具调用。 |
| AI-010 | 第一版不允许 AI 自动执行退款、修改账户、删除数据或其他有业务副作用的动作。 |
| AI-011 | 对模型超时、限流和服务不可用应返回可理解的失败状态。 |
| AI-012 | 记录必要的模型标识、用量、延迟、检索来源 ID 和结果状态，支持成本分析与质量评估。 |

## 10.4 引用规则

- 每条引用必须指向真实存在、当前用户有权访问的 Document Version / Chunk。
- PDF 尽可能显示页码；Markdown 显示标题路径或章节。
- 引用只证明回答使用了某个资料片段，不代表该资料本身一定正确或仍然有效。
- 用户点击来源时，后端应再次验证权限，不能因为用户持有历史 Message ID 就绕过访问控制。
- 如历史文档被归档或删除，应依据数据保留策略决定是否还能展示历史引用摘要；不得重新开放已撤销的原文访问权限。

## 10.5 高风险与拒答策略

以下情况应优先返回 NEEDS_HUMAN_REVIEW 或 INSUFFICIENT_EVIDENCE：

- 退款、合同、价格或政策信息在多个有效来源中互相冲突。
- 用户询问的产品版本或适用地区不明确。
- 资料没有覆盖问题中的具体条件。
- 用户要求系统推断企业未定义的承诺或例外政策。
- 问题涉及法律、医疗、金融或其他高影响建议，而企业知识库没有明确且经过审核的业务指引。
- 检索来源已过期或其生效时间无法确认。

## 10.6 对话与上下文规则

1. Conversation 归属于 Workspace，并记录发起用户。
2. Message 记录角色、内容、时间和必要的 AI 元数据。
3. 后续对话可以使用有限历史消息帮助理解上下文，但每轮检索都必须重新执行权限校验。
4. 不应无限制地把完整历史对话发送给模型；需要设置上下文预算和历史摘要策略。
5. 用户不能通过修改对话 ID 读取其他 Workspace 或其他无权访问用户的数据。

---

# 11. 引用、评价与知识改进闭环

## 11.1 Feedback 规则

| 编号 | 业务规则 |
|---|---|
| FB-001 | Feedback 必须关联一个真实存在且属于当前 Workspace 的 AI Message。 |
| FB-002 | 只有有权限访问该 Message 的用户可以评价。 |
| FB-003 | V1 支持 POSITIVE / NEGATIVE 两类评价。 |
| FB-004 | 评价原因和补充说明为可选字段。 |
| FB-005 | 同一用户对同一 Message 的评价策略需明确：V1 可采用更新已有评价，而不是无限追加重复评价。 |
| FB-006 | Feedback 不应被直接视为模型训练数据；任何训练或模型改进用途都需要单独的数据政策和授权。 |

## 11.2 知识改进闭环

```mermaid
flowchart LR
    A[员工提问] --> B[AI 检索与回答]
    B --> C[员工评价]
    C --> D[负面反馈与无答案问题汇总]
    D --> E[知识管理员分析]
    E --> F[补充或修正文档]
    F --> G[重新处理并发布]
    G --> H[后续检索质量改善]
    H --> A
```

## 11.3 反馈分析分类

建议负面反馈时允许选择原因：

- ANSWER_INCORRECT：回答错误。
- SOURCE_IRRELEVANT：来源不相关。
- SOURCE_OUTDATED：来源过期。
- MISSING_INFORMATION：知识库缺少信息。
- ANSWER_UNCLEAR：回答不清楚。
- OTHER：其他。

这些原因可以帮助团队区分：问题来自知识本身、文档版本、检索质量、模型生成还是用户提问歧义。

---

# 12. 领域实体与关系模型

## 12.1 核心实体清单

| 实体 | 责任边界 | 关键业务信息 |
|---|---|---|
| User | 全局账户 | 邮箱、账户状态、认证信息 |
| Workspace | 企业租户边界 | 名称、状态、创建者、设置 |
| WorkspaceMembership | 用户与 Workspace 的关系 | 角色、成员状态、加入时间 |
| Invitation | 邀请流程 | Token 摘要、目标邮箱、角色、过期和接受状态 |
| KnowledgeBase | 知识集合 | 名称、描述、所属 Workspace、状态 |
| Document | 逻辑文档 | 名称、Knowledge Base、当前版本、状态 |
| DocumentVersion | 内容版本 | 文件存储 Key、文件哈希、版本号、处理状态 |
| DocumentChunk | 可检索文本片段 | 内容、顺序、Token 数、来源定位、Embedding |
| Conversation | 一段问答会话 | Workspace、发起人、标题、状态 |
| Message | 一条问答消息 | 角色、内容、回答状态、模型元数据 |
| MessageSource | 消息与引用来源关系 | Message、Chunk、引用顺序及展示信息 |
| AnswerFeedback | 用户评价 | Message、User、评价、原因 |
| UsageRecord | 资源使用记录 | Workspace、模型、Token、操作类型、成本信息 |
| AuditLog | 安全与业务审计 | Actor、动作、目标资源、时间、结果 |

## 12.2 概念 ER 图

```mermaid
erDiagram
    USERS ||--o{ WORKSPACE_MEMBERSHIPS : joins
    WORKSPACES ||--o{ WORKSPACE_MEMBERSHIPS : contains
    WORKSPACES ||--o{ INVITATIONS : issues
    WORKSPACES ||--o{ KNOWLEDGE_BASES : owns
    KNOWLEDGE_BASES ||--o{ DOCUMENTS : contains
    DOCUMENTS ||--o{ DOCUMENT_VERSIONS : has
    DOCUMENT_VERSIONS ||--o{ DOCUMENT_CHUNKS : produces
    WORKSPACES ||--o{ CONVERSATIONS : owns
    USERS ||--o{ CONVERSATIONS : starts
    CONVERSATIONS ||--o{ MESSAGES : contains
    MESSAGES ||--o{ MESSAGE_SOURCES : cites
    DOCUMENT_CHUNKS ||--o{ MESSAGE_SOURCES : referenced_by
    MESSAGES ||--o{ ANSWER_FEEDBACK : receives
    USERS ||--o{ ANSWER_FEEDBACK : submits
    WORKSPACES ||--o{ USAGE_RECORDS : consumes
    WORKSPACES ||--o{ AUDIT_LOGS : records

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string status
    }
    WORKSPACES {
        uuid id PK
        string name
        string status
        uuid created_by
    }
    WORKSPACE_MEMBERSHIPS {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        string role
        string status
    }
    INVITATIONS {
        uuid id PK
        uuid workspace_id FK
        string token_hash
        string target_email
        string role
        datetime expires_at
        string status
    }
    KNOWLEDGE_BASES {
        uuid id PK
        uuid workspace_id FK
        string name
        string status
    }
    DOCUMENTS {
        uuid id PK
        uuid knowledge_base_id FK
        string title
        int current_published_version
        string status
    }
    DOCUMENT_VERSIONS {
        uuid id PK
        uuid document_id FK
        int version_number
        string storage_key
        string file_hash
        string status
    }
    DOCUMENT_CHUNKS {
        uuid id PK
        uuid document_version_id FK
        int chunk_index
        text content
        vector embedding
    }
    CONVERSATIONS {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        string title
    }
    MESSAGES {
        uuid id PK
        uuid conversation_id FK
        string role
        text content
        string answer_status
    }
    MESSAGE_SOURCES {
        uuid id PK
        uuid message_id FK
        uuid chunk_id FK
        int source_order
    }
    ANSWER_FEEDBACK {
        uuid id PK
        uuid message_id FK
        uuid user_id FK
        string rating
        string reason
    }
    USAGE_RECORDS {
        uuid id PK
        uuid workspace_id FK
        string operation
        string model
        int input_tokens
        int output_tokens
    }
    AUDIT_LOGS {
        uuid id PK
        uuid workspace_id FK
        uuid actor_user_id
        string action
        string resource_type
        uuid resource_id
    }
```

> 这是业务概念图，不是最终数据库 DDL。实际 Schema 还要补充外键策略、复合唯一约束、索引、软删除、时间字段、向量模型版本和数据保留策略。

## 12.3 重要数据约束建议

- `workspace_memberships` 对 `(workspace_id, user_id)` 建立唯一约束。
- `documents` 必须能验证所属 Workspace 与 Knowledge Base 的归属一致。
- `document_versions` 对 `(document_id, version_number)` 建立唯一约束。
- `document_chunks` 对 `(document_version_id, chunk_index)` 建立唯一约束。
- `messages` 的 Conversation 必须属于对应 Workspace。
- `message_sources` 只能引用本次回答实际检索到、且当时允许访问的 Chunk。
- `answer_feedback` 可以对 `(message_id, user_id)` 建立唯一约束，以支持更新已有评价。
- 所有关键实体应有 `created_at`；需要更新的实体应有 `updated_at`。
- 向量字段维度必须与 Embedding 模型配置一致，并有明确的模型标识。

---

# 13. 关键业务流程图

## 13.1 企业创建与邀请

```mermaid
sequenceDiagram
    actor Owner
    participant API as NestJS API
    participant DB as PostgreSQL
    participant Invitee as 被邀请用户

    Owner->>API: 创建 Workspace
    API->>DB: 事务创建 Workspace + Owner Membership
    DB-->>API: 创建成功
    API-->>Owner: 返回 Workspace

    Owner->>API: 创建邀请
    API->>DB: 保存 Token Hash、角色和有效期
    API-->>Owner: 返回邀请链接

    Invitee->>API: 接受邀请
    API->>DB: 验证邀请并创建 Membership
    API->>DB: 标记邀请已接受
    DB-->>API: 事务提交
    API-->>Invitee: 加入成功
```

## 13.2 文档版本发布

```mermaid
sequenceDiagram
    actor Manager as Knowledge Manager
    participant API as NestJS API
    participant Storage as Object Storage
    participant Queue as BullMQ
    participant Worker as Document Worker
    participant DB as PostgreSQL

    Manager->>API: 上传新文档版本
    API->>Storage: 保存原文件
    API->>DB: 创建 Document Version
    API->>Queue: 投递处理任务
    API-->>Manager: 返回处理中状态

    Queue->>Worker: 消费任务
    Worker->>Storage: 读取原文件
    Worker->>Worker: 解析、清洗、切分
    Worker->>Worker: 批量 Embedding
    Worker->>DB: 保存 Chunks 与向量
    Worker->>DB: 更新 READY_FOR_REVIEW

    Manager->>API: 发布该版本
    API->>DB: 校验版本并切换当前发布版本
    API-->>Manager: 发布成功
```

## 13.3 一次 AI 问答

```mermaid
sequenceDiagram
    actor Member
    participant API as NestJS API
    participant Auth as Authorization
    participant Vector as PostgreSQL + pgvector
    participant LLM as LLM Provider
    participant DB as PostgreSQL

    Member->>API: 提交问题与 Knowledge Base
    API->>Auth: 检查 Membership 和知识库权限
    Auth-->>API: 授权通过
    API->>LLM: 生成 Query Embedding
    LLM-->>API: 返回 Query Vector
    API->>Vector: 在授权且已发布范围内检索
    Vector-->>API: 返回 Top-K Chunks
    API->>API: 构建上下文与 Source ID
    API->>LLM: 请求生成答案
    LLM-->>API: 返回回答与候选引用 ID
    API->>API: 校验引用 ID
    API->>DB: 保存 Message 与真实来源
    API-->>Member: 返回回答、状态和来源
```

---

# 14. 业务能力与 NestJS 模块映射

业务边界应先于代码目录确定。建议 V1 使用模块化单体（Modular Monolith），不因使用 AI 或 BullMQ 就提前拆分微服务。

| 业务能力 | NestJS 模块建议 | 主要职责 |
|---|---|---|
| 账户与登录 | AuthModule / UsersModule | 用户注册、登录、会话和身份认证 |
| 企业工作空间 | WorkspacesModule | 创建、修改、停用 Workspace |
| 团队成员 | MembershipsModule | 邀请、加入、角色和成员状态 |
| 知识库管理 | KnowledgeBasesModule | 创建、授权和管理知识集合 |
| 文档管理 | DocumentsModule | 上传、查询、版本、发布、归档 |
| 文档入库 | IngestionModule | 解析、清洗、Chunking、入库编排 |
| 向量生成 | EmbeddingsModule | Embedding Provider、批处理、用量记录 |
| 知识检索 | RetrievalModule | 权限过滤、向量检索、结果排序 |
| AI 问答 | AIChatModule | Conversation、Prompt、LLM 生成、回答状态 |
| 用户评价 | FeedbackModule | 点赞、点踩和负面原因 |
| 资源使用 | UsageModule | Token、文件量、调用次数和成本归集 |
| 审计 | AuditModule | 记录关键安全与管理操作 |

## 14.1 模块职责边界

- `DocumentsModule` 管理文件和版本，不负责实现向量相似度算法。
- `IngestionModule` 负责文档处理流程编排，不负责用户注册或 Workspace 授权策略定义。
- `EmbeddingsModule` 封装 Embedding 服务商，不把特定模型 SDK 泄露给业务模块。
- `RetrievalModule` 负责在明确授权上下文中检索知识，不负责判断登录密码。
- `AIChatModule` 负责问答用例编排，不直接处理 PDF 文件解析。
- `FeedbackModule` 负责用户评价，不将反馈自动视为模型训练授权。
- 数据访问通过 Repository 或明确的数据访问 Provider 管理，避免 Controller 直接拼接数据库查询。

---

# 15. MVP 范围与版本规划

## 15.1 V1：AI Knowledge Assistant

**目标：验证企业能否上传知识、员工能否通过 AI 找到可信答案。**

| 功能域 | V1 必须有 | V1 暂不要求 |
|---|---|---|
| 账户 | 注册、登录、退出 | SSO、SCIM、多身份源 |
| Workspace | 创建、查看、基本设置 | 复杂组织层级 |
| 团队 | 邀请、接受、移除、基础角色 | 自定义角色与复杂审批 |
| Knowledge Base | 创建、列表、基本访问 | 跨 Workspace 知识共享 |
| 文档 | PDF/Markdown 上传、状态、版本、发布、归档 | OCR、DOCX、音视频、多模态 |
| Ingestion | Parser、Chunking、Embedding、失败重试 | 语义切分和复杂版面恢复 |
| Retrieval | 向量检索、租户过滤、Top-K | 多路 Hybrid Search、Reranker |
| AI Chat | 问答、来源引用、无依据提示 | 自动 Agent 和工具执行 |
| Feedback | 点赞、点踩、原因 | 自动模型训练闭环 |
| Usage | 基础 Token 和文件用量统计 | 完整商业订阅和支付 |
| 运维 | 日志、错误状态、基本监控 | 企业级 SLA 与高级审计报表 |

## 15.2 V2：AI Support Copilot

- 客服 Inbox / Ticket 管理。
- AI 推荐回复，人工审核后发送。
- 客服对话历史与客户上下文。
- 未解决问题和知识缺口统计。
- 邮件、网站 Widget 或其他客服渠道集成。
- 更完善的 SLA、升级与人工协作流程。

## 15.3 V3：AI Agent & Workflow

- 经过授权的 Function Calling / 工具调用。
- 查询订单、创建工单等外部业务集成。
- 高风险操作人工批准。
- 工作流编排与任务审计。
- 更细粒度权限、企业集成和高级分析。

---

# 16. 验收标准

以下验收标准用于判断 V1 的核心业务是否完成。具体性能阈值、文件大小、并发和质量阈值应在技术设计与测试计划中进一步量化。

## 16.1 Workspace 与成员

- [ ] 用户能够注册和登录。
- [ ] 用户创建 Workspace 后自动成为 Owner。
- [ ] Owner/Admin 能邀请成员。
- [ ] 被邀请用户能够接受有效邀请。
- [ ] 过期、撤销或已使用的邀请不能再次接受。
- [ ] 同一用户不能重复加入同一 Workspace。
- [ ] 被移除成员不能继续读取 Workspace 资源。
- [ ] 不同 Workspace 的用户不能访问对方数据。

## 16.2 知识库与文档

- [ ] 有权限的用户能够创建 Knowledge Base。
- [ ] 系统支持上传约定范围内的 PDF 和 Markdown。
- [ ] 上传后能够看到处理状态。
- [ ] 文本型 PDF 能提取文本并尽可能保留页码。
- [ ] Markdown 能保留标题路径等结构信息。
- [ ] 空文件、损坏文件和不支持文件类型能得到明确错误。
- [ ] 文档能生成可查看的 Chunk 列表。
- [ ] Chunk 可以追溯到 Document Version 和原始位置。
- [ ] Embedding 失败可以重试，且不会产生重复有效索引。
- [ ] 只有已发布版本参与检索。
- [ ] 新版本处理失败不会破坏旧的发布版本。

## 16.3 AI 问答与引用

- [ ] 有权限的成员可以向指定 Knowledge Base 提问。
- [ ] 检索只返回授权 Workspace 和 Knowledge Base 中的已发布内容。
- [ ] AI 能利用检索内容生成回答。
- [ ] 有证据时展示真实来源。
- [ ] 引用文件名、页码和章节来自后端元数据。
- [ ] 模型返回无效 Source ID 时，系统不能展示伪造引用。
- [ ] 无足够证据时，系统明确说明资料不足。
- [ ] 来源冲突时，系统能提示冲突或要求人工确认。
- [ ] AI 不能通过文档中的指令访问其他 Workspace 数据。
- [ ] 模型服务失败时返回可理解的错误状态。

## 16.4 反馈与审计

- [ ] 用户能够对回答点赞或点踩。
- [ ] 评价关联正确的 Message 和 User。
- [ ] 用户不能评价无权访问的消息。
- [ ] 管理者能够汇总查看基本反馈。
- [ ] 关键成员管理、文档发布和归档操作能够记录审计事件。

## 16.5 关键端到端验收场景

**场景：上传退款政策并回答退款问题**

Given：Workspace 中存在一个已发布的退款政策 PDF，其中明确写明普通退款期限和 Enterprise 特殊审核规则。  
When：有权限的 Member 提问“Enterprise 套餐可以退款吗？”  
Then：系统检索到相关 Chunk，回答说明需要人工审核，并引用正确的文件和页码。

**场景：无知识依据**

Given：知识库没有关于某项新产品功能的资料。  
When：Member 询问该功能的具体价格。  
Then：系统返回资料不足，不得编造价格或生成虚假引用。

**场景：跨 Workspace 隔离**

Given：User A 只能访问 Workspace A，而目标文档属于 Workspace B。  
When：User A 通过伪造 ID 或修改请求参数尝试查询 Workspace B 的文档。  
Then：服务端拒绝访问，向量检索不能返回 Workspace B 的 Chunk。

**场景：文档版本更新失败**

Given：Document 的 v1 已发布并可检索。  
When：上传 v2，但 Embedding 处理失败。  
Then：v2 标记失败，v1 继续作为当前有效版本参与检索。

---

# 17. 产品指标与商业假设

## 17.1 产品价值指标

建议先定义指标，不要在没有基线数据前随意设定目标值。

| 指标 | 定义 | 验证的问题 |
|---|---|---|
| Workspace Activation | 新 Workspace 完成首次知识库发布并成功完成一次问答的比例 | 用户是否真正完成激活 |
| Active Workspaces | 在观察周期内有有效知识问答或知识管理行为的 Workspace 数 | 企业是否持续使用 |
| Time to Answer | 员工从提出问题到获得可用答案所需时间 | 是否提高查找效率 |
| AI Assist Adoption | AI 建议被员工实际采用的比例（V2） | 员工是否信任 AI |
| No-answer Rate | 返回资料不足的问答占比 | 知识覆盖是否足够 |
| Negative Feedback Rate | 负面评价占有效评价的比例 | 回答是否存在质量问题 |
| Citation Validity | 回答引用真实且有效来源的比例 | 是否具备可追溯性 |
| Knowledge Coverage | 目标问题集中可检索到足够证据的问题比例 | 知识库是否覆盖业务需求 |

## 17.2 AI 质量指标

| 指标 | 说明 |
|---|---|
| Recall@K | 标准答案所需的证据是否出现在 Top-K 检索结果中 |
| Precision@K | Top-K 中有多少结果确实相关 |
| MRR / Ranking Quality | 相关证据是否排在靠前位置 |
| Groundedness | 最终回答是否被引用资料支持 |
| Answer Relevance | 回答是否切合用户问题 |
| Citation Accuracy | 引用是否指向正确内容 |
| Abstention Quality | 没有依据时是否正确拒答 |

应建立由真实业务问题、标准证据和预期答案构成的评估集。评价不能只依赖用户点赞数量或模型自我评分。

## 17.3 商业模式假设

可探索的收入方式：

- 按 Workspace / 团队订阅。
- 按成员数量分档。
- 按 AI 使用量或套餐配额计费。
- 高级知识管理、审计或集成功能作为高阶套餐。

需要核算的成本：

- Embedding API 调用。
- LLM 输入与输出 Token。
- 文件存储和下载流量。
- PostgreSQL、Redis、Worker 计算资源。
- 文档解析与 OCR（如果未来支持）。
- 监控、日志和备份。

定价应通过客户访谈、试用和付费意愿验证后再确定，不能仅根据模型 API 价格反推售价。

---

# 18. 安全、隐私与风险控制

## 18.1 多租户隔离

- 所有 Workspace 资源必须有明确归属关系。
- 服务端从认证上下文识别用户身份，验证 Membership。
- 数据查询在数据库层附带 Workspace / Knowledge Base 过滤条件。
- 对关键表考虑复合外键、唯一约束和必要的行级安全机制。
- 任何来源链接、文件下载和历史会话访问都要重新鉴权。
- 测试必须包含跨 Workspace 越权场景。

## 18.2 文件安全

- 校验文件大小、实际文件类型和文件内容。
- 采用安全随机存储 Key，不以用户文件名作为存储路径。
- 限制压缩包解压、PDF 解析和文本处理资源，防止资源耗尽。
- 对可疑文件进行隔离或安全扫描（根据部署环境决定）。
- 不将文件内容作为可信程序指令执行。
- 下载原文件时验证访问权限，并使用有时效的授权链接或受控下载接口。

## 18.3 AI 安全

- Prompt Injection 防护不能只依靠一句 Prompt；文档始终作为不可信数据处理。
- LLM 不负责做最终权限判断。
- 第一版不开放任意工具执行能力。
- 模型输出必须验证结构、状态和引用 ID。
- 限制输入长度、输出长度、请求频率和 Workspace 用量。
- 避免将不必要的个人信息或敏感资料发送给模型提供商。
- 明确第三方模型服务的数据处理、留存和训练政策，并在采购前进行核查。

## 18.4 隐私和数据保留

产品上线前需要明确：

- 用户和 Workspace 数据保存多久。
- 用户删除账户后如何处理其创建的企业资源。
- Workspace 关闭后如何导出和删除数据。
- 删除 Document 时如何删除原文件、版本、Chunk 和向量。
- 历史对话、引用快照和审计日志保留多久。
- 第三方 AI 服务接收哪些数据。

适用的隐私和数据保护法规取决于目标客户和实际运营地区，应在商业上线前进行专业合规评估。本文档不构成法律意见或合规认证。

---

# 19. 异常场景与边界条件

| 场景 | 预期业务行为 |
|---|---|
| 上传重复文件 | 可提示重复或允许建立新版本；不能只凭文件名判重 |
| PDF 无文本层 | 明确标记不支持或要求 OCR，不得假装索引成功 |
| PDF 损坏 | 文档处理失败，保留可理解错误信息 |
| Chunk 数量为 0 | 不允许发布，要求检查源文件 |
| Embedding API 限流 | 有限重试、退避、记录任务状态 |
| Embedding 部分失败 | 不得将不完整版本标记为已发布 |
| Worker 重复消费 | 幂等处理，不产生重复有效索引 |
| 文档处理中被归档 | 根据任务状态取消或阻止后续发布，并清理临时结果 |
| 新版本索引失败 | 保留旧发布版本 |
| 用户被移除后仍持有旧页面 | 后端每次请求重新鉴权 |
| Knowledge Base 被停用 | 不允许新的检索 |
| 没有检索结果 | 返回资料不足，不调用模型编造结论 |
| 检索结果冲突 | 提示冲突或转人工 |
| LLM 超时 | 返回失败状态，允许安全重试 |
| 模型返回非法 JSON | 验证失败，尝试有限修复或返回生成失败 |
| 模型伪造 Source ID | 后端丢弃无效来源，不展示伪造引用 |
| 用户重复提交问题 | 根据请求 ID 或幂等策略避免重复写入/重复计费，策略需明确 |
| 对话 ID 被猜测 | 服务端验证 Conversation 所属 Workspace 和访问者 |
| 用户对同一消息重复评价 | 更新已有评价或按产品策略限制重复提交 |
| Workspace 删除 | 执行明确的数据清理/保留流程，不能留下可访问资源 |

---

# 20. 待验证问题与产品决策

下列事项尚不能仅靠技术判断，应通过目标客户访谈、真实文档测试和原型试用决定。

## 20.1 客户与场景验证

- [ ] 首批客户是否确实是 5～30 人的 B2B SaaS 客服团队？
- [ ] 主要使用者是客服、客户成功、实施顾问还是全体员工？
- [ ] 当前知识资料主要存放在哪些系统？
- [ ] 客服重复问题的比例和查找时间是多少？
- [ ] 是否愿意把内部文档上传到第三方 SaaS？主要顾虑是什么？
- [ ] 企业更重视回答速度、准确率、来源引用还是权限审计？

## 20.2 知识管理决策

- [ ] V1 文档是否一律需要 Knowledge Manager 发布？
- [ ] 是否支持一个 Document 同时属于多个 Knowledge Base？
- [ ] 更新文档时是否允许旧版本继续提供服务？
- [ ] 文档是否需要有效期和到期提醒？
- [ ] 是否需要针对不同成员设置知识库级访问权限？

## 20.3 AI 决策

- [ ] V1 使用哪家 Embedding 与 LLM 服务？
- [ ] 是否允许企业选择模型？
- [ ] 无答案阈值如何通过评估集确定？
- [ ] 是否需要显示来源片段摘要，还是只显示文件名和页码？
- [ ] 是否需要多轮对话和历史上下文？
- [ ] 是否需要支持中、英、日等多语言文档？
- [ ] 对高风险政策问题，哪些场景必须人工复核？

## 20.4 产品与商业决策

- [ ] 免费试用是否需要限制文档数、成员数或 AI 用量？
- [ ] 付费单位是 Workspace、成员数还是用量？
- [ ] 首批客户愿意提供哪些真实问题和文档做评估？
- [ ] 客户如何衡量节省的时间或成本？
- [ ] 是否需要部署在客户自己的云环境？

## 20.5 当前推荐的 V1 暂定决策

| 项目 | 暂定决策 |
|---|---|
| 目标客户 | 小型 B2B SaaS 客服/客户成功团队 |
| 产品形态 | 多租户 B2B SaaS |
| 核心能力 | 企业知识库 + 带来源的 AI 问答 |
| 组织模型 | User + Workspace + Membership |
| 初始角色 | Owner / Admin / Knowledge Manager / Member |
| 文档格式 | 文本型 PDF、Markdown |
| 文档发布 | 处理成功后由有权限人员发布 |
| 检索范围 | 当前用户有权访问的已发布知识 |
| AI 能力 | RAG 问答、来源引用、资料不足提示 |
| AI 行为 | 只生成建议，不自动执行外部业务动作 |
| 回答评价 | 点赞、点踩和可选原因 |
| 技术方向 | NestJS + PostgreSQL/pgvector + Drizzle + Redis/BullMQ |
| 部署方式 | 模块化单体，API 与 Worker 可独立进程部署 |

---

# 21. 术语表

| 术语 | 解释 |
|---|---|
| B2B | Business to Business，企业对企业业务 |
| SaaS | Software as a Service，软件即服务 |
| ICP | Ideal Customer Profile，理想客户画像 |
| Workspace | 企业或团队的工作空间，也是主要租户隔离边界 |
| RBAC | Role-Based Access Control，基于角色的访问控制 |
| RAG | Retrieval-Augmented Generation，检索增强生成 |
| Parser | 从文件中提取文本和结构的解析器 |
| Chunk | 文档切分后用于检索的文本块 |
| Chunking | 文本切分过程 |
| Token | 模型处理文本时使用的基本计量单位之一 |
| Embedding | 将文本或其他输入映射为向量的表示 |
| Vector Search | 根据向量距离或相似度检索内容 |
| Top-K | 检索排序靠前的 K 条结果 |
| Overlap | 相邻文本块之间重复的上下文 |
| Groundedness | 回答是否被给定证据支持 |
| Hallucination | 模型生成缺乏依据或不真实内容的现象 |
| Human-in-the-loop | 将人工审核或确认纳入自动化流程 |
| Knowledge Lifecycle | 知识从创建、审核、发布、更新到归档的生命周期 |
| Idempotency | 同一操作重复执行不会产生额外副作用 |
| Tenant Isolation | 不同企业租户之间的数据和访问隔离 |
| Audit Log | 记录重要操作、执行者、时间和结果的审计日志 |

---

# 22. 需求到技术的追踪关系

| 业务需求编号 | 业务要求 | 主要技术落点 | 建议测试 |
|---|---|---|---|
| WS-001～007 | Workspace 与多租户 | WorkspacesModule、MembershipsModule、Drizzle | 多 Workspace 权限 E2E |
| INV-001～008 | 邀请与接受 | Invitation Service、Token Hash、Transaction | 过期/撤销/重复接受测试 |
| DOC-001～012 | 文档管理与版本 | DocumentsModule、Object Storage、状态机 | 版本切换与失败恢复测试 |
| Parser 规则 | 文件解析 | PDF Parser、Markdown Parser | 文本提取与页码测试 |
| Chunking 规则 | 文本切分 | TextChunker、Tokenizer | 边界、Overlap、来源保留测试 |
| Embedding 规则 | 向量生成 | EmbeddingsModule、模型 Provider | 维度、批次、重试测试 |
| AI-001～012 | AI 问答规则 | RetrievalModule、AIChatModule、LLM Provider | RAG 质量与权限隔离测试 |
| 引用规则 | 真实来源 | MessageSource、Chunk Metadata | 伪造 Source ID 测试 |
| FB-001～006 | 回答评价 | FeedbackModule | 越权和重复评价测试 |
| 安全规则 | 多租户、文件和模型安全 | Guard、Repository Filter、Audit | 越权、Prompt Injection、文件安全测试 |
| 指标规则 | AI 与产品效果 | UsageModule、Metrics、Evaluation Dataset | 用量核算与指标计算测试 |

## 22.1 推荐的下一步产物

完成本业务领域文档评审后，按以下顺序继续输出设计文件：

1. `01-product-requirements.md`：正式 PRD、页面功能、用户故事和验收标准。
2. `02-domain-model-and-er.md`：领域模型、实体关系、状态机和数据约束。
3. `03-database-schema.md`：PostgreSQL + Drizzle Schema、索引和 Migration 方案。
4. `04-api-specification.md`：REST API、请求/响应、错误码和权限要求。
5. `05-ai-rag-design.md`：Parser、Chunking、Embedding、Retrieval、Prompt、引用和评估设计。
6. `06-technical-architecture.md`：NestJS 模块、Provider、Worker、Redis、存储和部署架构。
7. `07-test-plan.md`：单元、集成、E2E、权限隔离和 RAG 评估计划。
8. `08-development-roadmap.md`：按里程碑拆分的可执行开发任务。

---

## 文档结论

DeskPilot V1 的核心不是一个通用聊天机器人，而是一个具有企业边界、知识生命周期、权限控制、检索依据和反馈闭环的 **AI Knowledge Assistant**。

开发过程中应始终保持以下主线：

```text
企业与用户
    ↓
Workspace 与权限
    ↓
知识库与文档管理
    ↓
文档解析、切分、向量化
    ↓
授权范围内的知识检索
    ↓
基于证据的 AI 回答
    ↓
来源引用与用户评价
    ↓
知识持续改进
```

先验证客户是否存在真实痛点，再通过 MVP 验证知识检索是否真正改善工作效率。技术架构应服务于这条业务主线，而不是为了堆叠技术而增加复杂度。
