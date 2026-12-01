# 部署基线

## 构建镜像

```bash
podman build -t deskpilot-api:local .
# 或
docker build -t deskpilot-api:local .
```

镜像为多阶段构建：`deps` 安装依赖，`build` 生成 `dist/`，`prod-deps` 裁剪开发依赖，运行时只包含生产依赖与编译产物。容器以非 root 的 `node` 用户运行，API 与 worker 共用同一镜像。

## 启动 API 与 worker

```bash
podman run --rm -p 3000:3000 \
  --env-file .env.production \
  deskpilot-api:local

podman run --rm \
  --env-file .env.production \
  deskpilot-api:local \
  node --enable-source-maps dist/worker.js
```

`Dockerfile` 默认启动 API；worker 通过覆盖命令启动。不要把 API 和 worker 合并成同一个进程。

## 必填环境变量

- `NODE_ENV=production`
- `DATABASE_URL`
- `POSTGRES_PASSWORD`（如果由迁移/运维脚本使用）
- `REDIS_HOST` / `REDIS_PORT`
- `JWT_ACCESS_SECRET`（至少 32 字符）
- `SWAGGER_ENABLED=false`

生产环境不要加载 `.env` 文件；使用平台 Secret/Environment 注入。`JWT_ACCESS_SECRET` 不可复用开发值。

## 迁移顺序

1. 先确保 PostgreSQL 可用，并具备创建 `vector` 扩展的权限。
2. 在部署流水线中单独执行 `pnpm db:migrate`，不要在 API/worker 启动时自动迁移。
3. 迁移完成后再启动 API 和 worker。
4. 多实例部署时只运行一个迁移 job，避免并发迁移。

托管 PostgreSQL 可能不允许应用用户创建扩展；此时由 DBA 在目标库执行、或在控制台启用 `vector`，再运行迁移。

## 健康检查

- Liveness：`GET /api/v1/health/live`（不依赖外部服务）
- Readiness：`GET /api/v1/health/ready`（检查 PostgreSQL 和 Redis）

容器 `HEALTHCHECK` 使用 Liveness；编排平台的 readiness 探针应指向 Readiness。
