# 部署基线

## 构建镜像

```bash
podman build -t deskpilot-api:local .
# 或
docker build -t deskpilot-api:local .
```

镜像为多阶段构建：`deps` 安装依赖，`build` 生成 `dist/`，`prod-deps` 裁剪开发依赖，运行时只包含生产依赖与编译产物。容器以非 root 的 `node` 用户运行，API 与 worker 共用同一镜像；`/app/var/storage` 是私有文件存储卷。

## 启动 API 与 Worker

```bash
podman run --rm -p 3000:3000 \
  --env-file .env.production \
  -v deskpilot-storage:/app/var/storage \
  deskpilot-api:local

podman run --rm \
  --env-file .env.production \
  -v deskpilot-storage:/app/var/storage \
  deskpilot-api:local \
  node --enable-source-maps dist/worker.js
```

`Dockerfile` 默认启动 API；worker 通过覆盖命令启动。不要把 API 和 worker 合并成同一个进程。Worker 必须与 API 共享存储卷、PostgreSQL 和 Redis。

## 必填环境变量

- `NODE_ENV=production`
- `DATABASE_URL`
- `POSTGRES_PASSWORD`（迁移/运维脚本）
- `REDIS_HOST` / `REDIS_PORT`
- `JWT_ACCESS_SECRET`（至少 32 字符）
- `REFRESH_TOKEN_PEPPER`（至少 32 字符）
- `INVITATION_TOKEN_PEPPER`（至少 32 字符）
- `INVITATION_URL_BASE`（真实前端邀请地址）
- `SWAGGER_ENABLED=false`
- `EMBEDDING_PROVIDER=openai`、`LLM_PROVIDER=openai`、`OPENAI_API_KEY`
- `STORAGE_ROOT=/app/var/storage`

`OPENAI_API_KEY` 只能通过 Secret 注入，不可写入镜像或 `.env.example`。生产环境不要加载 `.env` 文件。

## 迁移顺序

1. 确保 PostgreSQL 可用，并具备创建 `vector` 扩展的权限。
2. 在部署流水线中单独执行 `pnpm db:migrate`，不要在 API/worker 启动时自动迁移。
3. 迁移完成后再启动 API 和 worker。
4. 多实例部署时只运行一个迁移 job，避免并发迁移。
5. 上传 API 与 Ingestion Worker 必须共享 `/app/var/storage`；如果替换为 S3，需要同时替换 API/Worker 的 Storage Adapter。

托管 PostgreSQL 可能不允许应用用户创建扩展；此时由 DBA 在目标库执行、或在控制台启用 `vector`，再运行迁移。

## 健康检查

- Liveness：`GET /api/v1/health/live`
- Readiness：`GET /api/v1/health/ready`

容器 `HEALTHCHECK` 使用 Liveness；编排平台的 readiness 探针应指向 Readiness。

## 运行时注意事项

- API 与 Worker 使用同一镜像、同一环境变量；Worker 负责 `ingestion-jobs` 消费。
- `pdfjs-dist` 解析 PDF；扫描 PDF 无文本会产生失败 Ingestion Run，不启用 OCR。
- `STORAGE_ROOT` 必须是持久化卷，且容器 `node` 用户可写。
- Refresh/Invitation Token 的 pepper 不可轮换丢失，否则所有现有会话/邀请失效。
- 备份 PostgreSQL 与对象存储卷；仅备份数据库会丢失原始文档。
