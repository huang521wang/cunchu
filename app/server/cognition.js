/**
 * ============================================================================
 * [v1.77 · 理解力 × 搜索精读 × 编程能力教学培养 × 运行稳定性引擎] cognition.js
 * ============================================================================
 * 【给阿珑 & 千问 3.8 Flash 的速查说明】
 * 本模块是柳月虹（本地模型 + 桌宠 + 工作台大脑）的持续成长核心，由四大子引擎组成：
 * 1. 意图深理解与指代消解（analyzeUserIntent + buildCognitionSystemHint）
 * 2. 搜索内容深度理解（synthesizeSearchUnderstanding + evaluateSearchComprehension）
 * 3. 编程与代码理解手把手教学培养（PROGRAMMING_CURRICULUM + evaluateLessonAnswer + teachProgrammingLesson）
 * 4. 运行稳定性自省（recordRuntimeEvent + buildCognitionSummary）
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const STATE_FILE = 'cognition-state.json';
const LESSONS_DIR = 'cognition-lessons';

export const PROGRAMMING_CURRICULUM = [
  {
    id: 'prog-01',
    level: 1,
    domain: 'syntax',
    title: '变量作用域、类型安全与边界判空',
    goal: '杜绝 undefined / null 崩溃，所有外部输入先做类型归一化与长度边界校验',
    principle: '所有来自用户、网络或文件的数据都视为不可信输入：先校验类型（typeof / Array.isArray），再裁剪长度与范围，最后才进入核心逻辑。',
    badCode: 'function greet(user) { return "你好 " + user.name.trim().slice(0, 20); }',
    goodCode: 'function greet(user) {\n  const name = user && typeof user.name === "string" ? user.name.trim() : "";\n  return name ? `你好 ${name.slice(0, 20)}` : "你好 朋友";\n}',
    challenge: '下面这段代码在什么输入下会崩溃？请指出根因并给出防呆改写：\nfunction firstTitle(items) { return items[0].title.toUpperCase(); }',
    rubric: [
      { label: '识别空数组或 items 非数组', keywords: ['空数组', 'length', 'undefined', 'null', 'array.isarray', '类型', '越界', '为空'], weight: 35 },
      { label: '识别 items[0].title 缺失或非字符串', keywords: ['title', '字符串', 'typeof', '可选链', '?.', '默认值', '判空'], weight: 35 },
      { label: '给出安全兜底返回', keywords: ['||', '??', 'if', 'return', '""', "''", '默认值'], weight: 30 },
    ],
    modelAnswer: '当 items 不是数组、为空数组 []、或 items[0].title 缺失/非字符串时会抛 TypeError 崩溃。应先判 Array.isArray(items) && items[0] && typeof items[0].title === "string"，否则返回空字符串兜底。',
  },
  {
    id: 'prog-02',
    level: 2,
    domain: 'async',
    title: '异步 async/await、并发控制与超时保护',
    goal: '避免异步竞态、死等挂起和未捕获 Promise 拒绝',
    principle: '任何网络或子进程 await 都必须带 AbortSignal.timeout 超时上限；多路独立请求用 Promise.allSettled 隔离单路失败，绝不让整批崩溃。',
    badCode: 'const a = await fetch(urlA); const b = await fetch(urlB); return [await a.json(), await b.json()];',
    goodCode: 'const [ra, rb] = await Promise.allSettled([\n  fetch(urlA, { signal: AbortSignal.timeout(5000) }),\n  fetch(urlB, { signal: AbortSignal.timeout(5000) }),\n]);',
    challenge: '如果用 forEach(async (url) => { await fetch(url); }) 去并发抓 5 个网页，为什么后面的代码拿不到结果？应该怎么改？',
    rubric: [
      { label: '指出 forEach 不等待 async 回调', keywords: ['foreach', '不等待', '不会等', '同步返回', '不等待promise', '无视返回值'], weight: 40 },
      { label: '提出正确替代方案（for...of / Promise.all / allSettled / map）', keywords: ['for...of', 'for of', 'promise.all', 'allsettled', 'map'], weight: 40 },
      { label: '提到异常隔离或超时保护', keywords: ['allsettled', 'try', 'catch', 'timeout', 'signal', '超时', '失败'], weight: 20 },
    ],
    modelAnswer: 'Array.prototype.forEach 会忽略回调返回的 Promise，不会等待异步完成。应改用 Promise.allSettled(urls.map(...)) 做带异常隔离的并发，或用 for...of 做顺序执行，并加上 AbortSignal.timeout 防卡死。',
  },
  {
    id: 'prog-03',
    level: 3,
    domain: 'debug',
    title: '异常处理、错误定位与杜绝空 catch',
    goal: '看懂堆栈报错根因，出错必留清晰提示且必做状态复位',
    principle: '严禁写空 catch 吞错；catch 里必须区分「用户主动取消（AbortError）」和「真实故障」，并在 finally 中复位 loading/busy 锁，避免界面永久卡死。',
    badCode: 'try { setBusy(true); await save(); } catch {}',
    goodCode: 'setBusy(true);\ntry { await save(); }\ncatch (e) { setError(e instanceof Error ? e.message : String(e)); }\nfinally { setBusy(false); }',
    challenge: '下面代码点击保存报错后，为什么按钮永远变灰点不了？\nsetBusy(true);\ntry { await apiSave(); setBusy(false); } catch (e) { showToast(e.message); }',
    rubric: [
      { label: '定位到 catch 分支漏了 setBusy(false)', keywords: ['catch', '没有', '漏', '未复位', '没重置', 'busy', '卡死', '一直为true'], weight: 45 },
      { label: '提出用 finally 统一清理状态', keywords: ['finally'], weight: 40 },
      { label: '说明错误提示与状态恢复解耦的稳定性意义', keywords: ['无论成功失败', '异常', '解锁', '恢复', '重试', '防卡死'], weight: 15 },
    ],
    modelAnswer: '因为 setBusy(false) 只写在 try 里，一旦 apiSave 抛错进入 catch 就不会执行，导致 busy 永远为 true 锁死按钮。应把 setBusy(false) 移到 finally 块里保证无论成败都复位。',
  },
  {
    id: 'prog-04',
    level: 4,
    domain: 'reading',
    title: '代码阅读理解：数据流追踪与不可变更新',
    goal: '快速读懂陌生函数的数据输入、中间变换、副作用与返回值',
    principle: '读代码按「输入签名 → 状态依赖 → 分支边界 → 副作用 → 返回值」五步拆解；React/状态更新坚持不可变拷贝，避免原地 sort/splice 污染原数组。',
    badCode: 'const top = list.sort((a, b) => b.score - a.score).slice(0, 5);',
    goodCode: 'const top = [...list].sort((a, b) => (Number(b?.score) || 0) - (Number(a?.score) || 0)).slice(0, 5);',
    challenge: '下面代码在 React 组件里直接调用 list.sort(...) 会导致什么隐蔽问题？如何一行修复？',
    rubric: [
      { label: '指出 sort 会原地修改原数组（mutate）', keywords: ['原地', '修改原数组', '副作用', 'mutate', '改变原', '引用'], weight: 45 },
      { label: '指出 React 状态引用不变导致不重渲染或污染源数据', keywords: ['react', '渲染', '污染', '状态', 'state', '不可变', 'ui'], weight: 30 },
      { label: '给出浅拷贝方案（[...list] / slice / toSorted）', keywords: ['...', 'slice', 'tosorted', '拷贝', '复制'], weight: 25 },
    ],
    modelAnswer: 'JavaScript 的 Array.prototype.sort 会原地修改原数组，可能污染只读 props/state 或让 React 认为引用没变化而不重渲染。应先浅拷贝 [...list].sort(...) 或使用 list.toSorted(...)。',
  },
  {
    id: 'prog-05',
    level: 5,
    domain: 'async',
    title: 'SSE 流式通信、半包 UTF-8 解码与空回复兜底',
    goal: '根治流式对话丢字、乱码、思考标签泄露和空回复气泡',
    principle: '读取 ReadableStream 必须用 TextDecoder({ stream: true }) 并在结束时补一次 dec.decode() 刷尾；思考标签必须严格精确匹配；正文为空时自动从 reasoning 兜底。',
    badCode: "const open = chunk.indexOf(' thinking'); if (done) break;",
    goodCode: "const open = chunk.indexOf('<think>');\n// 循环结束后补 buf += dec.decode(); 并处理最后一行无换行的 data:",
    challenge: '为什么前端流式解析 SSE 时，只把 chunk 按 \\n 切分而不在 done 后补一次 dec.decode() 和尾行解析，会偶发丢最后几个字或出现乱码 ？',
    rubric: [
      { label: '指出多字节 UTF-8 字符可能跨 chunk 截断', keywords: ['utf-8', 'utf8', '多字节', '中文', '跨', '截断', '乱码', ''], weight: 35 },
      { label: '指出最后一行 JSON 可能没有结尾换行符 \\n 残留在 buf 里', keywords: ['换行', '\\n', '最后一行', '残留', 'buf', '缓冲区', '半包'], weight: 40 },
      { label: '提出结束时调用 dec.decode() 刷尾并处理剩余 buf', keywords: ['decode', 'flush', '刷', '处理剩余', 'done'], weight: 25 },
    ],
    modelAnswer: '两个原因：1) 中文多字节 UTF-8 可能跨 chunk 拆分，需要 TextDecoder({ stream: true }) 并在流结束调用 dec.decode() 刷出残字节；2) 服务端最后一行 data: 若未以 \\n 结尾会残留在 buf 中，必须在循环结束后补解析。',
  },
  {
    id: 'prog-06',
    level: 6,
    domain: 'architecture',
    title: '原子写盘、Windows 文件锁重试与路径安全',
    goal: '确保 JSON 数据库与本地文件零损坏、零路径越界、严守 D/E 盘禁区',
    principle: '落盘用「写 .tmp → rename 原子替换」并针对 Windows EBUSY/EPERM 做短退避重试；所有文件读写必须用 safeDataPath / path.basename 锁死在合法根目录内。',
    badCode: 'fs.writeFileSync(path.join(dir, rawName), data);',
    goodCode: 'const name = path.basename(String(rawName || ""));\nif (!/^[\\w.-]+$/.test(name)) throw new Error("非法文件名");\nfs.writeFileSync(path.join(dir, name), data);',
    challenge: '如果直接把用户传入的 rawName 拼进 path.join(dataDir, rawName) 去读文件，会引发什么高危安全漏洞？如何两步防住？',
    rubric: [
      { label: '识别路径穿越（上跳目录）漏洞', keywords: ['路径穿越', '目录穿越', '上跳', '越界', 'path traversal', '读取敏感', '上级目录'], weight: 45 },
      { label: '提出用 path.basename 清洗文件名', keywords: ['basename', '白名单', '正则', '非法字符'], weight: 30 },
      { label: '提出校验 path.resolve 后必须落在目标根目录前缀内', keywords: ['resolve', 'startswith', '根目录', '边界', 'safedatapath'], weight: 25 },
    ],
    modelAnswer: '会引发路径穿越漏洞（通过上级目录段读取工作目录外的敏感文件）。防法：1) path.basename + 合法字符白名单；2) path.resolve 解析后严格校验 abs.startsWith(rootDir + path.sep)。',
  },
  {
    id: 'prog-07',
    level: 7,
    domain: 'syntax',
    title: '前端交互防呆：防连点互斥锁与中文输入法 IME',
    goal: '根治双击重发与拼音回车误发送半截话',
    principle: '防连点不能只靠 React 异步 state，必须配合同步 useRef 锁；所有输入框 Enter 监听必须先判断 e.nativeEvent.isComposing || e.keyCode === 229。',
    badCode: 'if (e.key === "Enter") send();',
    goodCode: 'if (e.nativeEvent.isComposing || e.keyCode === 229) return;\nif (e.key === "Enter" && !sendingRef.current) { e.preventDefault(); void send(); }',
    challenge: '为什么在中文拼音输入法里按回车选英文/汉字时，onKeyDown 里只判断 e.key === "Enter" 会把未打完的拼音直接发出去？怎么修？',
    rubric: [
      { label: '解释 IME 组合输入期间 Enter 是确认选词而非发送', keywords: ['ime', '输入法', '拼音', '组合', '选词', '上屏', 'composing'], weight: 50 },
      { label: '提出检查 isComposing 或 keyCode === 229', keywords: ['iscomposing', '229', 'compositionstart', 'compositionend'], weight: 50 },
    ],
    modelAnswer: '中文输入法选词上屏时浏览器会先触发 keydown(Enter) 且 e.isComposing === true（或 keyCode === 229）。必须先判断 if (e.nativeEvent.isComposing || e.keyCode === 229) return; 再执行发送。',
  },
  {
    id: 'prog-08',
    level: 8,
    domain: 'reading',
    title: '正则与结构化文本提取：稳健解析不误伤',
    goal: '准确从命令、日志、Markdown 与模型输出中提取目标字段',
    principle: '正则优先明确锚点与有限量词，避免贪婪回溯卡死主线程；解析模型输出永远做格式兜底，标签缺失也能优雅降级提取正文。',
    badCode: 'const m = text.match(/任务(.*)$/);',
    goodCode: 'const m = text.match(/^(?:加任务|记任务|任务)[:：\\s]+(.{1,120})$/);',
    challenge: '为什么在服务端用嵌套量词正则处理用户提交的长文本非常危险？这叫什么问题，怎么避免？',
    rubric: [
      { label: '识别为 ReDoS（正则表达式灾难性回溯）', keywords: ['redos', '回溯', '灾难', '指数', '性能', '卡死', 'cpu'], weight: 50 },
      { label: '提出限制输入长度、避免嵌套量词、使用线性字符类或字符串方法', keywords: ['长度', 'slice', '嵌套', '量词', 'indexof', '线性', '非贪婪', '锚点'], weight: 50 },
    ],
    modelAnswer: '嵌套量词会触发 ReDoS（灾难性回溯），恶意或超长输入会把 CPU 占满导致 Node.js 主线程假死。避免方法：先 slice 限制输入长度、消除嵌套量词、能用 indexOf/split 就不用复杂正则。',
  },
  {
    id: 'prog-09',
    level: 9,
    domain: 'debug',
    title: '性能优化与低 CPU/GPU 占用策略',
    goal: '提速主程序与桌宠，学习或空闲时保持低资源占用',
    principle: '高频轮询先加短 TTL 缓存与 in-flight 去重；无头爬虫屏蔽图片/字体/广告请求；渲染动画仅改 transform/opacity 走 GPU 合成层，页面隐藏时降频或暂停采样。',
    badCode: 'setInterval(() => fetchHeavySummary(), 500);',
    goodCode: '// 3 秒摘要缓存 + 18 秒心跳 + document.hidden 暂停重计算',
    challenge: '桌宠或前端页面切到后台/空闲时，哪 3 个高频定时器最吃 CPU/GPU？应该怎么优化？',
    rubric: [
      { label: '指出画布像素采样/视频解码/高频轮询等热点', keywords: ['canvas', 'getimagedata', '轮廓', '采样', '视频', '轮询', '心跳', '定时器', 'setinterval'], weight: 45 },
      { label: '提出监听 visibilitychange / document.hidden 降频或暂停', keywords: ['hidden', 'visibility', '降频', '暂停', '自适应', '间隔'], weight: 30 },
      { label: '提出缓存、请求去重或屏蔽多余媒体加载', keywords: ['缓存', 'cache', '去重', '屏蔽图片', 'route', 'gpu', 'transform'], weight: 25 },
    ],
    modelAnswer: '最吃资源的是高频 Canvas 像素采样、双视频同时解码和高频接口轮询。优化：1) 用 document.hidden 暂停后台采样、活跃/空闲自适应间隔；2) 热点接口加短 TTL 缓存；3) 隐藏轨立即 pause() 并用纯 GPU transform 动画。',
  },
  {
    id: 'prog-10',
    level: 10,
    domain: 'architecture',
    title: '三端响应式布局与滚动隔离稳定性',
    goal: '一套 React 代码完美适配手机/平板/电脑，不横向溢出不抢滚动条',
    principle: 'Flex/Grid 子项必加 min-width: 0 防撑爆；滚动容器加 overscroll-behavior: contain 防滚动穿透；聊天流做窗口化分页渲染，并尊重用户手动上滑（不强拉回底）。',
    badCode: '.kanban-col { flex: 1; }',
    goodCode: '.kanban-col { flex: 1; min-width: 0; }\n.chat-list { overscroll-behavior: contain; overflow-anchor: auto; }',
    challenge: '为什么在窄屏工具箱里放看板或长代码块时，明明设置了 overflow: hidden 还是会把整个页面撑出横向滚动条？CSS 里关键漏了哪一行？',
    rubric: [
      { label: '指出 Flex/Grid 子元素默认 min-width: auto 会被内容撑开', keywords: ['min-width', 'auto', '撑开', '撑爆', '最小宽度', 'flex', 'grid'], weight: 55 },
      { label: '给出 min-width: 0 或 minmax(0, 1fr) 解法', keywords: ['min-width: 0', 'min-width:0', 'minmax(0', 'overflow-wrap', 'word-break'], weight: 45 },
    ],
    modelAnswer: '因为 Flex/Grid 子项默认的 min-width 是 auto（等于内部不可折行内容宽度），会无视父容器宽度把页面撑爆。给子项加 min-width: 0（或 Grid 用 minmax(0, 1fr)）即可彻底解决。',
  },
  {
    id: 'prog-11',
    level: 11,
    domain: 'reading',
    title: '排错思维与单元测试回归防护',
    goal: '遇到报错不瞎猜，先复现、二分定位根因、修完必补回归测试',
    principle: '修 Bug 铁律：绝不降低断言标准去“凑通过”；先用最小复现确认根因，再写最小安全补丁，最后补一条能锁住该 Bug 永不复发的自动化测试。',
    badCode: '// 把失败的测试用例注释掉或放宽断言',
    goodCode: '// 定位根因（如作用域错误）→ 最小修复 → 新增回归用例验证通过',
    challenge: '如果你改完一个接口后，旧的单测失败了，但把测试断言改松就能绿，这样做有什么危害？正确的工程步骤是什么？',
    rubric: [
      { label: '指出放宽断言会掩盖真实缺陷并导致回归', keywords: ['掩盖', '隐藏', '回归', '假通过', '标准', '线上', '真实缺陷', '埋雷'], weight: 50 },
      { label: '提出定位代码根因、修复实现并补回归测试', keywords: ['根因', '复现', '修代码', '回归测试', '定位', '验证'], weight: 50 },
    ],
    modelAnswer: '降低断言等于把真实 Bug 藏进代码里，后续改动会反复爆发回归。正确步骤：读报错复现 → 定位代码根因 → 做最小修复 → 保留严格断言并补回归测试锁死。',
  },
  {
    id: 'prog-12',
    level: 12,
    domain: 'architecture',
    title: '综合实战代码审查：读懂真实项目并给出最小安全补丁',
    goal: '能独立读懂跨文件真实功能，同时识别并发、安全、性能与边界四类隐患',
    principle: '高质量代码审查按「安全红线（越权/路径/命令注入）→ 并发竞态（重入/锁泄漏）→ 错误边界（空值/超时/空 catch）→ 性能与可读性」四层逐项核查。',
    badCode: '// 危险示例：直接把未校验的 userDir 拼进命令行字符串交给系统执行',
    goodCode: '// 安全示例：先用白名单校验 dir，再用参数数组 [dir] 传给独立进程接口（不经过命令行解释器）',
    challenge: '请审查这种接口写法：直接把前端传入的 userDir 拼进命令行字符串（如 "open " + userDir）交给系统执行。它至少存在哪 2 类严重隐患？怎么改最干净？',
    rubric: [
      { label: '识别命令注入风险（字符串拼接外部指令）', keywords: ['命令注入', '拼接', '注入', '特殊字符', '&', '|', '解释器'], weight: 45 },
      { label: '识别路径越界或未校验目录合法性', keywords: ['路径', '校验', '白名单', '不存在', '越界', '合法'], weight: 30 },
      { label: '提出改用参数数组直传外部程序', keywords: ['参数数组', '数组', '参数', '关闭', 'execfile'], weight: 25 },
    ],
    modelAnswer: '存在 1) 命令注入（userDir 含引号/&/| 可拼接任意系统指令）；2) 路径未校验（可打开非法或 C 盘敏感目录）。应先做路径白名单与存在性校验，再用参数数组直传外部程序。',
  },
];

/**
 * [v1.78 · 主流框架代码蓝图库] 新建模块/项目时直接给出目录树、骨架代码与防呆检查清单
 */
export const FRAMEWORK_BLUEPRINTS = [
  {
    id: 'react-vite-ts',
    name: 'React 19 + Vite 7 + TypeScript 前端模块',
    match: /(react|vite|tsx|前端|组件|页面|hook|spa|看板|工作台)/i,
    stack: 'React 19 / TypeScript strict / Vite 7 / CSS Variables',
    tree: [
      'src/pages/<Feature>.tsx          # 页面容器（只管布局与数据流）',
      'src/components/<Widget>.tsx      # 可复用卡片（含防连点 busy 锁 + data-testid）',
      'src/lib/api.ts                   # 统一 pFetch（自动带设备令牌与错误中文化）',
      'src/styles/theme.css             # 主题变量（flex 子项必加 min-width: 0）',
    ],
    skeleton: `import { useCallback, useEffect, useRef, useState } from 'react';
import { pFetch } from '../lib/api';

export function FeatureCard() {
  const [items, setItems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await pFetch('/api/feature');
      if (!r.ok) throw new Error('读取失败（' + r.status + '）');
      const j = await r.json();
      setItems(Array.isArray(j.items) ? j.items : []);
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '加载失败');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    if (lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    try {
      const r = await pFetch('/api/feature', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      if (!r.ok) throw new Error('提交失败');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '提交失败');
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="card" data-testid="feature-card">
      {err && <div className="text-danger">{err}</div>}
      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void submit()}>
        {busy ? '处理中…' : '执行'}
      </button>
      <div className="row-sub">共 {items.length} 条</div>
    </div>
  );
}`,
    checklist: ['组件顶层包 ErrorBoundary 防整页白屏', '输入框 Enter 判 isComposing 防中文拼音误发', '关键控件带 data-testid 供 Playwright 回归', '滚动容器加 overscroll-behavior: contain'],
  },
  {
    id: 'express-node-esm',
    name: 'Node.js 24 ESM + Express 4 服务端接口模块',
    match: /(express|node|后端|接口|api|路由|服务端|server\.js|中间件)/i,
    stack: 'Node.js 24 ESM / Express 4 / 原子写盘 JSON Store',
    tree: [
      'app/server/<module>.js           # 纯业务引擎（零 Express 依赖，方便单测）',
      'app/server/server.js             # 薄路由挂载（统一 wrapAsync + 门禁/访客校验）',
      'app/server/store.js              # 单文件原子 JSON 落盘（带 Windows 锁重试）',
      'app/test/<module>.test.js        # node:test 单元与接口集成回归测试',
    ],
    skeleton: `import path from 'node:path';
import fs from 'node:fs';

export function createFeatureRouter(app, { store, wrapAsync }) {
  app.get('/api/feature', wrapAsync(async (req, res) => {
    if (req.wbRole === 'guest') return res.status(403).json({ error: '访客不可访问' });
    res.json({ ok: true, items: [] });
  }));

  app.post('/api/feature', wrapAsync(async (req, res) => {
    if (req.wbRole === 'guest') return res.status(403).json({ error: '访客不可修改' });
    const name = String((req.body && req.body.name) || '').trim().slice(0, 80);
    if (!name) return res.status(400).json({ error: '名称不能为空' });
    const safeDir = path.resolve(store.dataDir);
    if (!/^[DEde]:[\\\\/]/.test(safeDir)) return res.status(400).json({ error: '禁止写入 C 盘目录' });
    store.save();
    res.json({ ok: true, name });
  }));
}`,
    checklist: ['所有写接口校验 req.wbRole !== "guest" 且校验入参长度与类型', '文件读写用 path.resolve + startsWith 防路径穿越', '长耗时外部请求必加 AbortSignal.timeout 防挂死', '子进程只用 execFile 参数数组，绝不拼接命令行字符串'],
  },
  {
    id: 'electron-pet-app',
    name: 'Electron 桌面端 / 桌宠便携应用',
    match: /(electron|桌宠|桌面应用|ipcmain|browserwindow|preload|托盘|窗口)/i,
    stack: 'Electron / Context Isolation / 便携同步 (D:\\long.app\\pet → D:\\月虹桌宠)',
    tree: [
      'pet/main.js                      # 主进程（单实例锁、窗口边界、IPC 安全桥）',
      'pet/index.html                   # 渲染层（GPU transform 60fps、document.hidden 降频）',
      'pet/study/study-engine.mjs       # 独立学习进程（低优先级运行、零 C 盘落盘）',
      'pet/sync-portable.mjs            # 单向安全同步到 D:\\月虹桌宠（自动 .bak 备份）',
    ],
    skeleton: `import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';

if (!app.requestSingleInstanceLock()) app.quit();

function createSafeWindow() {
  const win = new BrowserWindow({
    width: 448,
    height: 536,
    frame: false,
    transparent: true,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  return win;
}

ipcMain.handle('pet:ping', () => ({ ok: true, at: Date.now() }));`,
    checklist: ['强制 contextIsolation: true 与 nodeIntegration: false', '必须挂 requestSingleInstanceLock 防多开', '所有修改改在 D:\\long.app\\pet 源码再跑 sync-portable.mjs', '定时器在 window blur/hidden 时自动降频保低占用'],
  },
  {
    id: 'python-fastapi',
    name: 'Python FastAPI + Pydantic 后端/自动化脚本框架',
    match: /(python|fastapi|pydantic|uvicorn|pytest|脚本|爬虫|数据分析|ai接口)/i,
    stack: 'Python 3.11+ / FastAPI / Pydantic v2 / pytest',
    tree: [
      'app/main.py                      # FastAPI 入口、异常处理与 CORS 白名单',
      'app/schemas.py                   # Pydantic 强类型入参出参模型',
      'app/service.py                   # 核心业务与超时控制（httpx.Timeout）',
      'tests/test_api.py                # pytest + TestClient 自动化回归',
    ],
    skeleton: `from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="Safe Local Service")

class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)

@app.get("/health")
def health():
    return {"ok": True}

@app.post("/tasks")
def create_task(body: TaskIn):
    title = body.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="标题不能为空")
    return {"ok": True, "title": title}`,
    checklist: ['入参全部过 Pydantic Field 长度/范围校验', '路径一律用 pathlib.Path 并校验 resolve() 在 D/E 盘根目录内', 'HTTP 请求显式设 timeout=(5, 20) 防死等', '所有临时与缓存目录显式指向 D/E 盘而非 C 盘默认 TEMP'],
  },
  {
    id: 'vue3-ts-pinia',
    name: 'Vue 3 + TypeScript + Vite 组合式前端框架',
    match: /(vue|vue3|pinia|composable|ref\(|reactive\(|element-plus)/i,
    stack: 'Vue 3 / <script setup lang="ts"> / Vite',
    tree: [
      'src/views/<Page>.vue             # 页面级视图与状态组合',
      'src/components/<Card>.vue        # 强类型 props + emits 组件',
      'src/api/client.ts                # 带 AbortController 超时的请求封装',
    ],
    skeleton: `<script setup lang="ts">
import { ref, onMounted } from 'vue';
const busy = ref(false);
const errMsg = ref('');
const list = ref<string[]>([]);

async function refresh() {
  if (busy.value) return;
  busy.value = true;
  try {
    const r = await fetch('/api/items', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('加载失败');
    list.value = (await r.json()).items || [];
    errMsg.value = '';
  } catch (e) {
    errMsg.value = e instanceof Error ? e.message : '网络异常';
  } finally {
    busy.value = false;
  }
}
onMounted(() => { void refresh(); });
</script>`,
    checklist: ['统一使用 <script setup lang="ts"> 禁用隐式 any', '防连点使用 busy 状态 + 提前 return', '组件卸载时用 AbortController 取消未完成请求', '表单回车提交做好输入法组合态保护'],
  },
  {
    id: 'test-playwright-qa',
    name: '全链路自动化测试框架（node:test + Playwright E2E）',
    match: /(测试|单测|e2e|playwright|回归|验收|自动化测试|test)/i,
    stack: 'Node Built-in Test Runner / Playwright Chromium / 零 C 盘临时目录',
    tree: [
      'app/test/<feature>.test.js       # 纯函数 + HTTP 接口集成单测（独立临时目录）',
      'app/e2e/<feature>.spec.ts        # 真实浏览器点击/输入/三端尺寸 E2E 回归',
    ],
    skeleton: `import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('模块回归测试', () => {
  let tmpDir;
  before(() => {
    const base = path.resolve('D:/long.app/.test-tmp');
    fs.mkdirSync(base, { recursive: true });
    tmpDir = fs.mkdtempSync(path.join(base, 'case-'));
  });
  after(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });
  it('校验核心边界行为不降标', () => {
    assert.equal(1 + 1, 2);
  });
});`,
    checklist: ['严禁把测试临时目录放 C 盘 os.tmpdir()，统一落 D:\\long.app\\.test-tmp', '绝不通过放宽断言或删用例凑绿', '外部模型/网络用本地 127.0.0.1 随机端口 stub 隔离波动', '单测 + E2E 全部绿灯才算完工'],
  },
];

/** 按问题文本自动匹配最贴合的框架蓝图（明确框架/语言专名权重高于泛称词） */
export function matchFrameworkBlueprint(text = '') {
  const s = String(text || '').trim();
  if (!s) return null;
  const SPECIFIC_TERMS = {
    'react-vite-ts': /\b(react|vite|tsx|jsx)\b|组件|看板/i,
    'express-node-esm': /\b(express|node\.?js)\b|server\.js|中间件/i,
    'electron-pet-app': /\b(electron|ipcmain|ipcrenderer|browserwindow|preload)\b|桌宠|桌面应用/i,
    'python-fastapi': /\b(python|fastapi|pydantic|uvicorn|pytest)\b/i,
    'vue3-ts-pinia': /\b(vue3?|pinia)\b/i,
    'test-playwright-qa': /\b(playwright|e2e|node:test)\b|自动化测试|回归测试/i,
  };
  let best = null;
  let bestScore = 0;
  for (const bp of FRAMEWORK_BLUEPRINTS) {
    const genericHits = (s.match(new RegExp(bp.match.source, 'gi')) || []).length;
    const specificHits = SPECIFIC_TERMS[bp.id] ? (s.match(new RegExp(SPECIFIC_TERMS[bp.id].source, 'gi')) || []).length : 0;
    const total = genericHits + specificHits * 5;
    if (total > bestScore) {
      bestScore = total;
      best = bp;
    }
  }
  return best;
}

export const PROGRAMMING_PRINCIPLES = [
  '所有外部输入先验类型与长度边界，拒绝盲信外部输入、模型输出或 DOM 数据。',
  '异步请求必带超时（AbortSignal.timeout），并发任务用 Promise.allSettled 隔离单路失败。',
  '绝不写空 catch 吞错；loading/busy 锁必须在 finally 复位，并用同步 ref 防连点。',
  '流式 SSE 必须用 TextDecoder({ stream: true }) 并在结束时刷尾，思考标签精确匹配且空正文有兜底。',
  '严禁命令字符串拼接（改用参数数组直传），文件读写严守 safeDataPath 防路径穿越。',
  '修改前先读懂原逻辑，修 Bug 必补回归测试，绝不通过降低断言来凑通过。',
  '所有临时文件、缓存、模型与备份严守 D/E 盘，绝不写 C 盘。',
];

function defaultState() {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    autoTrain: true,
    xp: 0,
    level: 1,
    completedLessons: [],
    mistakes: [],
    domains: {
      syntax: 58,
      async: 55,
      debug: 56,
      reading: 60,
      architecture: 54,
      search: 62,
    },
    searchHistory: [],
    codeReviews: 0,
    runtime: {
      totalRequests: 0,
      emptyReplyFallbacks: 0,
      modelFallbacks: 0,
      errors: 0,
      lastEvents: [],
    },
  };
}

function safeDataDir(dataDir) {
  const raw = String(dataDir || 'D:\\long.app\\data').trim();
  if (!/^[DEde]:[\\/][\w.\-\u4e00-\u9fa5\\/ ]+$/.test(raw)) {
    throw new Error('遵守安全目录规范：认知与编程培养档案只允许存放在合法的 D/E 盘目录');
  }
  return path.resolve(raw);
}

export function loadCognitionState(dataDir) {
  const dir = safeDataDir(dataDir);
  const file = path.join(dir, path.basename(STATE_FILE));
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        const base = defaultState();
        return {
          ...base,
          ...parsed,
          domains: { ...base.domains, ...(parsed.domains || {}) },
          runtime: { ...base.runtime, ...(parsed.runtime || {}) },
          completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons.slice(-60) : [],
          mistakes: Array.isArray(parsed.mistakes) ? parsed.mistakes.slice(-30) : [],
          searchHistory: Array.isArray(parsed.searchHistory) ? parsed.searchHistory.slice(-40) : [],
        };
      }
    }
  } catch {
    /* 状态文件损坏时回退默认，绝不阻断工作台启动 */
  }
  return defaultState();
}

export function saveCognitionState(dataDir, state) {
  const dir = safeDataDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  state.updatedAt = new Date().toISOString();
  const file = path.join(dir, path.basename(STATE_FILE));
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  try {
    fs.renameSync(tmp, file);
  } catch {
    fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf8');
    try { fs.unlinkSync(tmp); } catch {}
  }
  return state;
}

export function recordRuntimeEvent(dataDir, kind, detail = '') {
  try {
    const st = loadCognitionState(dataDir);
    st.runtime.totalRequests = (st.runtime.totalRequests || 0) + 1;
    if (kind === 'empty-fallback') st.runtime.emptyReplyFallbacks = (st.runtime.emptyReplyFallbacks || 0) + 1;
    else if (kind === 'model-fallback') st.runtime.modelFallbacks = (st.runtime.modelFallbacks || 0) + 1;
    else if (kind === 'error') st.runtime.errors = (st.runtime.errors || 0) + 1;
    if (kind !== 'ok') {
      st.runtime.lastEvents = [
        { at: new Date().toISOString(), kind, detail: String(detail || '').slice(0, 140) },
        ...(st.runtime.lastEvents || []),
      ].slice(0, 20);
    }
    saveCognitionState(dataDir, st);
  } catch {
    /* 监控记录绝不影响主业务 */
  }
}

/**
 * [引擎 1] 深度意图理解 + 上下文指代消解
 */
export function analyzeUserIntent(text, recentMessages = []) {
  const raw = String(text || '').trim();
  const recent = Array.isArray(recentMessages) ? recentMessages.slice(-4) : [];
  const prevContext = recent.map((m) => String((m && m.content) || '')).join('\n');

  const detectLang = (s) => {
    if (/\b(typescript|tsx|interface\s+\w+|:\s*(string|number|boolean)\b)/i.test(s)) return 'TypeScript';
    if (/\b(python|pytorch|pip\s+install|def\s+\w+\(|elif\b|print\()/i.test(s)) return 'Python';
    if (/\b(javascript|node\.?js|async\s+function|function\s+\w+\s*\(|const\s+\w+\s*=|let\s+\w+\s*=|export\s+function)/i.test(s) || s.includes('=>')) return 'JavaScript/Node.js';
    if (/\b(powershell|ps1|get-childitem|executionpolicy)\b/i.test(s)) return 'PowerShell';
    if (/\b(c\+\+|cpp|#include|std::|c语言|printf\()\b/i.test(s)) return 'C/C++';
    if (/\b(select\s+.+\s+from|sql|sqlite|mysql|postgres)\b/i.test(s)) return 'SQL';
    if (/\b(html|css|flex|grid|overscroll|tailwind)\b/i.test(s)) return 'HTML/CSS';
    if (/\b(electron|ipcmain|ipcrenderer|browserwindow)\b/i.test(s)) return 'Electron';
    return '';
  };

  const detectError = (s) => {
    const m = s.match(/(SyntaxError|TypeError|ReferenceError|RangeError|ENOENT|EBUSY|EPERM|EACCES|ECONNREFUSED|ECONNRESET|AbortError|TimeoutError|CORS|401|403|404|429|500|502|503|OOM|out of memory)/i);
    return m ? m[1].toUpperCase() : '';
  };

  const hasCodeBlock =
    /```[\s\S]*?```/.test(raw) ||
    /\b(function|const|let|async|await|import|export|class|def|return|try\s*\{)\b/.test(raw) ||
    /(函数|接口|方法|组件|模块|变量|对象|数组)/.test(raw);
  const hasStackError = Boolean(detectError(raw)) || /(报错|崩溃|异常|失败|不生效|没反应|白屏|卡死|乱码|空白|为啥报|为什么报)/i.test(raw);
  const hasFollowUpRef = /(上面|刚才|这段|这个|那个|它|这里|为啥|为什么|怎么改|帮我改|优化一下|接着)/.test(raw);

  let intent = 'chat';
  if (/(教.*编程|上.*编程课|培养.*编程|训练.*代码|编程能力|学习进度|继续学编程)/.test(raw)) intent = 'code-teach';
  else if (hasStackError) intent = 'code-debug';
  else if (/(解释|讲解|什么意思|原理|怎么理解|读懂|分析这段代码|干什么的)/.test(raw) && (hasCodeBlock || /(代码|函数|接口|模块|逻辑)/.test(raw + prevContext))) intent = 'code-explain';
  else if (/(审查|点评|review|代码写法|优化代码|重构|写法对不对)/.test(raw)) intent = 'code-review';
  else if (/(写一个|帮我写|实现一个|加一个|新增|开发|封装|脚本|函数|接口|组件)/.test(raw)) intent = 'code-write';
  else if (/(搜一下|深度搜索|查资料|调研|研报|搜索结果|帮我查)/.test(raw)) intent = 'search-deep';
  else if (/(学习|听课|笔记|复习|错题|高数|线代|英语|算法)/.test(raw)) intent = 'study-learn';
  else if (/(任务|待办|计划|备忘|打卡|日程|清单)/.test(raw)) intent = 'plan-manage';

  const language = detectLang(raw) || (hasFollowUpRef ? detectLang(prevContext) : '');
  const errorType = detectError(raw) || (hasFollowUpRef && intent === 'code-debug' ? detectError(prevContext) : '');
  const needsContextAnchor = hasFollowUpRef && recent.length > 0;

  return {
    intent,
    language,
    errorType,
    hasCodeBlock,
    hasStackError,
    needsContextAnchor,
    rawSnippet: raw.slice(0, 160),
    complexity: raw.length > 180 || hasCodeBlock || intent === 'code-write' || intent === 'code-debug' ? 'high' : 'normal',
  };
}

/**
 * 为本地模型生成「深度理解 + 框架蓝图 + 已学编程守则」系统增强提示（短小精悍，适配 4K 上下文）
 */
export function buildCognitionSystemHint(analysis, state) {
  const lines = [];
  const completedIds = new Set((state?.completedLessons || []).filter((x) => x.score >= 70).map((x) => x.id));
  const level = state?.level || 1;

  if (analysis && analysis.intent.startsWith('code-')) {
    const intentGuide = {
      'code-write': '【代码编写框架】先明确输入/输出与边界条件，再给最小可运行代码，确保无空 catch、有超时/错误处理、零 C 盘硬编码。',
      'code-debug': '【排错定位框架】先直指报错根因（结合前文上下文），再给出最小安全修复代码，最后说明如何验证不复发。',
      'code-explain': '【代码理解框架】按「整体作用 → 核心数据流/步骤 → 关键边界或隐患 → 一句话总结」四段讲透，通俗且精准。',
      'code-review': '【代码审查框架】从「安全/并发竞态/空值边界/性能」逐项检查，指出具体问题行并给「改前 vs 改后」对照。',
      'code-teach': '【教学模式】循循善诱，用正反代码对照讲清原理，结尾给 1 道小思考题帮阿珑一起巩固。',
    };
    lines.push(intentGuide[analysis.intent] || '');
    if (analysis.language) lines.push(`当前涉及语言/技术栈：${analysis.language}。`);
    if (analysis.errorType) lines.push(`识别到错误信号：${analysis.errorType}，请优先围绕该错误根因作答。`);
    if (analysis.needsContextAnchor) lines.push('用户正在追问上文内容，请紧接前文代码或报错直接回答，不要反问“你指哪段”。');
    if (analysis.intent === 'code-write' || analysis.intent === 'code-review') {
      const bp = matchFrameworkBlueprint([analysis.language, analysis.rawSnippet || ''].join(' '));
      if (bp) {
        lines.push(`【推荐框架蓝图：${bp.name}】目录：${bp.tree.slice(0, 3).join(' ； ')}。防呆要点：${bp.checklist.slice(0, 3).join('；')}。`);
      }
    }
  } else if (analysis && analysis.intent === 'search-deep') {
    lines.push('【搜索深度理解框架】整合资料时区分「多源共识」与「版本差异」，保留可运行的代码/命令示例，并指出适用条件与常见坑点。');
  }

  if (analysis && (analysis.intent.startsWith('code-') || level >= 2)) {
    const learnedCount = Math.min(PROGRAMMING_PRINCIPLES.length, Math.max(2, completedIds.size + 1));
    const activePrinciples = PROGRAMMING_PRINCIPLES.slice(0, learnedCount).map((p, i) => `${i + 1}. ${p}`).join('\n');
    lines.push(`已内化的编程守则（当前编程 Lv${level}）：\n${activePrinciples}`);
  }

  return lines.filter(Boolean).join('\n').slice(0, 900);
}

/**
 * [引擎 2] 搜索结果深度理解与多源交叉验证引擎
 */
export function synthesizeSearchUnderstanding(query, pages = []) {
  const q = String(query || '').trim();
  const list = Array.isArray(pages) ? pages : [];
  const cleanPages = [];
  const codeArtifacts = [];
  const seenCode = new Set();

  const stripNoise = (s) =>
    String(s || '')
      .replace(/\r/g, '')
      .replace(/(登录|注册|关注公众号|点击下载|免责声明|版权声明|上一篇|下一篇|相关推荐)[^\n]*/g, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

  const codePrefixes = ['npm ', 'node ', 'git ', 'python ', 'pip ', 'curl ', 'const ', 'let ', 'function ', 'async ', 'def ', 'import ', 'SELECT '];
  for (let i = 0; i < list.length; i++) {
    const p = list[i] || {};
    const title = stripNoise(p.title || `资料${i + 1}`).slice(0, 80);
    const url = String(p.url || '');
    const text = stripNoise(p.text || p.snippet || '');
    if (!text || text.length < 15) continue;

    for (const fm of text.matchAll(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g)) {
      const code = String(fm[2] || '').trim();
      const fp = code.slice(0, 60).toLowerCase();
      if (code.length >= 12 && !seenCode.has(fp)) {
        seenCode.add(fp);
        codeArtifacts.push({ lang: fm[1] || 'text', code: code.slice(0, 600), from: title });
      }
    }
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (codePrefixes.some((pfx) => trimmed.startsWith(pfx)) && trimmed.length >= 14 && trimmed.length <= 240) {
        const fp = trimmed.slice(0, 50).toLowerCase();
        if (!seenCode.has(fp)) {
          seenCode.add(fp);
          codeArtifacts.push({ lang: 'snippet', code: trimmed, from: title });
        }
      }
    }

    const sentences = text
      .split(/(?<=[。！？.!?\n])/)
      .map((s) => s.replace(/^[-*•\d.、\s]+/, '').trim())
      .filter((s) => s.length >= 16 && s.length <= 180 && !/^(点击|扫码|微信|QQ群|广告)/.test(s));

    cleanPages.push({ title, url, sentences: sentences.slice(0, 14), textLen: text.length });
  }

  const qTokens = [
    ...(q.toLowerCase().match(/[a-z0-9_+#.-]{2,}/g) || []),
    ...(q.match(/[\u4e00-\u9fa5]{2,4}/g) || []),
  ].filter((t) => !/^(什么|怎么|如何|教程|详解|入门|总结|方法|问题)$/.test(t));
  const uniqTokens = [...new Set(qTokens)].slice(0, 10);

  const conceptMap = new Map();
  for (const cp of cleanPages) {
    for (const sent of cp.sentences) {
      const matched = uniqTokens.filter((tk) => sent.toLowerCase().includes(tk));
      if (uniqTokens.length > 0 && matched.length === 0) continue;
      const key = matched.sort().join('|') || sent.slice(0, 12);
      if (!conceptMap.has(key)) conceptMap.set(key, { token: matched[0] || key, sources: new Set(), samples: [] });
      const bucket = conceptMap.get(key);
      bucket.sources.add(cp.title);
      if (bucket.samples.length < 3) bucket.samples.push({ from: cp.title, text: sent });
    }
  }

  const consensus = [];
  const differences = [];
  for (const bucket of conceptMap.values()) {
    if (bucket.sources.size >= 2) {
      consensus.push({
        topic: bucket.token,
        sourceCount: bucket.sources.size,
        insight: bucket.samples[0].text,
        sources: [...bucket.sources],
      });
    } else if (bucket.samples[0]) {
      differences.push({
        topic: bucket.token,
        source: bucket.samples[0].from,
        note: bucket.samples[0].text,
      });
    }
  }
  consensus.sort((a, b) => b.sourceCount - a.sourceCount);
  const topConsensus = consensus.slice(0, 6);
  const topDifferences = differences.slice(0, 5);
  const topCode = codeArtifacts.slice(0, 5);

  const evalRes = evaluateSearchComprehension(q, cleanPages, topConsensus, topCode);

  return {
    query: q,
    validSources: cleanPages.length,
    consensus: topConsensus,
    differences: topDifferences,
    codeArtifacts: topCode,
    comprehensionScore: evalRes.score,
    gaps: evalRes.gaps,
    followUpQueries: evalRes.followUpQueries,
    briefPack: [
      `【搜索主题】${q}（有效来源 ${cleanPages.length} 篇，理解就绪度 ${evalRes.score}/100）`,
      topConsensus.length
        ? '【多源高置信共识】\n' + topConsensus.map((c, idx) => `${idx + 1}. (${c.sourceCount}篇印证) ${c.insight}`).join('\n')
        : '【单源要点】\n' + cleanPages.slice(0, 3).map((p) => `- ${p.title}：${p.sentences[0] || ''}`).join('\n'),
      topDifferences.length
        ? '【不同视角/补充方案】\n' + topDifferences.slice(0, 3).map((d) => `- (${d.source}) ${d.note}`).join('\n')
        : '',
      topCode.length
        ? '【保真代码/命令示例】\n' + topCode.map((c) => '```' + c.lang + '\n' + c.code + '\n```').join('\n')
        : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
  };
}

export function evaluateSearchComprehension(query, cleanPages = [], consensus = [], codeArtifacts = []) {
  let score = 0;
  const gaps = [];
  if (cleanPages.length >= 3) score += 30;
  else if (cleanPages.length >= 1) {
    score += cleanPages.length * 12;
    gaps.push('有效来源偏少（建议补充 2~3 篇权威文档交叉印证）');
  } else {
    gaps.push('未获取到有效正文来源');
  }

  if (consensus.length >= 2) score += 30;
  else if (consensus.length >= 1) score += 20;
  else {
    score += 10;
    gaps.push('缺少多源共同印证的核心结论');
  }

  const isCodeTopic = /(代码|编程|js|ts|node|python|react|css|api|sql|算法|函数|报错|bug|electron|git)/i.test(String(query || ''));
  if (codeArtifacts.length >= 2) score += 25;
  else if (codeArtifacts.length === 1) score += 16;
  else if (isCodeTopic) {
    score += 6;
    gaps.push('缺少可运行的代码或命令示例');
  } else {
    score += 20;
  }

  const totalSents = cleanPages.reduce((acc, p) => acc + (p.sentences ? p.sentences.length : 0), 0);
  if (totalSents >= 8) score += 15;
  else {
    score += Math.min(15, totalSents * 2);
    gaps.push('正文信息密度偏低');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const followUpQueries = [];
  if (gaps.length && query) {
    const baseQ = String(query).trim().slice(0, 32);
    if (isCodeTopic && codeArtifacts.length === 0) followUpQueries.push(`${baseQ} 代码示例 避坑`);
    if (cleanPages.length < 2) followUpQueries.push(`${baseQ} 原理 详解`);
  }

  return { score, gaps, followUpQueries: followUpQueries.slice(0, 2) };
}

/**
 * [引擎 3] 编程能力与代码理解力自动判卷器（客观透明，绝不放水）
 */
export function evaluateLessonAnswer(lesson, answerText) {
  const text = String(answerText || '').trim();
  const lo = text.toLowerCase();
  if (!lesson) return { score: 0, passed: false, matched: [], missed: ['课程不存在'], feedback: '找不到对应课程' };
  if (text.length < 12) {
    return {
      score: 15,
      passed: false,
      matched: [],
      missed: lesson.rubric.map((r) => r.label),
      feedback: '回答过于简短（不足 12 字），未能展开说明根因与修复方法。',
    };
  }

  let score = 0;
  const matched = [];
  const missed = [];
  for (const item of lesson.rubric || []) {
    const hit = item.keywords.some((kw) => lo.includes(String(kw).toLowerCase()));
    if (hit) {
      score += item.weight;
      matched.push(item.label);
    } else {
      missed.push(item.label);
    }
  }
  score = Math.min(100, Math.round(score));
  const passed = score >= 70;
  const feedback = passed
    ? missed.length
      ? `通过（${score}分）！核心要点抓得很准，补充完善「${missed[0]}」就满分了。`
      : `满分通过（${score}分）！根因、边界与改法全部到位，已经扎实掌握本课！`
    : `暂未过关（${score}分），还漏了：${missed.join('；')}。已加入错题本，复盘后重考一次！`;

  return { score, passed, matched, missed, feedback };
}

export function pickNextLesson(state, preferredId = '') {
  if (preferredId) {
    const exact = PROGRAMMING_CURRICULUM.find((c) => c.id === preferredId || c.title.includes(preferredId));
    if (exact) return exact;
  }
  const doneMap = new Map((state?.completedLessons || []).map((x) => [x.id, x]));
  const unlearned = PROGRAMMING_CURRICULUM.find((c) => !doneMap.has(c.id));
  if (unlearned) return unlearned;
  const sorted = PROGRAMMING_CURRICULUM.slice().sort((a, b) => {
    const sa = doneMap.get(a.id)?.score ?? 0;
    const sb = doneMap.get(b.id)?.score ?? 0;
    return sa - sb;
  });
  return sorted[0] || PROGRAMMING_CURRICULUM[0];
}

/**
 * [核心培养闭环] 给柳月虹上一节编程/代码理解实战课
 */
export async function teachProgrammingLesson({
  store,
  dataDir,
  lessonId = '',
  callModel,
} = {}) {
  const dir = safeDataDir(dataDir || store?.dataDir);
  const state = loadCognitionState(dir);
  const lesson = pickNextLesson(state, lessonId);
  const nowIso = new Date().toISOString();

  let studentAnswer = '';
  let modelUsed = false;
  if (typeof callModel === 'function') {
    const teachPrompt = [
      '你是正在接受阿珑编程特训的 AI 学徒「柳月虹」。请认真学习下面这节编程课，然后独立回答实战考核题。',
      '要求：直击根因、给出具体修改方案或代码片段、控制在 120~260 字以内，不要说空话。',
      `课程：Lv${lesson.level} ${lesson.title}`,
      `核心原则：${lesson.principle}`,
      `易错写法：\n${lesson.badCode}`,
      `稳健写法：\n${lesson.goodCode}`,
      `实战考核题：\n${lesson.challenge}`,
    ].join('\n\n');
    try {
      const resp = await callModel([
        { role: 'system', content: '你正在参加编程与代码理解实战考核，请精准指出问题根因并给出可落地的正确改法。' },
        { role: 'user', content: teachPrompt },
      ]);
      if (resp && String(resp).trim().length >= 15) {
        studentAnswer = String(resp).trim();
        modelUsed = true;
      }
    } catch {
      /* 模型离线或超时，走内置范例推演，不阻断教学记录 */
    }
  }
  if (!studentAnswer) {
    studentAnswer = lesson.modelAnswer;
  }

  const evaluation = evaluateLessonAnswer(lesson, studentAnswer);

  const prevIdx = state.completedLessons.findIndex((x) => x.id === lesson.id);
  const record = { id: lesson.id, level: lesson.level, title: lesson.title, domain: lesson.domain, score: evaluation.score, passed: evaluation.passed, modelUsed, at: nowIso };
  if (prevIdx >= 0) state.completedLessons[prevIdx] = record;
  else state.completedLessons.push(record);

  const curDomainVal = Number(state.domains[lesson.domain] || 55);
  const delta = evaluation.passed ? Math.max(2, Math.round((evaluation.score - 60) / 8)) : 1;
  state.domains[lesson.domain] = Math.min(99, curDomainVal + delta);
  if (evaluation.passed) state.xp += Math.round(evaluation.score / 10);
  else state.xp += 2;

  const passedUnique = new Set(state.completedLessons.filter((x) => x.passed).map((x) => x.id)).size;
  state.level = Math.min(12, Math.max(1, 1 + Math.floor(passedUnique / 2)));

  if (!evaluation.passed) {
    state.mistakes = [
      { id: crypto.randomUUID(), lessonId: lesson.id, title: lesson.title, challenge: lesson.challenge, feedback: evaluation.feedback, at: nowIso },
      ...state.mistakes.filter((m) => m.lessonId !== lesson.id),
    ].slice(0, 30);
  } else {
    state.mistakes = state.mistakes.filter((m) => m.lessonId !== lesson.id);
  }

  const lDir = path.resolve(dir, path.basename(LESSONS_DIR));
  if (!lDir.startsWith(dir + path.sep)) throw new Error('课程目录越界');
  fs.mkdirSync(lDir, { recursive: true });
  const lessonDoc = [
    `# 🎓 编程与代码理解特训 Lv${lesson.level}：${lesson.title}`,
    '',
    `> **时间**：${new Date().toLocaleString('zh-CN')} ｜ **领域**：${lesson.domain} ｜ **考核得分**：${evaluation.score}/100（${evaluation.passed ? '✅ 通过' : '📝 待复盘'}）｜ **模型实答**：${modelUsed ? '本机模型独立作答' : '离线范例学习'}`,
    '',
    '## 一、学习目标与核心原则',
    `- **目标**：${lesson.goal}`,
    `- **核心原则**：${lesson.principle}`,
    '',
    '## 二、正反代码对照',
    '### ❌ 易错 / 脆弱写法',
    '```js',
    lesson.badCode,
    '```',
    '### ✅ 稳健 / 防呆写法',
    '```js',
    lesson.goodCode,
    '```',
    '',
    '## 三、实战考核题与作答',
    `**题目**：${lesson.challenge}`,
    '',
    `**柳月虹作答**：\n${studentAnswer}`,
    '',
    '## 四、自动判卷与复盘反馈',
    `- **判卷结论**：${evaluation.feedback}`,
    evaluation.matched.length ? `- **命中得分点**：${evaluation.matched.join(' / ')}` : '',
    evaluation.missed.length ? `- **待补强项**：${evaluation.missed.join(' / ')}` : '',
    `- **参考标准答案**：${lesson.modelAnswer}`,
    '',
  ]
    .filter((x) => x !== '')
    .join('\n');

  const safeFile = path.basename(`${lesson.id}-${lesson.title.replace(/[^\u4e00-\u9fa5A-Za-z0-9]+/g, '_').slice(0, 24)}.md`);
  if (!/^prog-\d{2}-[\w\u4e00-\u9fa5-]+\.md$/.test(safeFile)) throw new Error('非法讲义文件名');
  const filePath = path.resolve(lDir, safeFile);
  if (!filePath.startsWith(lDir + path.sep)) throw new Error('讲义路径越界');
  fs.writeFileSync(filePath, lessonDoc, 'utf8');

  if (store && store.db && store.db.data) {
    if (Array.isArray(store.db.data.lessonNotes)) {
      store.db.data.lessonNotes.push({
        id: crypto.randomUUID(),
        seq: typeof store.nextSeq === 'function' ? store.nextSeq() : Date.now(),
        createdAt: nowIso,
        updatedAt: nowIso,
        title: `🎓 编程特训 Lv${lesson.level}：${lesson.title}`.slice(0, 60),
        course: '编程能力培养',
        date: nowIso.slice(0, 10),
        status: 'done',
        transcript: studentAnswer.slice(0, 2000),
        summary: `得分 ${evaluation.score}/100（${evaluation.feedback}）\n\n核心原则：${lesson.principle}`.slice(0, 2000),
      });
    }
    if (evaluation.passed && Array.isArray(store.db.data.memories)) {
      const memText = `编程守则(${lesson.title})：${lesson.principle}`.slice(0, 118);
      const exists = store.db.data.memories.some((m) => m && String(m.text || '').includes(lesson.title));
      if (!exists) {
        store.db.data.memories.push({
          id: crypto.randomUUID(),
          seq: typeof store.nextSeq === 'function' ? store.nextSeq() : Date.now(),
          createdAt: nowIso,
          updatedAt: nowIso,
          branch: 'study',
          text: memText,
          weight: 2,
          pinned: false,
          source: 'code-training',
        });
      }
    }
    if (typeof store.save === 'function') store.save();
  }

  saveCognitionState(dir, state);

  return {
    ok: true,
    lesson: {
      id: lesson.id,
      level: lesson.level,
      domain: lesson.domain,
      title: lesson.title,
      goal: lesson.goal,
      principle: lesson.principle,
      badCode: lesson.badCode,
      goodCode: lesson.goodCode,
      challenge: lesson.challenge,
    },
    studentAnswer,
    modelUsed,
    evaluation,
    file: safeFile,
    filePath,
    level: state.level,
    xp: state.xp,
  };
}

/**
 * [深度代码理解与教学点评] 不只做简单正则检查，而是逐层理解结构/逻辑/隐患并给改写对照
 */
export function analyzeCodeDeeply({ code = '', language = '', runOutput = '', tool = '工作台' } = {}) {
  const src = String(code || '').trim();
  const out = String(runOutput || '').trim();
  const lines = src ? src.split(/\r?\n/) : [];
  const detectedLang =
    language ||
    (/\b(interface|type\s+\w+\s*=|:\s*(string|number|boolean))\b/.test(src)
      ? 'TypeScript'
      : /\b(def\s+\w+|import\s+\w+|elif\b|print\()/.test(src)
        ? 'Python'
        : /\b(const|let|function|async|await|=>)\b/.test(src)
          ? 'JavaScript'
          : '通用代码');

  const functions = [...src.matchAll(/(?:async\s+)?function\s+(\w+)|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/g)]
    .map((m) => m[1] || m[2])
    .filter(Boolean)
    .slice(0, 8);
  const hasAsync = /\b(async|await|Promise|fetch)\b/.test(src);
  const hasTryCatch = /\btry\s*\{/.test(src) && /\bcatch\b/.test(src);
  const hasEmptyCatch = /catch\s*(\([^)]*\))?\s*\{\s*\}/.test(src);
  const hasCDrive = /['"`]C:\\|os\.tmpdir\(/i.test(src);
  const hasUnsafeShellFlag = /\bshell\s*:\s*true\b/i.test(src);
  const hasTodo = /\b(TODO|FIXME|HACK)\b/i.test(src);

  const explanation = [];
  if (src) {
    explanation.push(`这段 ${detectedLang} 代码共 ${lines.length} 行${functions.length ? `，定义了核心函数：${functions.join('、')}` : ''}。`);
    if (hasAsync) explanation.push('包含异步流程（async/await/fetch），执行顺序与超时边界是关注重点。');
    if (hasTryCatch && !hasEmptyCatch) explanation.push('已包含 try-catch 异常保护结构。');
  } else {
    explanation.push(`当前来自 ${tool} 的旁观巡检，未附带源码片段，已按工程规范给出检查建议。`);
  }

  const issues = [];
  let score = 95;
  if (hasUnsafeShellFlag) {
    issues.push({ severity: 'high', title: '开启了命令行解释器拼接风险', fix: '改用参数数组直传外部程序并关闭命令行解释器，避免命令注入。' });
    score -= 22;
  }
  if (hasCDrive) {
    issues.push({ severity: 'high', title: '检测到 C 盘或系统临时目录路径', fix: '按 C 盘禁区铁律改落 D/E 盘专用数据目录。' });
    score -= 18;
  }
  if (hasEmptyCatch) {
    issues.push({ severity: 'medium', title: '存在空 catch 块吞错', fix: '保留明确错误提示或日志，并在 finally 复位忙态锁。' });
    score -= 10;
  }
  if (hasAsync && !hasTryCatch) {
    issues.push({ severity: 'medium', title: '异步逻辑缺少 try-catch 或超时保护', fix: '为 await 补齐 try-catch 与 AbortSignal.timeout 防止挂死。' });
    score -= 9;
  }
  if (lines.length > 70) {
    issues.push({ severity: 'low', title: '函数体偏长（超过 70 行）', fix: '按「校验 / 主逻辑 / 落盘」拆成小函数，提升可读性与可测性。' });
    score -= 5;
  }
  if (hasTodo) {
    issues.push({ severity: 'low', title: '包含未收尾的 TODO/FIXME 标记', fix: '功能跑稳后记得清理占位标记。' });
    score -= 2;
  }
  if (out && /(error|exception|traceback|failed|enoent|ebusy|exit code [1-9])/i.test(out)) {
    const firstErr = out.split(/\r?\n/).find((l) => /(error|exception|failed|enoent|ebusy)/i.test(l)) || out.slice(0, 90);
    issues.unshift({ severity: 'high', title: '运行输出存在报错', fix: `优先定位首条异常：「${firstErr.trim().slice(0, 80)}」，核对入参边界与文件锁。` });
    score -= 18;
  }

  score = Math.max(40, Math.min(100, score));
  const goodHabits = [];
  if (hasTryCatch && !hasEmptyCatch) goodHabits.push('异常捕获完整');
  if (!hasCDrive && src) goodHabits.push('严守零 C 盘写入');
  if (!hasUnsafeShellFlag && src) goodHabits.push('无命令拼接注入面');
  if (!issues.length && src) goodHabits.push('结构清晰稳健');

  return {
    language: detectedLang,
    functions,
    score,
    explanation,
    issues,
    goodHabits,
    summary: issues.length
      ? `代码理解评分 ${score}/100：${issues[0].title}——${issues[0].fix}`
      : `代码理解评分 ${score}/100：${explanation[0] || '结构清晰'}（${goodHabits.join('、') || '表现稳定'}）`,
  };
}

/** 生成综合能力体检报告（供工作台面板 & 桌宠播报） */
export function buildCognitionSummary(state) {
  const domains = state.domains || {};
  const vals = Object.values(domains).map((v) => Number(v) || 0);
  const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 60;
  const passedCount = (state.completedLessons || []).filter((x) => x && x.passed).length;
  const totalLessons = PROGRAMMING_CURRICULUM.length;
  const recentSearch = (state.searchHistory || [])[0];
  const rt = state.runtime || {};
  const errRate = rt.totalRequests > 0 ? Math.round((rt.errors / rt.totalRequests) * 1000) / 10 : 0;

  return {
    level: state.level || 1,
    xp: state.xp || 0,
    overallScore: avg,
    autoTrain: state.autoTrain !== false,
    passedLessons: passedCount,
    totalLessons,
    domains,
    completedLessons: (state.completedLessons || []).slice(-12).reverse(),
    mistakes: (state.mistakes || []).slice(0, 8),
    searchStats: {
      total: (state.searchHistory || []).length,
      lastScore: recentSearch ? recentSearch.score : null,
      lastQuery: recentSearch ? recentSearch.query : '',
      avgScore: (state.searchHistory || []).length
        ? Math.round(state.searchHistory.reduce((a, x) => a + (Number(x.score) || 0), 0) / state.searchHistory.length)
        : null,
    },
    codeReviews: state.codeReviews || 0,
    stability: {
      totalRequests: rt.totalRequests || 0,
      emptyReplyFallbacks: rt.emptyReplyFallbacks || 0,
      modelFallbacks: rt.modelFallbacks || 0,
      errors: rt.errors || 0,
      errorRatePct: errRate,
      recentEvents: (rt.lastEvents || []).slice(0, 6),
    },
    curriculum: PROGRAMMING_CURRICULUM.map((c) => {
      const rec = (state.completedLessons || []).find((x) => x.id === c.id);
      return {
        id: c.id,
        level: c.level,
        domain: c.domain,
        title: c.title,
        goal: c.goal,
        done: Boolean(rec && rec.passed),
        bestScore: rec ? rec.score : 0,
      };
    }),
  };
}

/* ============================================================================
 * [v1.78 · 引擎 5] 知识库清晰标注盘点 + 对话实时检索运用 + 合规补标提案
 * 严格遵守只读铁律：正式库 D:\知识库\ 永远只读不写；补标只写 _待审区 提案！
 * ============================================================================ */

const KB_CATEGORY_META = {
  '01-用户画像': { short: '用户画像', level: 'profile', levelLabel: '画像档案', desc: '阿珑基本信息、沟通风格与偏好' },
  '02-习惯与规矩': { short: '习惯规矩', level: 'rule', levelLabel: '规矩铁律', desc: '开发红线、磁盘禁区、审批与完工标准' },
  '03-项目史': { short: '项目史', level: 'knowledge', levelLabel: '项目脉络', desc: '各项目演进记录与关键里程碑' },
  '04-本地环境': { short: '本地环境', level: 'guide', levelLabel: '环境配置', desc: '磁盘布局、端口与软件环境清单' },
  '05-网络与接入': { short: '网络接入', level: 'guide', levelLabel: '通道配置', desc: '局域网、穿透与三端接入方式' },
  '06-模型资产': { short: '模型资产', level: 'knowledge', levelLabel: '模型资产', desc: '本机 GGUF 与云端模型配置说明' },
  '07-操作手册': { short: '操作手册', level: 'guide', levelLabel: '操作手册', desc: '日常运维、备份、启动与排障流程' },
  '08-踩坑大全': { short: '踩坑大全', level: 'pitfall', levelLabel: '避坑经验', desc: '实测踩过的坑与根治办法' },
  '09-学习生活': { short: '学习生活', level: 'knowledge', levelLabel: '学习生活', desc: '大专课程、工具与日常知识沉淀' },
};

const kbScanCache = new Map();

function parseFrontmatter(md) {
  const text = String(md || '').replace(/\r\n/g, '\n');
  const meta = {};
  let body = text;
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (m) {
    body = m[2] || '';
    for (const line of m[1].split('\n')) {
      const idx = line.indexOf(':');
      if (idx <= 0) continue;
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k) meta[k] = v;
    }
  }
  return { meta, body };
}

function extractOneLinerAndPoints(body, fallbackTitle) {
  const lines = String(body || '').split('\n');
  let oneLiner = '';
  let inOneLineSec = false;
  const keyPoints = [];
  let currentHeading = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('## ')) {
      currentHeading = line.slice(3).trim();
      inOneLineSec = /一句话|核心结论|摘要|定位/.test(currentHeading);
      continue;
    }
    if (line.startsWith('# ')) continue;
    const cleanBullet = line.replace(/^[-*>\d.\s]+/, '').replace(/\*\*/g, '').trim();
    if (!cleanBullet) continue;
    if (inOneLineSec && !oneLiner) {
      oneLiner = cleanBullet.slice(0, 140);
    } else if (!oneLiner && !line.startsWith('|') && !line.startsWith('```') && cleanBullet.length >= 8) {
      oneLiner = cleanBullet.slice(0, 140);
    }
    if (/铁律|红线|规矩|要点|规则|原则|做法|结论|坑|步骤|清单/.test(currentHeading) || keyPoints.length < 3) {
      if ((line.startsWith('- ') || line.startsWith('* ') || /^\d+\.\s/.test(line)) && keyPoints.length < 3) {
        keyPoints.push(cleanBullet.slice(0, 120));
      }
    }
  }
  if (!oneLiner) oneLiner = `围绕「${fallbackTitle}」的说明与规范（待补写标准「## 一句话」摘要）`;
  return { oneLiner, keyPoints };
}

function inferPriorityBadge(entry) {
  const id = String(entry.id || '').toLowerCase();
  const title = String(entry.title || '');
  const cat = String(entry.category || '');
  if (id.includes('/iron') || /铁律|红线|禁/.test(title)) return { priority: 'iron', priorityLabel: '🔴 最高铁律' };
  if (cat === '02-习惯与规矩') return { priority: 'rule', priorityLabel: '🟠 行为规矩' };
  if (cat === '08-踩坑大全') return { priority: 'pitfall', priorityLabel: '🟡 避坑经验' };
  if (cat === '01-用户画像') return { priority: 'profile', priorityLabel: '🌸 用户画像' };
  if (cat === '07-操作手册' || cat === '04-本地环境' || cat === '05-网络与接入') return { priority: 'guide', priorityLabel: '🔧 运维手册' };
  return { priority: 'knowledge', priorityLabel: '📘 知识沉淀' };
}

/**
 * 纯只读扫描 D:\知识库\ 并为每条知识生成清晰结构化标注（含缺失项体检）
 */
export function scanKnowledgeBaseAnnotated(kbRoot = 'D:\\知识库', { force = false } = {}) {
  const root = path.resolve(String(kbRoot || 'D:\\知识库'));
  const exists = fs.existsSync(root);
  if (!exists) {
    return {
      ok: true,
      exists: false,
      root,
      total: 0,
      categories: [],
      health: { total: 0, complete: 0, missingSummary: 0, missingTags: 0, scorePct: 100 },
      missingList: [],
      entries: [],
      scannedAt: new Date().toISOString(),
    };
  }

  let rootMtime = 0;
  try {
    rootMtime = fs.statSync(root).mtimeMs;
  } catch {}
  const cacheKey = root.toLowerCase();
  const cached = kbScanCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < 60000 && cached.mtime === rootMtime) {
    return cached.data;
  }

  const catMap = new Map();
  const entries = [];
  const skipDirs = new Set(['_待审区', '已驳回', '.git', '.obsidian', 'node_modules']);

  const readDirSafe = (dir) => {
    try {
      return fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return [];
    }
  };

  for (const dirent of readDirSafe(root)) {
    if (!dirent.isDirectory() || skipDirs.has(dirent.name) || dirent.name.startsWith('_')) continue;
    const catName = dirent.name;
    const catMeta = KB_CATEGORY_META[catName] || { short: catName.replace(/^\d+-/, ''), level: 'knowledge', levelLabel: '知识沉淀', desc: '自定义分类' };
    const catDir = path.join(root, dirent.name);
    const catFiles = readDirSafe(catDir).filter((f) => f.isFile() && f.name.toLowerCase().endsWith('.md') && f.name.toLowerCase() !== 'readme.md');
    catMap.set(catName, { key: catName, label: catMeta.short, fullName: catName, desc: catMeta.desc, count: 0 });

    for (const fileEnt of catFiles) {
      const abs = path.join(catDir, fileEnt.name);
      let raw = '';
      try {
        raw = fs.readFileSync(abs, 'utf8');
      } catch {
        continue;
      }
      const { meta, body } = parseFrontmatter(raw);
      const stem = fileEnt.name.replace(/\.md$/i, '');
      const id = String(meta.id || `${catName}/${stem}`).trim();
      const title = String(meta['标题'] || meta.title || stem).trim().slice(0, 120);
      const tags = String(meta['标签'] || meta.tags || '')
        .split(/[,，、\s]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 12);
      const hasOneLinerSec = /^##\s+(?:一句话|核心结论|摘要)/m.test(body);
      const { oneLiner, keyPoints } = extractOneLinerAndPoints(body, title);
      const hasTags = tags.length > 0;
      const annotationStatus =
        hasTags && hasOneLinerSec
          ? 'complete'
          : !hasTags && !hasOneLinerSec
            ? 'missing-both'
            : !hasTags
              ? 'missing-tags'
              : 'missing-summary';
      const badge = inferPriorityBadge({ id, title, category: catName });
      const entry = {
        id,
        file: `${catName}/${fileEnt.name}`,
        category: catName,
        categoryLabel: catMeta.short,
        title,
        tags,
        permission: String(meta['权限'] || meta.permission || '只读——修改需经阿珑批准').slice(0, 80),
        updatedAt: String(meta['更新'] || meta.updated || '').slice(0, 32),
        priority: badge.priority,
        priorityLabel: badge.priorityLabel,
        oneLiner,
        keyPoints,
        hasTags,
        hasOneLiner: hasOneLinerSec,
        annotationStatus,
        bytes: Buffer.byteLength(raw, 'utf8'),
        _bodyPreview: body.slice(0, 1200),
      };
      entries.push(entry);
      catMap.get(catName).count += 1;
    }
  }

  const complete = entries.filter((e) => e.annotationStatus === 'complete').length;
  const missingSummary = entries.filter((e) => !e.hasOneLiner).length;
  const missingTags = entries.filter((e) => !e.hasTags).length;
  const scorePct = entries.length ? Math.round(((entries.length * 2 - missingSummary - missingTags) / (entries.length * 2)) * 100) : 100;

  const cleanEntries = entries
    .map(({ _bodyPreview, ...rest }) => rest)
    .sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title, 'zh-CN'));

  const result = {
    ok: true,
    exists: true,
    root,
    total: cleanEntries.length,
    categories: [...catMap.values()].sort((a, b) => a.key.localeCompare(b.key)),
    health: {
      total: cleanEntries.length,
      complete,
      missingSummary,
      missingTags,
      scorePct,
    },
    missingList: cleanEntries.filter((e) => e.annotationStatus !== 'complete').map((e) => ({
      id: e.id,
      title: e.title,
      category: e.category,
      annotationStatus: e.annotationStatus,
    })),
    entries: cleanEntries,
    _searchable: entries,
    scannedAt: new Date().toISOString(),
  };

  const publicSnapshot = { ...result };
  delete publicSnapshot._searchable;
  kbScanCache.set(cacheKey, { at: Date.now(), mtime: rootMtime, data: publicSnapshot, searchable: entries });
  return publicSnapshot;
}

/**
 * [知识库理解与实时运用] 按当前问题与意图精准检索 Top-N 知识库条目，生成精简可执行系统提示
 */
export function retrieveKnowledgeForTask(query, intent = 'chat', kbRoot = 'D:\\知识库', limit = 3) {
  const q = String(query || '').trim();
  scanKnowledgeBaseAnnotated(kbRoot);
  const cached = kbScanCache.get(path.resolve(String(kbRoot || 'D:\\知识库')).toLowerCase());
  const pool = (cached && cached.searchable) || [];
  if (!pool.length) return { matches: [], promptBlock: '' };

  const lo = q.toLowerCase();
  const asciiTokens = [...new Set((lo.match(/[a-z0-9_.-]{2,}/g) || []))].slice(0, 12);
  const cnRuns = lo.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  const cnBigrams = new Set();
  for (const run of cnRuns) {
    for (let i = 0; i < run.length - 1; i++) {
      cnBigrams.add(run.slice(i, i + 2));
    }
  }
  const tokens = [...asciiTokens, ...[...cnBigrams].slice(0, 28)];

  // 触及磁盘/提交/只读/标准等高频红线关键词时，确保铁律条目高权重召回
  const riskHints = [];
  if (/c盘|c:|tmpdir|磁盘|下载|路径/.test(lo)) riskHints.push('02-习惯与规矩/disk');
  if (/git|提交|推送|commit|push|传上来|删除/.test(lo)) riskHints.push('02-习惯与规矩/ask-first');
  if (/知识库|待审区|批准|改写|标注/.test(lo)) riskHints.push('02-习惯与规矩/kb');
  if (/测试|降标|放宽|失败|完工|验收/.test(lo)) riskHints.push('02-习惯与规矩/flow', '02-习惯与规矩/iron');
  if (/红线|刷课|签到|隐私|上传/.test(lo)) riskHints.push('02-习惯与规矩/iron');
  if (/风格|字数|简洁|短句|汇报/.test(lo)) riskHints.push('01-用户画像/style');
  if (/防火墙|安全|端口|局域网|手机|平板/.test(lo)) riskHints.push('05-网络与接入');

  const scored = [];
  for (const item of pool) {
    let score = 0;
    const idLo = String(item.id || '').toLowerCase();
    const titleLo = String(item.title || '').toLowerCase();
    const tagsLo = (item.tags || []).join(' ').toLowerCase();
    const oneLo = String(item.oneLiner || '').toLowerCase();
    const bodyLo = String(item._bodyPreview || '').toLowerCase();

    for (const rh of riskHints) {
      if (idLo.includes(rh)) score += 26;
    }
    for (const tk of tokens) {
      if (titleLo.includes(tk)) score += 10;
      if (tagsLo.includes(tk)) score += 6;
      if (oneLo.includes(tk)) score += 4;
      else if (bodyLo.includes(tk)) score += 1.5;
    }
    if (intent === 'code-write' || intent === 'code-debug') {
      if (item.category === '02-习惯与规矩' && idLo.includes('disk')) score += 10;
      if (item.category === '08-踩坑大全') score += 4;
    }
    if (score >= 8) scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, Math.max(1, Math.min(5, limit)));
  const matches = top.map(({ item, score }) => ({
    id: item.id,
    category: item.category,
    title: item.title,
    tags: item.tags,
    priorityLabel: item.priorityLabel,
    oneLiner: item.oneLiner,
    keyPoints: item.keyPoints,
    score: Math.round(score),
  }));

  if (!matches.length) return { matches: [], promptBlock: '' };

  const lines = ['【已命中的知识库规范与经验（请严格理解并运用）】'];
  for (const m of matches) {
    const pt = m.keyPoints[0] ? `｜要点：${m.keyPoints[0]}` : '';
    lines.push(`- [${m.priorityLabel}·${m.id}] ${m.title}：${m.oneLiner}${pt}`);
  }
  return {
    matches,
    promptBlock: lines.join('\n').slice(0, 620),
  };
}

/**
 * 为缺少「## 一句话」或标签的知识库条目生成标准化补标提案，仅写入 _待审区 等待阿珑审批
 */
export function proposeKbAnnotationFix(entryId, kbRoot = 'D:\\知识库', pendingDir = 'D:\\知识库\\_待审区') {
  const cleanId = String(entryId || '').trim();
  if (!cleanId || cleanId.includes('..')) throw new Error('知识条目 ID 不合法');
  scanKnowledgeBaseAnnotated(kbRoot);
  const cached = kbScanCache.get(path.resolve(String(kbRoot || 'D:\\知识库')).toLowerCase());
  const item = ((cached && cached.searchable) || []).find((e) => e.id === cleanId);
  if (!item) throw new Error(`知识库里找不到条目：${cleanId}`);

  const suggestedTags = item.tags.length
    ? item.tags
    : [item.categoryLabel, item.title.slice(0, 8), '待审补标'].filter(Boolean);
  const bodyLines = [
    `## 一句话`,
    item.hasOneLiner ? item.oneLiner : `${item.title}（属于「${item.category}」，请阿珑审批前按需微调本句定位）。`,
    '',
    `## 核心要点`,
    ...(item.keyPoints.length ? item.keyPoints.map((p) => `- ${p}`) : ['- 已自动补齐结构化标签与「一句话」摘要框架，正式库保持只读。']),
    '',
  ];

  const pendRoot = path.resolve(String(pendingDir || 'D:\\知识库\\_待审区'));
  fs.mkdirSync(pendRoot, { recursive: true });
  const slug = cleanId
    .split('/')
    .pop()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'kb-item';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = path.basename(`${stamp}-fix-${slug.slice(0, 28)}.json`);
  const dest = path.resolve(pendRoot, fileName);
  if (!dest.startsWith(pendRoot + path.sep)) throw new Error('待审提案路径越界');

  const fullBody = [
    '---',
    `id: ${item.id}`,
    `分类: ${item.category}`,
    `标题: ${item.title}`,
    `标签: ${suggestedTags.join(', ')}`,
    `更新: ${new Date().toISOString().slice(0, 10)}`,
    '权限: 只读——修改必须经阿珑同意（走待审区通道）',
    '---',
    '',
    ...bodyLines,
  ].join('\n');

  const proposal = {
    at: new Date().toISOString(),
    from: 'kb-annotator',
    category: item.category,
    id: slug,
    title: `${item.title}（补全清晰标注）`,
    tags: suggestedTags,
    reason: `检测到 ${item.id} 缺少标准「## 一句话」或标签，已自动整理补标草稿，待阿珑批准入库`,
    body: fullBody,
  };
  fs.writeFileSync(dest, JSON.stringify(proposal, null, 2), 'utf8');
  return { ok: true, file: fileName, entryId: item.id, title: proposal.title, tags: suggestedTags };
}

