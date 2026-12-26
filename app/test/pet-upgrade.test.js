/**
 * 月虹桌宠 v2.0 全面升级（v1.76）后端联动 + 深度学习搜索引擎 + 便携同步 + 静态架构验收单测
 * 所有临时目录严格落在 D 盘（遵守 02-习惯与规矩/disk，绝不写 C 盘）
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { Store } from '../server/store.js';
import { createApp } from '../server/server.js';
import { syncPortable } from '../../pet/sync-portable.mjs';
import {
  scoreVideoCandidate,
  scoreSearchResult,
  extractKeyPointsFromBlocks,
  parseDetailedStudyNote,
  renderDetailedMarkdown,
  updateStudyIndex,
  buildDeepAnalysisPrompt,
  sanitizeStudyQuery,
} from '../../pet/study/study-engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PET_SRC = path.resolve(__dirname, '..', '..', 'pet');
const TMP_ROOT = path.resolve(__dirname, '..', '..', '.test-tmp', `pet-upgrade-${Date.now()}`);

test.after(() => {
  fs.rmSync(TMP_ROOT, { recursive: true, force: true });
});

test('桌宠 v2.0 源码语法与关键架构不变量（6级状态机 / 学习书桌与落笔 / 脚底对话框 / 点击手感 / 崩溃自愈 / 零zoom）', () => {
  const mainJs = path.join(PET_SRC, 'main.js');
  const indexHtml = path.join(PET_SRC, 'index.html');

  // 1. main.js 语法校验与核心不变量
  const mainCode = fs.readFileSync(mainJs, 'utf8');
  assert.doesNotThrow(() => new vm.Script(mainCode, { filename: 'main.js' }));
  assert.ok(mainCode.includes('pet-vis.flag'), '启动前应读取 pet-vis.flag 防闪现');
  assert.ok(mainCode.includes('pet.pid'), '主进程应写/清 pet.pid 供后端毫秒探活');
  assert.ok(mainCode.includes('getCursorScreenPoint'), '拖拽应使用主进程原生 DIP 光标坐标');
  assert.ok(mainCode.includes('getDisplayMatching'), '多屏拖拽/漫步应按当前所在显示器夹取边界');
  assert.ok(mainCode.includes('fg-helper.ps1') && !mainCode.includes('fg.ps1'), '应使用常驻 fg-helper.ps1，零 C 盘编译');
  assert.ok(mainCode.includes('stopWalk()'), '拖拽开始必须立刻打断漫步');
  assert.ok(mainCode.includes('TV_CUE:'), '主进程应转发学习引擎实时动作信标 TV_CUE:');
  assert.ok(mainCode.includes("ipcMain.on('search-go'"), '主进程应支持浏览器深度搜索触发');
  // [桌宠升级 v1.76.1] 右键菜单改窗内 HTML 绘制：原生 popUpContextMenu 会被 screen-saver 级置顶窗
  // 盖住形成"看着在、点不动"的交互死区。断言随机制同步升级（旧 1 条通道 → 新 4 条原子 IPC + 禁原生弹层，更严格）
  assert.ok(mainCode.includes("ipcMain.on('pet-ctx-sleep'") && mainCode.includes("ipcMain.on('pet-ctx-corner'"), '主进程应提供打瞌睡/回角落原子 IPC');
  assert.ok(mainCode.includes("ipcMain.on('pet-ctx-focus'") && mainCode.includes("ipcMain.on('pet-quit'"), '主进程应提供聚焦输入框/真退出原子 IPC');
  assert.ok(!mainCode.includes('popUpContextMenu'), '右键菜单不得再用原生 popUpContextMenu（会被置顶窗盖住）');
  // [桌宠升级 v1.76.3] 主进程行为收敛：没学习就不摆书桌、开机不自动播报
  assert.ok(mainCode.includes('交班不再自动开学习引擎') && mainCode.includes('已停用自动开课'), '交班/自习铃不得自动开学习引擎（书桌只在显式上课时出现）');
  assert.ok(!/executeJavaScript\('setTimeout\(\(\)=>window\.speakTasks/.test(mainCode), '开机 3 秒自动播报待办必须取消（阿珑反馈"一打开很多气泡"）');
  assert.ok(mainCode.includes('render-process-gone') && mainCode.includes('unresponsive'), '主进程应有渲染崩溃自动复活自愈');

  // 2. index.html 内联脚本语法校验与核心不变量
  const html = fs.readFileSync(indexHtml, 'utf8');
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m && m[1], 'index.html 应包含内联脚本');
  assert.doesNotThrow(() => new vm.Script(m[1], { filename: 'pet-index.js' }));

  const cssNoComments = html.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/zoom\s*:\s*1\.3/i.test(cssNoComments), '不应再使用 zoom: 1.3 导致高 DPI 坐标偏移');
  assert.ok(html.includes('id="fishA"') && html.includes('id="fishB"'), '应采用双 <video> 缓冲层交叉淡切');
  assert.ok(html.includes('.fan-in:active') && !html.includes('.fan:active'), '扇形按钮应由内层 .fan-in 缩放，防止按下跳回圆心');
  assert.ok(html.includes('id="studyDesk"') && html.includes('id="studyPen"') && html.includes('penWrite'), '应包含学习小书桌与动态落笔记笔记动画');
  assert.ok(html.includes('id="footChat"') && html.includes('id="footInput"') && html.includes('/api/pet/chat'), '应包含脚底直连输入框并接通 /api/pet/chat');
  assert.ok(html.includes('PRIORITY') && html.includes('minHoldMs'), '应包含动作优先级状态机与最短保护时长防冲突');
  assert.ok(html.includes("addEventListener('dblclick'") && html.includes("addEventListener('contextmenu'"), '应支持双击大招与右键菜单优化点击手感');
  assert.ok(html.includes("addEventListener('blur'") && html.includes("addEventListener('pointercancel'"), '拖拽必须有 blur 与 pointercancel 防粘兜底');
  assert.ok(html.includes('stalledTicks'), '应包含视频解码卡死自动恢复看门狗');
  assert.ok(!html.includes('toISOString().slice(0, 10)'), 'todayStr() 不得使用 UTC 导致凌晨差一天');
  // [桌宠升级 v1.76.1] 窗内右键菜单三大防呆不变量（对应修复：右键菜单看着在点不动 + 一次右键重复弹 2~3 次）
  assert.ok(html.includes('function openCtx') && html.includes('ctxLastOpen'), '右键菜单应有只开不 toggle + 420ms 节流去重');
  assert.ok(/menuOpen \|\| ctxOpen/.test(html), '右键菜单打开期间必须并入 evalHit 命中通道（菜单区域绝不点击穿透）');
  assert.ok(html.includes('setTimeout(closeCtx'), '右键菜单应有定时自动收保险（窗外点击传不进页面时兜底）');
  // [桌宠升级 v1.76.1 补丁] "左键菜单点开即死"根因不变量：pet-drag-end 让主进程单方面把窗口设回穿透后，
  // 渲染层 hitOn 若仍停在 true，evalHit 的 on===hitOn 去重会永远不再发 hit-set → 菜单看着在、点击全穿透。
  const setMenuSrc = html.slice(html.indexOf('function setMenu'), html.indexOf('function toggleMenu'));
  assert.ok(setMenuSrc.includes("ipcRenderer.send('hit-set', true)"), 'setMenu 开菜单必须显式接管鼠标（不得依赖 evalHit 补发）');
  assert.ok(/send\('pet-drag-end'\);\s*\n\s*hitOn = false;/.test(html), 'endDrag 发 pet-drag-end 后必须同步 hitOn=false（与主进程实际穿透状态对齐）');
  assert.ok(/body\.addEventListener\('mousedown', \(e\) => \{\s*\n(?:\s*\/\/[^\n]*\n)*\s*if \(e\.button !== 0\) return;/.test(html), '点外收起处理器必须过滤非左键（右键自身 mousedown 会把刚开的窗内菜单秒关）');
  // [桌宠升级 v1.76.2→v1.76.3] 紧凑站位不变量（v1.76.3 按阿珑反馈重调：鱼恢复原尺寸，靠"藏"省地方，不靠"缩"）
  assert.ok(/#fishWrap\{[^}]*width:232px;height:258px/.test(html), '鱼身应保持原尺寸 232×258（v1.76.3 恢复，紧凑靠隐藏不靠缩小）');
  assert.ok(/#footChat\{[^}]*display:none/.test(html) && /#footChat\.show\{display:flex\}/.test(html), 'footChat 必须默认隐藏、.show 才展开');
  assert.ok(html.includes('id="chatChip"') && html.includes('function setFoot'), '应有 💬 迷你胶囊与 setFoot 展开/收起状态机');
  assert.ok(/#bubble\{[^}]*top:204px;left:254px/.test(html), '气泡应紧挨头右（实测头右缘 x=250 → left:254），右列竖排第二项');
  assert.ok(/#studyBadge\{[^}]*top:176px;left:254px/.test(html), '想法徽章应在右列首项（气泡上方），互不遮挡');
  assert.ok(/#crown\{[^}]*top:72px/.test(html), '皇冠必须压兜帽顶（实测帽顶 y≈262，禁止"放风筝"）');
  assert.ok(/#lvchip\{[^}]*bottom:112px/.test(html), '等级芯片应在脚下（实测脚底 y≈396）');
  assert.ok(html.includes('#stage:has(#codePeek.show) #chatChip'), '旁观看板展开时 💬 胶囊必须自动让位，绝不被埋');
  assert.ok(html.includes('function fishPt'), '粒子锚点必须跟随鱼身真实矩形（禁止写死坐标）');
  assert.ok(html.includes('不再随机漫步乱跑') && !/0\.34\) goWalk\(\)/.test(html), '自主节拍不得再随机漫步乱跑（阿珑反馈"一打开就乱跑"）');
  assert.ok(html.includes('固定紧贴鱼头'), '右键窗内菜单必须固定紧贴鱼头落点，不随点击坐标随机飘');
  assert.ok(!/点我互动，脚底框直接问我哦/.test(html), '开机招呼气泡必须取消（阿珑反馈"一打开很多气泡"）');
  // [桌宠升级 v1.76.4] 记观察落盘链路：渲染层 ESM 拿不到 Node 内置模块，必须走主进程 IPC 落盘
  assert.ok(html.includes("ipcRenderer.invoke('pet-save-note'"), '记观察落盘必须走主进程 IPC（渲染层 ESM 拿不到 fs/path）');
  assert.ok(!/require\(path\.join\(__dirname, '\.\.', 'study'/.test(html) && !/await import\(pathToFileURL/.test(html), '渲染层不得直接加载 study-engine(.mjs)');
  assert.ok(mainCode.includes("ipcMain.handle('pet-save-note'") && mainCode.includes('pathToFileURL'), '主进程必须提供 pet-save-note 并以动态 import 加载 ESM');
});

test('深度学习与浏览器搜索引擎: 打分过滤 / 素材压缩 / 7段详细解析 / 5段笔记渲染 / INDEX.md 去重维护', () => {
  // 1. 视频打分：跳过已看、过滤短视频与广告、优选精讲合集
  const seen = new Set(['BV1seen0001']);
  assert.ok(scoreVideoCandidate({ title: 'Python全套教程' }, seen, 'BV1seen0001') < 0);
  assert.ok(scoreVideoCandidate({ title: '高等数学极限30秒短视频', durationSec: 30 }, seen, 'BV1short001') < 0);
  const goodVid = scoreVideoCandidate({ title: '高等数学极限与连续精讲合集', durationSec: 2400 }, seen, 'BV1good0001');
  const adVid = scoreVideoCandidate({ title: '高数广告推广直播回放', durationSec: 1200 }, seen, 'BV1ad000001');
  assert.ok(goodVid > 6 && adVid < 0);

  // 2. 浏览器搜索结果打分：过滤广告跳转、优选知乎/掘金/博客园/B站专栏/官方文档
  assert.ok(scoreSearchResult({ title: '推广课程', url: 'https://www.bing.com/aclick?x=1', snippet: 'test' }) < 0);
  const goodWeb = scoreSearchResult({
    title: 'TCP 三次握手原理详解与常见面试坑总结',
    url: 'https://zhuanlan.zhihu.com/p/123456',
    snippet: '详细解析 SYN、SYN-ACK、ACK 状态流转与序列号同步机制，包含完整抓包图解与常见误区说明。',
  });
  assert.ok(goodWeb >= 9);

  // 3. 素材去噪去重
  const compressed = extractKeyPointsFromBlocks([
    '重复段落测试内容非常清晰完整。',
    '重复段落测试内容非常清晰完整。',
    '   ',
    '第二段重点：lim(x->0) sin(x)/x = 1，这是微积分第一个重要极限。',
  ], 500);
  assert.equal(compressed.split('重复段落测试内容').length - 1, 1, '重复块应自动去重');
  assert.ok(compressed.includes('sin(x)/x'));

  // 4. 详细 7 段解析 + 渲染
  const sampleLlmOut = [
    'SUMMARY: 重要极限是微积分求导与求极限的核心工具，包含 sin(x)/x 与 (1+1/x)^x 两类基础模型。',
    'POINTS:',
    '- **第一重要极限**：当 x→0 时，sin(x)/x → 1，常用于消去三角函数零比零型未定式。',
    '- **第二重要极限**：当 x→∞ 时，(1+1/x)^x → e，用于处理 1^∞ 幂指函数极限。',
    '- **等价无穷小替换**：仅在乘除因子中直接替换，加减项中需先验证主部不抵消。',
    'PITFALLS:',
    '- 在加减法中盲目套用等价无穷小替换会导致高阶项丢失而算错系数。',
    '- 忘记检查 1^∞ 型底数是否严格趋于 1。',
    'CARD:',
    '第一重要极限 => sin(x)/x -> 1 (x->0)',
    '等价替换原则 => 乘除可用，加减慎用',
    'MEMORIES:',
    '阿珑的月虹自学习得：等价无穷小替换在乘除中直接用，加减中要先看泰勒主部是否抵消。',
    '阿珑的月虹自学习得：第一重要极限 sin(x)/x=1 用于化简三角未定式。',
    'KB: 高数重要极限核心口诀|乘除用等价，加减看抵消；sin(x)/x 趋于 1，(1+1/x)^x 趋于 e。',
    'WISH: 泰勒展开公式;洛必达法则适用条件',
  ].join('\n');

  const parsed = parseDetailedStudyNote(sampleLlmOut);
  assert.ok(parsed);
  assert.ok(parsed.summary.includes('重要极限'));
  assert.ok(parsed.points.includes('等价无穷小替换'));
  assert.ok(parsed.pitfalls.includes('加减法'));
  assert.ok(parsed.card.includes('第一重要极限'));
  assert.equal(parsed.memories.length, 2);
  assert.equal(parsed.kb.worthy, true);
  assert.equal(parsed.wish.length, 2);

  const md = renderDetailedMarkdown(
    {
      mode: 'search',
      kw: '高等数学 极限',
      title: '高等数学 极限（深度研报）',
      progressLabel: '100%',
      references: [{ title: '高数精讲', url: 'https://example.edu/math', snippet: '公式汇总' }],
      rawExcerpts: '原始摘录内容',
    },
    parsed,
  );
  assert.ok(md.includes('## 一、核心主题与一句话总结'));
  assert.ok(md.includes('## 二、详细知识点与实操拆解'));
  assert.ok(md.includes('## 三、重点与易错点'));
  assert.ok(md.includes('## 四、结构化知识卡片'));
  assert.ok(md.includes('## 六、参考来源'));

  // 5. 提示词完整性与索引去重更新
  assert.ok(buildDeepAnalysisPrompt('video').includes('PITFALLS:'));
  assert.ok(buildDeepAnalysisPrompt('search').includes('SUMMARY:'));
  assert.equal(sanitizeStudyQuery('  Python\n异步\t编程  '), 'Python 异步 编程');

  const studyDir = path.join(TMP_ROOT, 'study-idx');
  updateStudyIndex(studyDir, { date: '2026-12-26', mode: 'video', title: '高数极限', file: '2026-12-26-math.md', summary: '重要极限' });
  updateStudyIndex(studyDir, { date: '2026-12-26', mode: 'search', title: 'TCP原理', file: '2026-12-26-tcp.md', summary: '三次握手' });
  updateStudyIndex(studyDir, { date: '2026-12-26', mode: 'video', title: '高数极限', file: '2026-12-26-math.md', summary: '重要极限更新' });
  const idxContent = fs.readFileSync(path.join(studyDir, 'INDEX.md'), 'utf8');
  assert.equal(idxContent.split('2026-12-26-math.md').length - 1, 1, '同文件名索引应去重更新');
  assert.ok(idxContent.includes('2026-12-26-tcp.md'));
});

test('syncPortable: 硬拒绝 C 盘，且能干净同步 app + tools + study-engine(tv.mjs) 并自动保留备份', () => {
  assert.throws(() => syncPortable('C:\\IllegalPet', { silent: true }), /C 盘禁区/);

  const portableDir = path.join(TMP_ROOT, 'portable-pet');
  fs.mkdirSync(path.join(portableDir, 'runtime'), { recursive: true });
  syncPortable(portableDir, { silent: true });

  assert.ok(fs.existsSync(path.join(portableDir, 'app', 'main.js')));
  assert.ok(fs.existsSync(path.join(portableDir, 'app', 'index.html')));
  assert.ok(fs.existsSync(path.join(portableDir, 'tools', 'fg-helper.ps1')));
  assert.ok(fs.existsSync(path.join(portableDir, 'tv', 'tv.mjs')), '应同步深度学习引擎到 tv/tv.mjs');
  assert.ok(fs.existsSync(path.join(portableDir, 'autostart-pet.vbs')));

  syncPortable(portableDir, { silent: true });
  const appFiles = fs.readdirSync(path.join(portableDir, 'app'));
  assert.ok(appFiles.some((f) => f.startsWith('main.js.bak-')), '覆写前必须自动备份旧文件');
});

test('后端 /api/pet/chat 脚底对话 + /api/pet/study-cue 实时信标 + /api/pet/summary + pet.pid 毫秒探活', async () => {
  const dataDir = path.join(TMP_ROOT, 'data');
  const petDir = path.join(TMP_ROOT, 'pet-home');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(petDir, { recursive: true });
  fs.writeFileSync(path.join(petDir, 'pet.pid'), JSON.stringify({ pid: process.pid }), 'utf8');
  fs.writeFileSync(path.join(petDir, 'pet-vis.flag'), 'show', 'utf8');

  process.env.PET_DIR = petDir;
  process.env.NO_AUTOSTART = '1';
  const store = new Store(dataDir);
  store.load();
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  store.db.data.tasks.push(
    { id: 't1', seq: 1, title: '明天任务', date: '2099-01-01', priority: 'mid', done: false, doneAt: null, createdAt: '', updatedAt: '' },
    { id: 't2', seq: 2, title: '今天到期任务', date: todayStr, priority: 'high', done: false, doneAt: null, createdAt: '', updatedAt: '' },
  );
  store.db.data.memories.push(
    { id: 'm2', seq: 2, branch: 'preference', text: '钉住核心记忆', pinned: true, source: 'manual', weight: 5, createdAt: '', updatedAt: '' },
  );
  store.db.data.lessonNotes.push(
    { id: 'ln1', seq: 1, title: '高数极限精讲', course: '高等数学', date: todayStr, status: 'done', summary: '第一重要极限与等价无穷小', createdAt: today.toISOString(), updatedAt: today.toISOString() },
  );
  store.db.data.chatMessages.push(
    { id: 'c1', seq: 1, role: 'user', content: '📺 看了一节高数', createdAt: '', updatedAt: '' },
    { id: 'c2', seq: 2, role: 'assistant', content: '阿珑真棒，继续加油！', createdAt: '', updatedAt: '' },
  );
  store.save();

  const app = createApp(store);
  const srv = http.createServer(app);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const post = async (p, body) => {
    const r = await fetch(`${base}${p}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };

  try {
    // 1. /api/pet/summary 轻量摘要与学习笔记统计
    const rSum = await fetch(`${base}/api/pet/summary`);
    assert.equal(rSum.status, 200);
    const rawText = await rSum.text();
    assert.ok(rawText.length < 2600, `摘要应轻量，实际 ${rawText.length}B`);
    const sum = JSON.parse(rawText);
    assert.equal(sum.ok, true);
    assert.equal(sum.today, todayStr);
    assert.equal(sum.dueCount, 1);
    assert.equal(sum.recentNotes.length, 1);
    assert.equal(sum.recentNotes[0].title, '高数极限精讲');

    // 2. /api/pet/status 通过 pet.pid 毫秒级识别存活 PID
    const t0 = Date.now();
    const rSt = await fetch(`${base}/api/pet/status`);
    const cost = Date.now() - t0;
    const st = await rSt.json();
    assert.equal(st.running, true);
    assert.equal(st.pid, process.pid);
    assert.ok(cost < 1000);

    // 3. 脚底对话快捷记任务 & 记备忘
    const addT = await post('/api/pet/chat', { text: '记任务：晚上背 30 个英语四级单词' });
    assert.equal(addT.status, 200);
    assert.equal(addT.body.action, 'task-added');
    assert.ok(store.db.data.tasks.some((t) => t.title.includes('英语四级单词')));

    const addM = await post('/api/pet/chat', { text: '记备忘：明天带实验报告' });
    assert.equal(addM.status, 200);
    assert.equal(addM.body.action, 'memo-added');
    assert.ok(store.db.data.memos.some((m) => m.text.includes('实验报告')));

    // 4. 脚底对话查今日清单
    const listT = await post('/api/pet/chat', { text: '今日清单' });
    assert.equal(listT.status, 200);
    assert.equal(listT.body.action, 'tasks');
    assert.match(listT.body.reply, /待办共 3 件/);

    // 5. 脚底对话触发浏览器深度搜索与听课
    const sGo = await post('/api/pet/chat', { text: '搜一下 TCP 三次握手' });
    assert.equal(sGo.body.action, 'search');
    assert.equal(sGo.body.kw, 'TCP 三次握手');

    const lGo = await post('/api/pet/chat', { text: '去学 线性代数' });
    assert.equal(lGo.body.action, 'study');
    assert.equal(lGo.body.kw, '线性代数');

    // 6. 实时学习信标 study-cue → 同步反映到 summary 与脚底查学习进度
    const cueR = await post('/api/pet/study-cue', {
      phase: 'note',
      mode: 'video',
      topic: '线性代数入门',
      detail: '记笔记：矩阵乘法与行列式',
      progress: 48,
    });
    assert.equal(cueR.status, 200);
    assert.equal(cueR.body.study.phase, 'note');

    const sum2 = await (await fetch(`${base}/api/pet/summary`)).json();
    assert.equal(sum2.study.active, true);
    assert.equal(sum2.study.phase, 'note');
    assert.equal(sum2.study.progress, 48);

    const prog = await post('/api/pet/chat', { text: '学习进度' });
    assert.equal(prog.body.action, 'study-status');
    assert.match(prog.body.reply, /矩阵乘法/);
  } finally {
    await new Promise((r) => srv.close(r));
    delete process.env.PET_DIR;
  }
});
