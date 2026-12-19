# UI 打磨方案 · 豆包化 v1.68（阿珑 2026-12-18 批准）

> 本文件是批准方案的单独留档，便于对照与回退。
> 动工前的原文件备份：`theme.css.bak-v1.67`、`pages/Assistant.tsx.bak-v1.67`、`components/common.tsx.bak-v1.67`（同目录）。
> 回退方法：删掉 theme.css 末尾「v1.68」层并用 .bak 覆盖对应文件即可，零功能依赖。

## Context

D:\long.app 工作台（v3 形态：整屏聊天 + 右侧工具箱）向"豆包感"靠：点击有回弹、出现有动画、布局整齐留白大方。已拍板：**保留藕粉低饱和色系；全套微动效；功能/内容/接口/测试钩子一律不动**。

## 一、手感（灵动性）

1. **全站按压反馈**：给所有可点元素补 `:active`（现在只有 `.btn` 有）：`.icon-btn / .link-more / .quick-btn / .leaf-btn / .toolbox-tab / .tab / .jump-bottom / .chat-digest / .day-clear / .topbar-logo / .model-menu-item / .branch-chip / .flower / .thought-item / persona-card`——scale(0.96~0.97)+亮度微调 0.12s；同时补上触屏唯一反馈。
2. **工具箱抽屉滑动化**：`.assistant-layout` 用 grid-template-columns 过渡，桌面开抽屉聊天栏平滑让位；≤1100 全屏态右滑入+淡入；tab 切换微动。
3. **出现/消失不硬闪**：回到底部（淡入上浮）、确认卡 `.memory-confirm`（滑入 0.22s）、模态遮罩淡入统一。
4. **修"正在打字"动画**：`.paw-thinking` 现 keyframes 用了无效的 content 属性（静止文字）→ 换成真正跳动的爪印动画。
5. **Toast 退场**：common.tsx 加 closing 态约 6 行纯交互（可单独回退）。

## 二、豆包式整洁（布局收纳）

1. **顶栏三段式**：左 🐾+标题 / 中模型芯片（单行省略号）/ 右设置+工具箱；不再折散多行。testid 全保留。
2. **聊天区增高**：内滚 420px → 桌面 `min(62vh,720px)`、手机 60vh；保留内滚结构（吸底逻辑不动）。
3. **回复下三枚按钮收纳**：改浅色小胶囊组、12px、弱化常驻（触屏需要，留而弱）。
4. **字号归级**：聊天/顶栏/工具箱区 11.5/12.5/13.5 归进 12/13/14/16 四级。
5. **间距 8 格化**：聊天流、卡头、确认卡、输入行 gap/margin 对齐 8 倍数。
6. **手机清杂**：去掉侧栏时代遗留 `padding-bottom:80px` 幽灵留白；输入行📷/🎬/输入/发送收一行；tab 徽章红点 `#ff5f81` 换主题变量。
7. 滚动条/选中圆角/hover 抬移幅度全站统一数值。

## 三、边界

- 主战场：`app/web/src/theme.css` 尾部追加「v1.68 豆包手感与整洁」层（约 200~260 行，纯类选择器，无 !important）。
- `Assistant.tsx` 只动 className 与纯布局包裹层，零逻辑/零接口/零 testid 变化。
- 不碰服务端、不碰数据、不碰文案。

## 四、验收

1. 后端单测全绿 + Playwright e2e 全量（重点：chat 吸底、确认卡、工具箱、手机无溢出断言）。
2. 8899 预览实例（数据副本）出「桌面 1440/手机 390 × 浅/暗」改前后对比截图 + 工具箱滑动连续帧。
3. 阿珑实机过目给口令 → 提交 v1.68 → 推 backup；手机单文件版随后按现行打包脚本同步重出。

## 附：同批还挂着的历史待提交（口令前不动）

课表+手机适配（XxtTimetable.tsx / Study.tsx / theme.css 对应段 / xxt.spec.ts）、`chat-gate6.ps1` 存档、《手机使用卡片.md》。

---
## 追加记录（2026-12-18 晚）

实际优化对象改为**线上茉莉单文件版**（阿珑点名"优化电脑现在的版本"）。交付物：
- 打磨层源码：`app/web/polish/ui-polish-v1.css`（v1 手感 + v2 PC布局，两批都在这一个文件）
- 幂等注入器：`app/web/polish/inject.mjs`（可重复跑；首次自动备份 dist 原件为 `index.html.bak-polish`）
- v2 内容：PC（≥1101px）正文居中阅读列 880px；工具箱改右侧悬浮玻璃抽屉（top56 避开顶栏，开时正文列自动左移留 214px 净空，带缓动）；聊天区增高；手机端≤1100 不受影响。
- 回退：还原 `dist/index.html.bak-polish`，或删 `<style id="ui-polish-v1">` 段。
- ⚠️ 已警告阿珑：`npm run build:web`/e2e 会用 11 月 React 版覆盖线上茉莉版；两套前端待合流。
