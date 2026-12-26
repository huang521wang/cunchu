# 月虹桌宠 v2.0 架构地图（v1.76.1 · 给阿珑 & 千问 3.8 Flash 速查）

> 全项目统一标注关键字：`[桌宠v2` / `[桌宠升级`，搜索关键字即可定位所有模块。

## 1. 源码与运行副本关系
- **唯一源码真相**：`D:\long.app\pet\`（`main.js`、`index.html`、`study\study-engine.mjs`、`tools\fg-helper.ps1`、`sync-portable.mjs`）
- **运行目录**：`D:\月虹桌宠\`（由 `node D:\long.app\pet\sync-portable.mjs` 一键同步，覆写前自动备份 `.bak-*`，绝不删旧）
- **便携搬家**：`node D:\long.app\pet\sync-portable.mjs --target E:\月虹桌宠便携`（可选 `pet.config.json` 自定义 `petHome` / `workbenchUrl` / `fgPollSec`）

## 2. v2.0 十大能力落点速查
| 编号 | 能力 | 对应代码位置 |
|---|---|---|
| 1 & 5 | 41+ 全量动作高可见度编排 + 舞台聚焦弹跳与粒子 | `pet/index.html`（`CLICKS` / `DBL_CLICKS` / `FUN` / `LEISURE` / `spawnFx` / `setBodyPose`） |
| 2 | 动作与移动连贯衔接（30fps 缓入缓出漫步 + 到达衔接闲玩） | `pet/main.js`（`pet-walk` smoothstep）+ `pet/index.html`（`goWalk` → `pet-arrived` → `performIdlePlay`） |
| 3 | 学习小书桌（台灯 + 动态落笔笔记本 + 听课/记笔记/搜索/思考四态） | `pet/index.html`（`#studyDesk` / `#studyBadge` / `applyStudyCue`） |
| 4 | 6 级优先级动作仲裁状态机（绝不冲突、绝不抽搐、最短保护期） | `pet/index.html`（`PRIORITY` + `play(src, once, { priority, minHoldMs })`） |
| 6 | 脚底直连输入框（直接询问柳月虹 + 快捷指令 + 同步主聊天记录） | `pet/index.html`（`#footChat`）+ `app/server/server.js`（`POST /api/pet/chat`） |
| 7 | 点击手感优化（单击不重样+星光、双击大招、连戳彩蛋、右键**窗内**菜单） | `pet/index.html`（`makeShuffleBag` / `dblclick` / `contextmenu` → `openCtx`/`closeCtx`）+ `pet/main.js`（`pet-ctx-sleep/corner/focus`、`pet-quit`） |
| 8 | 稳定性与工作台连接性（18s 心跳指示灯、断线重连、视频卡死看门狗、渲染崩溃自动复活） | `pet/main.js`（`render-process-gone` / `unresponsive`）+ `pet/index.html`（`setConnState` / `stalledTicks`） |
| 9 & 10 | 听课边听边记 + 浏览器深度搜索 + 5 段式详细研报 + 自动维护 `INDEX.md` + 三端同步 | `pet/study/study-engine.mjs`（同步到 `D:\月虹桌宠\tv\tv.mjs`）+ `POST /api/pet/study-cue` |

## 2.1 [桌宠升级 v1.76.1] 右键菜单根治（2026-12-26）
- **病症**：右键菜单"看着在、点不动"，扇形菜单点窗外关不掉悬死。
- **根因**：① 旧版右键借托盘原生弹层，被 `screen-saver` 级置顶窗盖住成交互死区；② 一次右键经 `pointerdown`+`contextmenu` 双路（脚底框处三路）重复发 IPC 连弹叠加；③ 窗外点击传不进页面，页内"点外面关闭"监听收不到。
- **修法**：右键菜单改**窗内 HTML 绘制**（`#ctxMenu`：打瞌睡/回角落/聚焦脚底框/✕ 真退出），彻底弃用原生弹层；`openCtx` 只开不 toggle + 420ms 节流去重；`ctxOpen` 并入 `evalHit` 命中通道（菜单区域绝不点击穿透）；三重自动收保险（8s 定时 + 光标出窗 mouseleave + ESC）；扇形菜单同样加 8s 自动收。`pet-quit` 走 `app.quit()` → before-quit 已有杀 tvProc/fgProc + 清 pet.pid 全清理链。
- **备份锚点**：`pet/main.js.bak-v1761`、`pet/index.html.bak-v1761`；托盘图标右键仍是完整原生菜单（`tray.setContextMenu`），不受影响。

## 2.2 [桌宠升级 v1.76.2] 紧凑站位（2026-12-26）
- **诉求**：桌宠"站"的地方太大——缩小占位、能藏的藏起来、改成点击出现。
- **改法**（纯渲染层，main.js 窗口几何/拖拽/命中链路零改动）：
  - 鱼身 232×258 → **176×196**（占地缩小约 42%），`bottom:40px` 下沉贴底。
  - **脚底输入框默认隐藏**（`#footChat` display:none），新增右下角 **💬 迷你胶囊**（`#chatChip`，38px 圆、角标圆点=工作台连接状态）点击展开；展开入口=胶囊/右键菜单「聚焦脚底对话框」/`focus-foot-input` IPC；收起出口=再点胶囊/点外/ESC/**60 秒无输入自动收**（输入中或对话中绝不收，`setFoot` 状态机）。
  - 胶囊聚焦防呆：mousedown `preventDefault`（防默认焦点转移抢走输入框焦点）+ 60ms 延迟补焦。
  - **气泡下移贴鱼头**（`bottom:246px`、左右 74px 收窄），等级/电视芯片挪**左上角**竖排，旁观看板挪**右上角**，学习书桌缩到 224×72 随鱼下沉。
  - 粒子锚点改 `fishPt()` 跟随鱼身真实矩形（9 处写死坐标全部清除）。
  - 扇形菜单圆心随鱼腹下移到 (224,410)、半径收小（±106/−98），按钮 54→48px，仍全部在窗内。
- **验证**：pet 单测 4/4（新增 6 条紧凑不变量断言）+ CDP 真机 15/15（COMPACT-ALL-PASS：默认隐藏/胶囊展开聚焦/ESC 收起/气泡位/新几何左键右键/扇形全在窗内/粒子锚点）+ 菜单 16 项冒烟复跑通过。
- **回滚锚点**：`git cat-file blob 0189dcad9d473a894daf4ccc770fcf330c1ad6d4`（v1.76.1 状态 index.html 字节级快照）。

## 2.3 [桌宠升级 v1.76.3] 布局重调（2026-12-26，按阿珑 7 条截图反馈）
- **鱼身恢复原尺寸 232×258**（v1.76.2 缩太小被否；紧凑靠"藏"不靠"缩"）。
- **竖排贴鱼序**（自顶向下，互不遮挡、间隙确定）：气泡(底 y=110) → 学习徽章(底 y=138) → 皇冠(y148) → 鱼(y162~420) → 书桌(仅上课时，鱼坐桌后) → 电视条/等级芯片(鱼脚下居中竖排)。表情微章贴鱼头右侧（fishWrap 内 top:6 right:44），不再悬空。
- **书桌只在上课时出现**：交班 auto→her 与 90 分钟自习铃**不再自动开学习引擎**（只轻声提醒）；显式上课（扇形听课/脚底指令/托盘/接口）才摆桌。
- **开机安静化**：取消 3s 待办播报与 900ms 招呼气泡；碎碎念 18s→5min 且概率下调；记忆碎碎念概率减半；**自主节拍不再随机漫步乱跑**（原地动作/创造/回看保留）。
- **右键窗内菜单固定落点**：鱼头正上方居中（底边离鱼顶 6px），不再跟点击坐标随机飘。
- 验证：单测新增/更新 12 条不变量全绿 + CDP 真机 13/13（V1763-ALL-PASS，含 7 条反馈逐条验收）。

## 2.4 [桌宠升级 v1.76.4] 记观察落盘根治（2026-12-26）
- **病症**：点「📝记观察」报"连不上工作台"，`study/` 目录里一条旁观笔记都没有——保存程序从未被触及。
- **根因（两层）**：① 渲染层 `require()` 加载 ESM(.mjs) 抛 ERR_REQUIRE_ESM；② 改动态 `import()` 仍失败——**渲染层 ESM 拿不到 Node 内置模块（fs/path）**，nodeIntegration 不覆盖渲染层 ESM。异常被外层 catch 误报成"连不上工作台"。
- **修法**：落盘改走主进程 IPC `pet-save-note`（主进程 `import()` 是标准 Node ESM，内置模块齐全；study-engine 路径双布局兼容 pet/study 与 ../study）；渲染层只 `ipcRenderer.invoke`；独立 try/catch 诚实报错（落盘失败只报落盘）。
- **链路**：点评 → `POST /api/pet/code-observe` → 主进程 `recordCodeObservation` → `study/旁观-*.md` + INDEX.md + 同步 `/api/lessonNotes`、`/api/documents`（离线静默不阻断）。
- **验证**：CDP 真机 4/4（NOTE-LINK-OK：.md 落盘、INDEX 登记、气泡诚实回报、无误报）；单测 3 条新不变量。

## 2.5 [桌宠升级 v1.76.5] 贴鱼精调（2026-12-26，按阿珑截图反馈 4 条）
- **测量先行**：canvas alpha 扫描实测精灵轮廓——光环顶 y=208、**兜帽顶 y≈262**、头右缘 x=250、脚底 y=396（fishWrap 232×258 @ bottom:116）。所有锚点按实测像素落，不再目测。
- **皇冠**：`top:72px` 压兜帽顶 4px（原 top:-14 悬在光环上="放风筝"）。
- **头部右侧列**（left:254 = 头右缘+4，竖排互不遮）：想法徽章(top:176) → 气泡(top:204，去掉向下箭头) → 旁观看板(top:284)。看板展开时气泡限 3 行（`:has()` 规则）不盖板。
- **脚下排**：等级芯片 `bottom:112px` 居中贴脚（y403）；💬 胶囊在等级右侧同排（left:306）；电视条在等级左侧同排。看板展开时胶囊 `:has()` 自动下让一排（bottom:64）防被埋。
- 验证：CDP 截图目检 + 10/10 间距断言（VISUAL-ALL-PASS，含"皇冠压帽顶/气泡贴头右/右列互不遮/脚下排/胶囊让位"）；单测 5 条新不变量。

## 3. 脚底对话框支持的话术示例
- `记任务：晚上复习高数极限`
- `记备忘：明天带 U 盘`
- `今日清单` / `学习进度`
- `去学 Python 装饰器` / `开始学习`
- `搜一下 TCP 三次握手详解`（触发浏览器多源深度搜索并写详细研报）
- 任何自然提问（直接走柳月虹人设 + 记忆树 + 待办与最新笔记上下文回答）
