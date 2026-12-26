/**
 * ============================================================================
 * [v1.77 · 理解力 × 搜索精读 × 编程能力培养 全链路单测] cognition-training.test.js
 * ============================================================================
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Store } from '../server/store.js';
import { createApp } from '../server/server.js';
import {
  PROGRAMMING_CURRICULUM,
  FRAMEWORK_BLUEPRINTS,
  matchFrameworkBlueprint,
  analyzeUserIntent,
  buildCognitionSystemHint,
  synthesizeSearchUnderstanding,
  evaluateLessonAnswer,
  teachProgrammingLesson,
  analyzeCodeDeeply,
  loadCognitionState,
  buildCognitionSummary,
  scanKnowledgeBaseAnnotated,
  retrieveKnowledgeForTask,
  proposeKbAnnotationFix,
} from '../server/cognition.js';
import { securityHeadersMiddleware, createApiShield, auditHostSecurity } from '../server/security-guard.js';
import { collectSystemPerfAudit, cleanWorkbenchSafeTmp, trimWorkbenchCaches } from '../server/perf-guard.js';
import {
  STUDY_TRACKS,
  STUDY_POOL,
  classifyStudyTrack,
  loadStudyProgress,
  recordStudyProgress,
  buildFollowUpSearchQueries,
  scoreSearchResult,
  buildSearchComprehensionPack,
} from '../../pet/study/study-engine.mjs';

function makeTmpDir(prefix) {
  const base = path.resolve('D:/long.app/.test-tmp');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

describe('v1.77 理解力、搜索深度理解与编程能力培养引擎', () => {
  let dir;
  let store;
  let server;
  let baseUrl;

  before(async () => {
    process.env.NO_AUTOSTART = '1';
    dir = makeTmpDir('cognition-');
    store = new Store(dir);
    store.load();
    // 测试隔离：把模型地址钉到死端口 59997，绝不碰真机 8080-8083 上正在跑的模型。
    // 否则 /api/cognition/teach 判卷会拿真模型实时答案打分，真机模型在线且答得一般时
    // score<70 造成偶发假失败（与 e2e 钉死 VISION_URL/OLLAMA_URL 同一手法，断言强度不变）。
    store.db.settings.models = [
      { id: 'dead-model', name: '测试死端口模型', type: 'local', baseUrl: 'http://127.0.0.1:59997/v1', model: 'dead', apiKey: '', note: '' },
    ];
    store.db.settings.activeModelId = 'dead-model';
    store.db.settings.modelApi = { baseUrl: 'http://127.0.0.1:59997/v1', model: 'dead' };
    const app = createApp(store);
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('意图理解与多轮上下文指代消解：识别编程语言、错误信号与上文追问', () => {
    const a1 = analyzeUserIntent('这段 TypeScript 函数为啥报 TypeError: Cannot read properties of undefined？', []);
    assert.equal(a1.intent, 'code-debug');
    assert.equal(a1.language, 'TypeScript');
    assert.equal(a1.errorType, 'TYPEERROR');

    const a2 = analyzeUserIntent('帮我改一下上面那个函数，加个判空', [
      { role: 'user', content: 'async function loadUser() { return await fetch("/api/user"); }' },
    ]);
    assert.equal(a2.needsContextAnchor, true);
    assert.equal(a2.language, 'JavaScript/Node.js');

    const hint = buildCognitionSystemHint(a2, { level: 3, completedLessons: [{ id: 'prog-01', score: 90 }] });
    assert.match(hint, /紧接前文/);
    assert.match(hint, /已内化的编程守则/);
  });

  it('搜索深度理解：多源交叉共识聚类 + 代码块缩进保真 + 桌宠学习包', () => {
    const pages = [
      {
        title: 'Node.js SSE 流式详解',
        url: 'https://juejin.cn/post/1',
        text: '关注公众号点击下载\nNode.js SSE 流式响应必须设置 X-Accel-Buffering: no 防止代理缓冲。\n```js\nasync function stream() {\n  res.write("data: ok\\n\\n");\n}\n```\nTextDecoder 必须开启 stream: true 避免中文 UTF-8 乱码。',
      },
      {
        title: '前端 SSE 踩坑指南',
        url: 'https://cnblogs.com/p/2',
        text: '免责声明：无\nNode.js SSE 流式响应必须设置 X-Accel-Buffering: no，并且循环结束后补调用 dec.decode() 刷尾，避免中文 UTF-8 乱码。',
      },
      {
        title: 'Fetch Stream 实战',
        url: 'https://zhuanlan.zhihu.com/p/3',
        text: 'Node.js SSE 流式响应必须设置 X-Accel-Buffering: no 才能实时推送。\nconst dec = new TextDecoder();',
      },
    ];
    const pack = synthesizeSearchUnderstanding('Node.js SSE 流式', pages);
    assert.equal(pack.validSources, 3);
    assert.ok(pack.consensus.length >= 1, '应提炼出多源高置信共识');
    assert.ok(pack.codeArtifacts.some((c) => c.code.includes('res.write')), '应保真提取代码块');
    assert.ok(pack.comprehensionScore >= 70, `理解就绪度应≥70，实际 ${pack.comprehensionScore}`);
    assert.match(pack.briefPack, /多源高置信共识/);

    const petPack = buildSearchComprehensionPack('Node.js SSE 流式', pages);
    assert.equal(petPack.validSources, 3);
    assert.ok(petPack.score >= 70);
    assert.match(petPack.structuredText, /保真代码/);
  });

  it('12 阶编程教学培养闭环：判卷客观严格、错题本沉淀、D 盘讲义与记忆内化', async () => {
    assert.equal(PROGRAMMING_CURRICULUM.length, 12);

    const l1 = PROGRAMMING_CURRICULUM[0];
    const badEval = evaluateLessonAnswer(l1, '不知道');
    assert.equal(badEval.passed, false);
    assert.ok(badEval.score < 40);

    const goodEval = evaluateLessonAnswer(
      l1,
      '当 items 不是数组或为空数组 length 为 0，以及 items[0].title 缺失或非 string 时会报错。应先判 Array.isArray(items) && typeof items[0]?.title === "string"，否则 return "" 默认值。',
    );
    assert.equal(goodEval.passed, true);
    assert.ok(goodEval.score >= 90);

    // 模拟未过关进错题本 → 再考过关自动消错题
    const failRes = await teachProgrammingLesson({
      store,
      dataDir: dir,
      lessonId: 'prog-01',
      callModel: async () => '这里直接返回空字符串就可以了。',
    });
    assert.equal(failRes.evaluation.passed, false);
    assert.equal(loadCognitionState(dir).mistakes.length, 1);

    const passRes = await teachProgrammingLesson({
      store,
      dataDir: dir,
      lessonId: 'prog-01',
      callModel: async () => l1.modelAnswer,
    });
    assert.equal(passRes.evaluation.passed, true);
    assert.ok(fs.existsSync(passRes.filePath));
    assert.equal(loadCognitionState(dir).mistakes.length, 0);
    assert.ok(store.db.data.memories.some((m) => String(m.text).includes('变量作用域')));
  });

  it('深度代码理解器：识别函数结构、异步缺 try-catch、空 catch 与 C 盘红线', () => {
    const res = analyzeCodeDeeply({
      code: 'async function loadData() {\n  const r = await fetch("http://127.0.0.1:8787");\n  try { return await r.json(); } catch {}\n}',
      runOutput: 'TypeError: failed to fetch (exit code 1)',
    });
    assert.equal(res.language, 'JavaScript');
    assert.deepEqual(res.functions, ['loadData']);
    assert.ok(res.issues.some((i) => /空 catch/.test(i.title)));
    assert.ok(res.issues.some((i) => /运行输出存在报错/.test(i.title)));
    assert.ok(res.score < 85);
  });

  it('HTTP 接口集成：/api/cognition/* 全套接口 + /api/pet/chat 编程特训指令', async () => {
    const s0 = await fetch(`${baseUrl}/api/cognition/status`).then((r) => r.json());
    assert.equal(s0.ok, true);
    assert.equal(s0.totalLessons, 12);

    const t = await fetch(`${baseUrl}/api/cognition/teach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lessonId: 'prog-03' }),
    }).then((r) => r.json());
    assert.equal(t.ok, true);
    assert.equal(t.lesson.id, 'prog-03');
    assert.ok(t.evaluation.score >= 70);

    const rev = await fetch(`${baseUrl}/api/cognition/review-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'const p = "C:\\\\temp\\\\a.txt"; async function go() { await fetch("/api/x"); }',
      }),
    }).then((r) => r.json());
    assert.equal(rev.ok, true);
    assert.ok(rev.issues.some((i) => /C 盘/.test(i.title)));

    const sa = await fetch(`${baseUrl}/api/cognition/search-analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'React ErrorBoundary 崩溃兜底',
        pages: [
          { title: 'React 官方文档', url: 'https://react.dev', text: 'ErrorBoundary 可以捕获子组件渲染异常并展示降级恢复界面，防止整页白屏崩溃。' },
          { title: 'React 实战笔记', url: 'https://juejin.cn/post/9', text: '使用 ErrorBoundary 捕获子组件渲染异常，防止白屏崩溃并提供刷新恢复按钮。' },
        ],
      }),
    }).then((r) => r.json());
    assert.equal(sa.ok, true);
    assert.ok(sa.comprehensionScore >= 50);

    const auto = await fetch(`${baseUrl}/api/cognition/auto-train`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoTrain: true }),
    }).then((r) => r.json());
    assert.equal(auto.ok, true);
    assert.equal(auto.autoTrain, true);

    const petTeach = await fetch(`${baseUrl}/api/pet/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '给我上一节编程课', saveToChat: false }),
    }).then((r) => r.json());
    assert.equal(petTeach.ok, true);
    assert.equal(petTeach.action, 'code-taught');

    const petStat = await fetch(`${baseUrl}/api/pet/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '编程能力', saveToChat: false }),
    }).then((r) => r.json());
    assert.equal(petStat.ok, true);
    assert.equal(petStat.action, 'cognition-status');
    assert.match(petStat.reply, /当前编程 Lv/);

    const finalSum = buildCognitionSummary(loadCognitionState(dir));
    assert.ok(finalSum.passedLessons >= 2);
    assert.ok(finalSum.searchStats.total >= 1);
    assert.ok(finalSum.codeReviews >= 1);
  });

  it('v1.78 防火墙与电脑安全守护：安全响应头、防刷限流盾与只读体检接口', async () => {
    const audit = await auditHostSecurity({ skipSystemProbe: true });
    assert.equal(audit.ok, true);
    assert.ok(audit.score >= 80);
    assert.ok(audit.checks.some((c) => c.id === 'app-firewall'));

    // 验证应用层限流盾拦截远程异常洪峰（429），但放行本机请求
    const shield = createApiShield({ windowMs: 5000, maxRemote: 2, maxLocal: 50 });
    let blocked429 = 0;
    const fakeReq = (addr) => ({ method: 'POST', get: () => '', socket: { remoteAddress: addr } });
    const fakeRes = () => ({
      code: 200,
      body: null,
      status(c) { this.code = c; return this; },
      json(b) { this.body = b; return this; },
    });
    for (let i = 0; i < 3; i++) {
      const r = fakeRes();
      shield.middleware(fakeReq('192.168.1.99'), r, () => {});
      if (r.code === 429) blocked429 += 1;
    }
    assert.equal(blocked429, 1);
    assert.equal(shield.stats().blockedCount, 1);

    // 验证 /api/security/audit 与安全响应头生效
    const r = await fetch(`${baseUrl}/api/security/audit`);
    assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.match(r.headers.get('permissions-policy') || '', /camera=\(\)/);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.ok(typeof j.shield.blockedCount === 'number');
    assert.equal(typeof securityHeadersMiddleware, 'function');
  });

  it('v1.78 知识库清晰标注、对话实时检索运用与合规 _待审区 补标提案', async () => {
    const fakeKb = path.join(dir, 'fake-kb');
    const fakePending = path.join(fakeKb, '_待审区');
    fs.mkdirSync(path.join(fakeKb, '02-习惯与规矩'), { recursive: true });
    fs.mkdirSync(path.join(fakeKb, '08-踩坑大全'), { recursive: true });

    const ironPath = path.join(fakeKb, '02-习惯与规矩', 'disk.md');
    const ironContent = '---\nid: 02-习惯与规矩/disk\n分类: 02-习惯与规矩\n标题: 磁盘与C盘禁区\n标签: C盘, 磁盘, D盘\n权限: 只读\n---\n\n## 一句话\n下载、缓存与数据一律落 D/E 盘，绝不写 C 盘。\n\n## 核心要点\n- 临时目录必须放 D:\\long.app\\.test-tmp\n';
    fs.writeFileSync(ironPath, ironContent, 'utf8');

    const missingPath = path.join(fakeKb, '08-踩坑大全', 'sse-pitfall.md');
    const missingContent = '---\nid: 08-踩坑大全/sse-pitfall\n分类: 08-踩坑大全\n标题: SSE流式半包坑\n标签: SSE, 流式\n---\n\n- 必须使用 TextDecoder stream 模式避免中文乱码。\n';
    fs.writeFileSync(missingPath, missingContent, 'utf8');

    const scan = scanKnowledgeBaseAnnotated(fakeKb, { force: true });
    assert.equal(scan.ok, true);
    assert.equal(scan.total, 2);
    assert.equal(scan.health.complete, 1);
    assert.equal(scan.health.missingSummary, 1);
    assert.equal(scan.health.scorePct, 75);

    // 实时知识库检索命中 C 盘铁律
    const hit = retrieveKnowledgeForTask('临时目录能放 C盘 吗？', 'code-write', fakeKb, 3);
    assert.ok(hit.matches.some((m) => m.id === '02-习惯与规矩/disk'));
    assert.match(hit.promptBlock, /C 盘/);

    // 补标提案严格只写 _待审区，正式库文件零改动！
    const prop = proposeKbAnnotationFix('08-踩坑大全/sse-pitfall', fakeKb, fakePending);
    assert.equal(prop.ok, true);
    assert.ok(fs.existsSync(path.join(fakePending, prop.file)));
    assert.equal(fs.readFileSync(missingPath, 'utf8'), missingContent, '正式知识库文件必须保持字节级只读不变');

    // HTTP 路由端到端校验
    const prevRoot = process.env.KB_ROOT_DIR;
    const prevPend = process.env.KB_PENDING_DIR;
    process.env.KB_ROOT_DIR = fakeKb;
    process.env.KB_PENDING_DIR = fakePending;
    try {
      const ann = await fetch(`${baseUrl}/api/kb/annotated?q=${encodeURIComponent('C盘')}`).then((x) => x.json());
      assert.equal(ann.ok, true);
      assert.ok(ann.queryMatches.some((m) => m.id === '02-习惯与规矩/disk'));

      const p2 = await fetch(`${baseUrl}/api/kb/propose-annotation-fix`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId: '08-踩坑大全/sse-pitfall' }),
      }).then((x) => x.json());
      assert.equal(p2.ok, true);
    } finally {
      if (prevRoot === undefined) delete process.env.KB_ROOT_DIR;
      else process.env.KB_ROOT_DIR = prevRoot;
      if (prevPend === undefined) delete process.env.KB_PENDING_DIR;
      else process.env.KB_PENDING_DIR = prevPend;
    }
  });

  it('v1.78 6 大主流框架蓝图库 + 5 大学习赛道进程与低分自动补搜', async () => {
    assert.equal(FRAMEWORK_BLUEPRINTS.length, 6);
    const bpReact = matchFrameworkBlueprint('帮我用 React 19 和 Vite 写一个前端组件页面');
    assert.equal(bpReact?.id, 'react-vite-ts');
    const bpFast = matchFrameworkBlueprint('帮我写一个 Python FastAPI 后端接口服务');
    assert.equal(bpFast?.id, 'python-fastapi');

    const hintWithBp = buildCognitionSystemHint(
      analyzeUserIntent('帮我用 Express 写一个 Node.js 接口路由', []),
      { level: 4, completedLessons: [] },
    );
    assert.match(hintWithBp, /推荐框架蓝图/);

    const bpRes = await fetch(`${baseUrl}/api/cognition/blueprints?q=Electron%20桌宠窗口`).then((r) => r.json());
    assert.equal(bpRes.ok, true);
    assert.equal(bpRes.total, 6);
    assert.equal(bpRes.matchedId, 'electron-pet-app');

    // 5 大学习赛道进度与官方文档打分权重
    assert.equal(STUDY_TRACKS.length, 5);
    assert.ok(STUDY_POOL.length >= 25);
    assert.equal(classifyStudyTrack('Windows 防火墙配置与端口安全'), 'security');
    assert.equal(classifyStudyTrack('Playwright 浏览器自动化实战'), 'framework');
    assert.ok(
      scoreSearchResult({ url: 'https://developer.mozilla.org/zh-CN/docs/Web/API/Fetch_API', title: 'Fetch API 文档' }) >
        scoreSearchResult({ url: 'https://example.com/blog/1', title: '普通文章' }),
      '官方权威文档应获得更高加权',
    );

    const followUps = buildFollowUpSearchQueries('Playwright 自动化', { validSources: 1, codeBlocks: [], score: 55 });
    assert.ok(followUps.length >= 1);

    const studyDir = path.join(dir, 'pet-study');
    const p1 = recordStudyProgress(studyDir, { kw: 'Windows 防火墙配置与端口安全', mode: 'search', title: '防火墙深度研报', file: 'fw.md', score: 88 });
    assert.equal(p1.totalNotes, 1);
    assert.ok(p1.overallPercent > 0);
    assert.ok(fs.existsSync(path.join(studyDir, 'progress.json')));
    assert.ok(fs.existsSync(path.join(studyDir, 'PROGRESS.md')));
    const pReload = loadStudyProgress(studyDir);
    assert.equal(pReload.tracks.find((t) => t.id === 'security')?.doneCount, 1);
  });

  it('v1.78 电脑性能发挥与防呆稳定守护：只读性能体检、游戏免打扰模式与安全 D 盘缓存修剪', async () => {
    const audit = await collectSystemPerfAudit({ skipSystemProbe: true, gamingQuietMode: false });
    assert.equal(audit.ok, true);
    assert.ok(audit.memory.totalGB > 0);
    assert.equal(audit.gamingQuietMode, false);

    // 严守 C 盘禁区：传入 C 盘目录必须拒绝清理
    const rejected = cleanWorkbenchSafeTmp('C:\\Windows\\Temp');
    assert.equal(rejected.ok, false);

    // 仅清理 D 盘 .test-tmp 下超过 30 分钟的过期项，不动新鲜文件
    const fakeData = path.join(dir, 'wb-data');
    const fakeTmp = path.join(dir, '.test-tmp');
    fs.mkdirSync(fakeData, { recursive: true });
    fs.mkdirSync(fakeTmp, { recursive: true });
    const oldFile = path.join(fakeTmp, 'stale.tmp');
    const freshFile = path.join(fakeTmp, 'fresh.tmp');
    fs.writeFileSync(oldFile, 'old-temp-data');
    fs.writeFileSync(freshFile, 'fresh-temp-data');
    const past = new Date(Date.now() - 45 * 60 * 1000);
    fs.utimesSync(oldFile, past, past);
    const cleaned = cleanWorkbenchSafeTmp(fakeData);
    assert.equal(cleaned.ok, true);
    assert.equal(cleaned.removedFiles, 1);
    assert.equal(fs.existsSync(oldFile), false);
    assert.equal(fs.existsSync(freshFile), true);

    // HTTP 接口闭环：/api/perf/status -> /api/perf/gaming-quiet -> /api/perf/trim -> /api/pet/summary 同步
    const s0 = await fetch(`${baseUrl}/api/perf/status`).then((r) => r.json());
    assert.equal(s0.ok, true);
    assert.equal(s0.gamingQuietMode, false);

    const q1 = await fetch(`${baseUrl}/api/perf/gaming-quiet`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    }).then((r) => r.json());
    assert.equal(q1.ok, true);
    assert.equal(q1.gamingQuietMode, true);

    const petSum = await fetch(`${baseUrl}/api/pet/summary`).then((r) => r.json());
    assert.equal(petSum.gamingQuietMode, true);

    const trimmed = await fetch(`${baseUrl}/api/perf/trim`, { method: 'POST' }).then((r) => r.json());
    assert.equal(trimmed.ok, true);
    assert.ok(trimmed.trimmedCaches >= 2);
    assert.equal(typeof trimWorkbenchCaches, 'function');
  });
});
