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

## 4. 全栈真实联调验证记录（2026-12-02，`VITE_USE_MOCK=false`）

已在本地启动真实 **MySQL 8.4 + Go 主应用 + Go 多语言评测 Worker（`worker-1`）+ Vite 前端（`npm run dev:real`）**，通过浏览器全流程验证学生、教师、管理员三条主链路，全程 **0 控制台报错、0 HTTP 5xx 错误**：

| 角色 | 实测路径 | 实测结果 | 真实联调截图 |
| :--- | :--- | :--- | :--- |
| 匿名 / 登录 | 访问 `/login` 登录 `student` | 会话 Cookie + `csrf_token` 下发成功，服务端时间校准正常 | ![登录](integration-screenshots/01-login.png) |
| 学生（练习） | 打开 `#1 两数之和` 提交 C++17 代码 | 真实编译评测返回 **AC（全部 5 点通过，峰值 CPU 1ms / 1.81MB）**；#1–#2 公开样例支持查看差异，#3–#5 隐藏点屏蔽输出（BR-08） | ![练习AC](integration-screenshots/02-practice-ac.png) |
| 学生（考试） | 进入进行中考试并提交 Python 3 代码 | 服务端倒计时校准正常；真实评测 **AC**，界面严格执行 `VERDICT_ONLY` 不显示测试点表格（BR-12） | ![考试入口](integration-screenshots/03-exam-entry.png) ![考试AC](integration-screenshots/04-exam-verdict-only.png) |
| 教师 | 题目版本编辑器与考试成绩汇总 | `READY` 版本冻结不可原位编辑；成绩页实时汇总 `张同学 40 分`、`李同学 未进入 0 分` | ![版本编辑器](integration-screenshots/05-teacher-version.png) ![成绩汇总](integration-screenshots/06-teacher-grades.png) |
| 管理员 | 评测运维队列与账户管理 | 实时展示 `worker-1` 执行的全部 3 条真实提交与租约时间；4 个账户状态正常；退出后会话记录在 MySQL 中即时撤销 | ![评测运维](integration-screenshots/07-admin-ops.png) ![账户管理](integration-screenshots/08-admin-users.png) |
