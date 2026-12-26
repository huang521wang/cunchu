# 项目常驻规则（AGENTS.md）

> 用户特别注释（2026-10-17，永久生效）：
> **「加强后续的任务全部都不准降低标准来通过检查，全部要以正常或者高标准来通过。」**
>
> 用户严重注释（2026-10-18，永久生效）：
> **「后续的所有程序要注意防呆。」**

## 强制规则

1. **测试标准只升不降**：任何改动导致测试失败时，只允许修代码或补测试，**绝对不允许**放宽断言、删除断言、缩小测试范围、跳过测试来"通过"。
2. 检查一律按正常或更高标准执行：单元测试、端到端测试、实机验证、模型链接与兼容性检查，全部要真实通过。
3. 遇到偶发/并行问题（如随机端口碰撞），用重试、隔离等手段解决，保持原断言强度，不能把严格断言改成宽松断言。
4. 每次改动后跑全套测试（node --test + npx playwright test），并把真实结果报告给用户。
5. **防呆（mistake-proofing）**：所有功能都要防用户误操作和并发重复操作——
   - 连点按钮/重复请求不得造成重复执行（启动、提交、创建都要去重或加忙态）
   - 危险操作要有明确状态提示或二次确认，操作进行中要有"进行中"状态
   - 用户可能误点的操作要禁用或引导（组件缺失时不显示可点的按钮）
   - 关键操作完成后给出清晰结果（成功/失败/原因），不让用户猜

## 项目速览

- 工作台应用：Node/Express 后端（`app/server/server.js`、`app/server/store.js`）+ React 前端（`app/web/`），数据在 `D:\long.app\data\db.json`，服务端口 8787。
- 本地模型（全部在 `D:\DeepSeek-R1-7B`，绝不下载到 C 盘）：DeepSeek-R1-7B(8080)、千问7B(8081)、Coder7B(8082)、VL-3B(8083)、Whisper。
- 测试：后端 `node --test`（约 100 项）、端到端 `npx playwright test`（约 86 项，e2e 用 NO_AUTOSTART=1 绝不碰真机模型）。
- 用户数据红线：不删游戏/用户数据；下载只去 D/E 盘；git 提交需用户批准。

## 【备份新规】（阿珑 2026-10-21 钦定，永久生效）
- 备份 = **D 盘版本包**：`D:\AI助手备份\AI助手vX.XX.zip`（git archive 全跟踪文件，天然不含账号/密钥/数据），包内第一入口 `docs/功能分类索引.md`（一个文件夹对应一个功能）。
- GitHub 照常上传，但仓库结构=**版本文件夹优先**（阿珑 2026-10-21 补充）：顶层是 `AI助手vX.XX/` 版本主夹，里面按功能分文件夹（发布工具 tools/发布github.mjs 自动生成）；E 盘裸仓库继续作为开发主线镜像。
- 任何密钥/口令/token/账号标识**永不写入**被跟踪文件；需要引用时写"问阿珑/见本机知识库条目"。
- 发版流程追加一步：commit+push backup 后 `git archive` 出 D 盘版本包。

## 【三端适配架构地图与标注规范】（给所有模型含千问 3.8 Flash 速查）

> 阿珑 2026-12-26 特别要求：所有三端代码必须打上清晰标注，保证日常用的千问 3.8 Flash 一眼看懂、改不串台。

1. **三端判定唯一真源**：`app/web/src/lib/device.ts`
   - `phone`（手机端，iPhone 17 Pro / 安卓手机）→ `<html data-device="phone">`，显示底部 Dock，隐藏 `dev/consulting/design/materials/screen`。
   - `pad`（平板端，红米 KPad / iPad）→ `<html data-device="pad">`，无底部 Dock，保留办公模块、隐藏本机 `screen`。
   - `pc`（电脑端，Windows 游戏本）→ `<html data-device="pc">`，全 14 模块 + `Esc` 收起右侧工具箱。
   - 横竖屏属性：`<html data-orient="portrait|landscape">`；React 组件一律用 `useDevice()`，不要把端判断写死。
2. **端专属功能硬隔离插槽**：`app/web/src/lib/deviceFeatures.ts`
   - 新增手机独占功能放 `app/web/src/features/phone/`、平板独占放 `features/pad/`、电脑独占放 `features/pc/`，并在 `DEVICE_FEATURES` 登记 `platforms`。
   - 未命中 `platforms` 的端**不渲染、不加载 JS、零样式干扰**。
3. **代码标注锚点规范**：搜索 `三端适配` 即可定位全部三端逻辑，严禁跨端混写样式或删改老手机兼容接口。
4. **同步更新与本地模型自动识别**：
   - 版本与自动更新：`GET /api/version` + `app/web/src/lib/updater.ts`（构建自动生成 `dist/version.json`）。
   - 本地模型自动发现：`app/server/model-scanner.js`（只扫 D/E 盘，绝不扫 C 盘；自动归并分片 GGUF、配对 `mmproj`、防冲突分端口、一键启动）。

## 【月虹桌宠架构地图】（v1.76 · 给所有模型含千问 3.8 Flash 速查）

- **唯一源码**：`pet/main.js`、`pet/index.html`、`pet/tools/fg-helper.ps1`、`pet/sync-portable.mjs`（详见 `pet/README-桌宠架构地图.md`，搜索 `[桌宠升级` 即定位全部模块）。
- **同步到运行目录**：`node pet/sync-portable.mjs`（同步到 `D:\月虹桌宠`，自动备份旧文件、绝不删旧，支持 `--target E:\月虹桌宠便携` 便携导出）。
- **后端联动**：`GET /api/pet/summary`（轻量 <2KB）+ `GET /api/pet/status`（优先 `pet.pid` 毫秒探活）。

