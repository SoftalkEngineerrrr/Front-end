# 前后端统筹联调说明（Front-end ↔ Go Back-end）

本文档记录 `SoftalkEngineerrrr/Front-end`（Vue 3 + TypeScript + Vite）与 `SoftalkEngineerrrr/Back-end`（Go + Gin + MySQL 8.4 + RabbitMQ + Worker）的契约对齐与联调验证方式。

## 1. 一键联调步骤

1. **启动后端基础设施与初始化演示数据**（在 `Back-end` 仓库根目录）：
   ```bash
   make infra-up
   MYSQL_DSN="root:root@tcp(127.0.0.1:3306)/oj_platform?parseTime=true&loc=UTC&charset=utf8mb4" \
   ARTIFACT_DIR="./var/artifacts" \
   make seed
   ```
2. **启动 Go 后端（含内置 Worker 或独立 Worker）**：
   ```bash
   cd judge-backend
   MYSQL_DSN="root:root@tcp(127.0.0.1:3306)/oj_platform?parseTime=true&loc=UTC&charset=utf8mb4" \
   RABBITMQ_URL="amqp://guest:guest@127.0.0.1:5672/" \
   CSRF_SECRET="dev-csrf-secret" \
   WORKER_SERVICE_TOKEN="dev-worker-token" \
   ARTIFACT_DIR="./var/artifacts" \
   EMBED_WORKER=true \
   go run ./cmd/server
   ```
3. **启动前端真实联调模式**（在 `Front-end/judge-front` 目录）：
   ```bash
   npm install
   npm run dev:real
   ```
   - `npm run dev` 保持默认 Mock 模式（`VITE_USE_MOCK=true`），零后端依赖即可演示；
   - `npm run dev:real` 加载 `.env.integration`（`VITE_USE_MOCK=false`），通过 Vite `/api` 同源代理直连 `http://127.0.0.1:8080`。

## 2. 本次联调统筹改动摘要

- **CSRF 双保险对齐**：`MeResponse` 新增可选 `csrfToken` 字段，`useAuthStore.applyMe()` 自动将后端登录与 `/me` 返回的 `csrfToken` 注入 `http.ts`（同时兼容后端下发的 `csrf_token` Cookie）；
- **多语言与版本校验对齐**：`teacherApi.validate()` 支持可选 `language` 参数，与后端 `CPP17 / C11 / PY3 / JAVA17` 多语言沙箱保持一致；
- **跨平台联调脚本**：新增 `.env.integration` 与 `npm run dev:real`（`vite --mode integration`），Windows PowerShell 与 macOS/Linux 均可直接切换真实后端；
- **CI 保障**：新增 `.github/workflows/ci.yml`，在 Push / PR 时自动运行 `npm ci`、`npm run typecheck` 与 `npm run build`。

## 3. 演示账户（Mock 模式与真实后端 Seed 数据一致）

| 角色 | 登录名 | 密码 | 核心联调路径 |
| :--- | :--- | :--- | :--- |
| 学生 | `student` | `demo1234` | 公开题库 → 多语言提交真实评测 → 考试入口倒计时 → 考试限时提交（VERDICT_ONLY） → 成绩查询 |
| 教师 | `teacher` | `demo1234` | 题目创建与版本乐观锁编辑 → 测试点上传 → 参考代码异步校验转 READY → 组卷与考试发布 → 阅卷发布 |
| 管理员 | `admin` | `demo1234` | 账户创建与停用（立即撤销会话） → 评测任务队列排查 → 故障提交人工恢复 → 审计日志追踪 |
