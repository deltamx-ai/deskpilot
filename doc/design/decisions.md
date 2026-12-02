# DeskPilot 技术决策记录

本文件记录已确认、会影响后续实现的技术决策。README 只保留使用说明，决策背景记录在这里。

## 2026-11-30：运行环境与工程基线

- **决策**：沿用当前机器的 Node 24.x；容器使用 PostgreSQL 18 + pgvector 0.8.7、Redis 8。
- **原因**：与已验收的 E1 环境一致，不在业务开发期间升级运行时或数据库主版本。
- **影响**：`package.json` 的 `engines.node` 为 `>=24`；CI 使用 Node 24。

## 2026-11-30：ESM + Vitest

- **决策**：保留项目现有的 ESM + Vitest 工程配置，不切换到 CommonJS + Jest。
- **原因**：现有代码、相对导入 `.js`、测试和构建链已经完整运行；切换不会直接增加业务价值。
- **影响**：相对导入必须带 `.js`；测试 mock 使用 `vi.fn()`。

## 2026-11-30：认证与密码

- **决策**：Bearer JWT（短期 Access Token）+ Argon2id；JWT 使用 `iss`、`aud`、`sub`、`exp`，验证限制 `HS256`。
- **原因**：满足 E2.1 的最小认证闭环，不引入 Session 存储；Argon2id 符合 OWASP 密码存储建议。
- **影响**：生产环境必须提供至少 32 字符的 `JWT_ACCESS_SECRET`；Refresh Token、撤销和密钥轮换后续单独设计。

## 2026-11-30：账号枚举

- **决策**：注册时对重复邮箱返回明确的 `409`；登录时对不存在账号和错误密码返回相同 `401`。
- **原因**：没有邮件验证能力时，注册流程需要可用的重复邮箱反馈；通过登录统一错误和限流降低账号枚举风险。
- **影响**：需要持续配置登录限流；未来引入邮件验证后重新评估注册响应。

## 2026-12-01：E2E 数据库与 Redis 隔离

- **决策**：E2E 使用固定后缀 `_test` 的独立数据库，Redis 使用独立 DB（默认 1）。
- **原因**：测试绝不能清空或污染开发数据库；BullMQ 测试任务也必须与开发队列隔离。
- **影响**：`test/test-environment.ts` 会拒绝非 `_test` 数据库；`test/global-setup.ts` 负责建库、迁移和清理测试数据。

## 2026-12-01：Workspace 上下文（E2.2 之前确认）

- **决策**：Access Token 只代表用户，不把 Workspace 成员关系写死在 Token 中；请求通过路径参数或明确的上下文参数携带 Workspace，Guard 每次检查成员关系与角色。
- **原因**：成员资格和角色变更可以即时生效，避免切换 Workspace 时重新签发 Token。
- **影响**：E2.2 的 Workspace Guard 需要查询 Membership；必要时再加短 TTL Redis 缓存。

## 2026-12-01：Refresh Token（后续阶段）

- **决策**：采用不透明 Refresh Token + 令牌轮换 + family 重用检测；数据库只保存 HMAC-SHA256 哈希，不保存明文；Refresh Token 放在 HttpOnly Cookie。
- **原因**：便于撤销、检测盗用和审计；比长期 JWT 更可控。
- **影响**：已新增 `refresh_sessions`、`/auth/refresh`、`/auth/logout`；旧 Token 重放会撤销整个 family。过期 Session 清理任务仍待后续。

## 2026-12-02：HTTP 安全默认值

- **决策**：Swagger 默认关闭，生产环境启用即拒绝启动；全局启用 Throttler、Helmet、CORS 白名单和 100kb 请求体限制；反向代理部署时通过 `TRUST_PROXY` 显式开启。
- **原因**：安全默认值应让部署者默认处于安全状态，而不是依赖每个环境记得手动关闭危险功能。
- **影响**：当前 Throttler 使用进程内存储，多实例部署需要改为 Redis 存储；CORS 为空时默认不允许跨域；Swagger 开发环境需要显式 `SWAGGER_ENABLED=true`。

## 2026-12-02：License

- **决策**：在项目所有者明确选择许可证前，保持 `package.json` 的 `UNLICENSED`，暂不添加 MIT/Apache 等 LICENSE 文件。
- **原因**：许可证涉及项目所有权和分发意图，不能由实现者默认决定。
- **影响**：公开分发前需要补充 LICENSE 和仓库描述/topics。

## 2026-12-02：Workspace 取代 Organization 租户

- **决策**：以 DeskPilot V1 API 计划为准，Workspace 是租户边界；原 `organizations` / `organization_members` 通过 migration 重命名为 `workspaces` / `workspace_members`，角色为 Membership role。
- **原因**：新 API 契约以 `/workspaces` 和 `OWNER/ADMIN/KNOWLEDGE_MANAGER/MEMBER` 为统一入口，避免同时维护两套租户模型。
- **影响**：后续所有 Knowledge Base、Document、Conversation 必须带 `workspaceId` 过滤；非成员统一 404，角色授权在 Service/Policy 中完成。API 输出角色/状态大写，数据库内部保留小写 enum 并做映射。
