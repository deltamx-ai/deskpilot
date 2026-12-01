# DeskPilot 修复计划执行记录

- **日期**：2026-12-02
- **输入**：[deskpilot-fix-plan.md](deskpilot-fix-plan.md)
- **状态**：P0–P4 与 P6 已执行；P5.1 设计决策已完成，P5.2/P5.3 的 Refresh Token 实现按计划留待设计评审后单独立项

## 执行结果

| 阶段                  | 状态                 | 结果                                                                                                                                      |
| --------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| P0 安全默认值         | 已完成               | Swagger 默认关闭/生产禁止；Helmet；CORS 白名单；100kb body limit；全局 Throttler + 登录/注册 5 次/分钟；health 跳过限流；trust proxy 配置 |
| P1 E2E 数据隔离       | 已完成               | 独立 `deskpilot_test` 数据库；测试启动时建库、迁移、清空 `users`；Redis DB1；非 `_test` 数据库直接拒绝执行                                |
| P2 README/文档        | 已完成               | 统一开发库名为 `deskpilot_dev`；移除硬编码容器名；决策移入 `doc/design/decisions.md`；版本表不再记录 patch 版本；补充部署文档             |
| P3 CI                 | 已完成               | `.github/workflows/ci.yml`：Postgres + pgvector、Redis、Node 24、pnpm 12.15；build/lint/typecheck/format/test/e2e；audit 非阻塞           |
| P4 Dockerfile         | 已完成               | 多阶段构建、生产依赖裁剪、非 root 运行、HEALTHCHECK、`.dockerignore`、部署说明；镜像已构建并实际启动验证                                  |
| P5.1 Workspace 上下文 | 已完成（设计）       | 采用“Token 只代表用户，Workspace 由请求带入并由 Guard 检查成员资格”的方案，记录在决策文档                                                 |
| P5.2 Refresh Token    | 待后续               | 表结构、轮换、重用检测、logout 和测试需要单独 PR；设计已记录                                                                              |
| P5.3 JWT 加固         | 部分完成             | 已有 issuer/audience/HS256/TTL/secret 长度校验；新增 `alg=none` 与错误 audience 测试；刷新令牌和密钥轮换未实现                            |
| P6 杂项               | 已完成（除 LICENSE） | AGENTS 验证边界、账号枚举决策、Argon2 参数、许可证决策；实际 LICENSE 文件待所有者选择许可证                                               |

## 验证

```bash
pnpm install --frozen-lockfile   # 通过
pnpm build                       # 通过
pnpm typecheck                   # 通过
pnpm lint                        # 0 warnings / 0 errors
pnpm format:check                # 通过
pnpm test                        # 7 files / 32 tests
pnpm test:e2e                    # 7 files / 34 tests
```

额外验证：

- 测试前在开发库插入 sentinel 用户，E2E 完成后 sentinel 仍存在；测试数据只写入 `deskpilot_test`。
- `DATABASE_URL_TEST` 指向 `deskpilot_dev` 时，E2E 在加载配置阶段直接失败。
- 生产环境 `SWAGGER_ENABLED=true` 时应用拒绝启动。
- 连续 6 次错误登录，第 6 次返回 429；health 连续 10 次仍返回 200。
- 请求体超过 100kb 返回 413；CORS 白名单允许、非白名单不返回允许头；Helmet 返回安全头。
- Docker 镜像 `deskpilot-api:local` 构建成功，以 `node` 非 root 用户运行；容器内 readiness 200、liveness 200、注册/登录/me 成功，生产 Swagger 为 404。

## 已知边界

- Throttler 当前使用进程内存储；多实例部署前需要改为 Redis storage，否则各实例独立计数。
- `CORS_ORIGINS` 默认为空，即默认不允许跨域；部署时必须显式配置前端域名。
- Swagger 默认关闭，开发环境通过 `.env` 显式开启；生产配置为 `true` 会拒绝启动。
- Refresh Token、logout、workspace 成员 Guard 仍未实现；P5.2/P5.3 作为独立变更继续。
- `LICENSE` 文件未添加；在项目所有者确认许可证前保持 `UNLICENSED`。
