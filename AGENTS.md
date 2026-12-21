# 表单与问卷（Forms）— DooTask 插件

可视化表单与问卷收集系统，支持内置模板、条件显示逻辑、对外免登录公开填写与二维码、实时统计看板以及回复一键转 DooTask 任务。appid `forms`，TanStack Start 单镜像全栈，遵循 DooTask 应用协议 v2（主程序 `>= 1.11.0`，`@dootask/tools` 3.x）。

## 本地参考：先读本地，别联网

查 DooTask API / 约定 / 主程序行为时优先读本机源码，**别上网搜 DooTask**：

| 代表词 | 用途 | 本机本地路径 | 在线仓库（clone 源） |
| --- | --- | --- | --- |
| `ref:dootask` | 主程序源码（含 `docs/microapp-window/contract.md`） | `/home/coder/workspaces/dootask` | `kuaifan/dootask`（公开） |
| `ref:tools` | `@dootask/tools` 3.x 前端库 + Go/Node/Python SDK | `/home/coder/workspaces/dootask-tools` | `dootask/tools`（公开） |
| `ref:appstore-docs` | 官方插件开发文档 `apps/_/README_CN.md` | `/home/coder/workspaces/dootask-appstore/appstore/apps/_/README_CN.md` | `dootask/appstore`（私有） |
| `ref:crm` | 同栈样板·TanStack Start | `/home/coder/workspaces/dootask-plugins/crm` | `dootask/crm`（公开） |
| `ref:meeting-room` | 3.x tools / 公开页 / OpenAPI / ai-kb 标杆 | `/home/coder/workspaces/dootask-plugins/system-plugins/meeting-room` | — |

## 雷区（踩了就 404 / 鉴权失败 / 装不上）

- **basePath 四处必须一致**，全是 `/apps/forms`：`src/vite.config.ts` 的 `base: '/apps/forms/'`、`src/src/router.tsx` 的 `basepath: '/apps/forms'`、`0.1.0/nginx.conf` 的 `location`、`0.1.0/config.yml` 的 `menu_items.url`。
- `src/vite.config.ts` 的 `nitro({ baseURL: '/' })` 必须保持 `'/'`，对齐 `0.1.0/nginx.conf` 剥前缀转发 `/apps/forms/assets/` → `http://forms:3000/assets/`。
- 容器监听 **3000**、不对外暴露端口；nginx 上游写显式端口 `http://forms:3000`。
- SQLite 单例必须挂在 `globalThis[Symbol.for('forms.db.singleton')]` 并开启 WAL，持久化卷挂载 `/app/data`。
- **鉴权分离与文件上传**：`/apps/forms/f/*` 与 `/apps/forms/api/public/*`（含 `/api/public/:token/upload`）免登录，严格校验表单状态/访问模式/密码/限额/截止时间/必填与字段类型；上传文件落盘 `/app/data/uploads/`，拦截危险扩展名，宿主页下载走 60 秒短时签发令牌 `/api/downloads/:token` + `@dootask/tools` 的 `download(url)`，`0.1.0/nginx.conf` 配置 `client_max_body_size 64m;`。其余 `/apps/forms/api/*` 必须校验 `Authorization: Bearer <dta_...>` 并通过 `DooTaskClient` 调 `users/info` 反查身份。
- **UI 与主程序对齐**：`chrome: immersive`，`body` 透明，`html` 的 `color-scheme` 跟随主题，语言完全自动跟随主程序（`?lang=` + `getLanguage()` + `onLanguageChange()`，不放置手动语言切换按钮），仅使用 DooTask 主题 token（主题绿），监听 `getCapsuleRect` / `onCapsuleChange` / `getSafeArea` / `onSafeAreaChange` / `onNativeBack`，绝不用 CSS `env(safe-area-inset-*)`。
- **机器人通知与角标闭环**：首次登录访问工作台或保存/订阅表单时后台异步调用 `ensureBot()` 自动发现/创建「表单与问卷」机器人并缓存 `bot_token` 到 `sys_settings`，确保外部免登录游客提交也能主动推送 Markdown 通知，并调用 `setAppBadge` 更新订阅人菜单未读角标（`badge_clear_on_open: true`）。
- **AI 助手集成**：变更后端接口或用户能力时同步维护 `0.1.0/openapi.yaml` 与 `ai-kb/`。

## 命令

```bash
cd src && pnpm install && pnpm dev                                # 本地开发（脱离宿主自动降级）
cd src && npx tsc --noEmit && pnpm test && pnpm build             # 类型检查 + 单测 + 生产构建
/home/coder/workspaces/dootask-skills/skills/create-plugin/scripts/build_image.sh /home/coder/workspaces/dootask-plugins/forms 0.1.0
/home/coder/workspaces/dootask-skills/skills/create-plugin/scripts/upload_to_appstore.sh /home/coder/workspaces/dootask-plugins/forms 0.1.0 kuaifan
doo app install community_kuaifan_forms
doo app containers community_kuaifan_forms
doo app call community_kuaifan_forms whoami
```

## 目录

`src/` 源码 + Dockerfile；`0.1.0/` 版本目录（`config.yml`/`docker-compose.yml`/`nginx.conf`/`openapi.yaml`/`CHANGELOG*.md`）；`ai-kb/` AI 知识库；`.build.yml` 构建配置。
