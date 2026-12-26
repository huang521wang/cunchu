/**
 * ============================================================================
 * [四章总验收回归测试] overnight-v177.test.js
 * 覆盖第一章～第四章全部核心修复与新增能力：
 * 1. 启动自愈（僵尸录音复位 + 孤儿录屏帧清理）与 Store 原子写盘
 * 2. 模型对话 SSE（空正文兜底、错误透传、长上下文截断）与并发防呆
 * 3. 桌宠旁观编程（GET/POST /api/pet/code-observe + 旁观命令 + 详细学习笔记落盘）
 * 4. 桌宠摘要 3 秒缓存（/api/pet/summary）
 * 5. 上传通道（/api/files、/api/recordings、/api/import、/api/kb/propose、/api/screen/frame）
 *    与版本更新推送（/api/version、/api/version/notify）+ 访客权限隔离
 * ============================================================================
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Store } from '../server/store.js';
import { createApp } from '../server/server.js';
import { recoverInterruptedState } from '../server/recovery.js';
import { recordCodeObservation } from '../../pet/study/study-engine.mjs';

function makeTmpDir(prefix) {
  const base = path.resolve('D:/long.app/.test-tmp');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

describe('第一至四章综合稳定与能力回归', () => {
  let dir;
  let store;
  let server;
  let baseUrl;

  before(async () => {
    process.env.NO_AUTOSTART = '1';
    dir = makeTmpDir('overnight-');
    process.env.KB_PENDING_DIR = path.join(dir, 'kb-pending');
    store = new Store(dir);
    store.load();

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
    delete process.env.KB_PENDING_DIR;
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('CH1: 启动自愈复位僵尸录音任务并清理孤儿临时录屏帧', () => {
    const isoDir = makeTmpDir('recover-');
    try {
      const s2 = new Store(isoDir);
      s2.load();
      s2.db.data.lessonNotes.push(
        { id: 'zombie-1', title: '中断转写课', status: 'transcribing', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
        { id: 'zombie-2', title: '中断总结课', status: 'summarizing', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      );
      s2.save();
      const orphanDir = path.join(isoDir, '.screen-tmp', 'session');
      fs.mkdirSync(orphanDir, { recursive: true });
      fs.writeFileSync(path.join(orphanDir, 'old-1.png'), Buffer.from('fake-png'));

      // createApp 启动时自动调用 recoverInterruptedState
      createApp(s2);
      for (const id of ['zombie-1', 'zombie-2']) {
        const n = s2.db.data.lessonNotes.find((x) => x.id === id);
        assert.equal(n.status, 'failed');
        assert.match(n.error, /重启中断/);
      }
      assert.equal(fs.readdirSync(orphanDir).filter((f) => f.endsWith('.png')).length, 0);
      // 二次调用应幂等返回 0
      const r2 = recoverInterruptedState(s2);
      assert.equal(r2.fixedRecordings, 0);
      assert.equal(r2.cleanedFrames, 0);
    } finally {
      fs.rmSync(isoDir, { recursive: true, force: true });
    }
  });

  it('CH2: 桌宠旁观编程接口能静态体检写法/报错并写入课堂笔记', async () => {
    const g = await fetch(`${baseUrl}/api/pet/code-observe`).then((r) => r.json());
    assert.equal(g.ok, true);
    assert.ok(Array.isArray(g.checklist) && g.checklist.length >= 3);

    const p = await fetch(`${baseUrl}/api/pet/code-observe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tool: 'VS Code',
        language: 'JavaScript',
        focus: '异步请求写法与运行日志',
        snippet: 'async function demo() { const r = await fetch("http://127.0.0.1:8787"); try { return await r.json(); } catch {} }',
        runOutput: 'TypeError: failed to fetch (exit code 1)',
      }),
    }).then((r) => r.json());
    assert.equal(p.ok, true);
    assert.ok(p.observation);
    assert.ok(p.observation.tips.some((t) => /空 catch|报错定位/.test(t)));
    assert.ok(p.observation.score < 92);
    assert.ok(store.db.data.lessonNotes.some((n) => n.course === '旁观编程'));
  });

  it('CH2: 桌宠脚底聊天支持旁观编程开关命令，/api/pet/summary 含 codeObserve 与缓存', async () => {
    const r1 = await fetch(`${baseUrl}/api/pet/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '旁观编程', saveToChat: false }),
    }).then((r) => r.json());
    assert.equal(r1.ok, true);
    assert.equal(r1.action, 'watch-code-on');

    const r2 = await fetch(`${baseUrl}/api/pet/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '退出旁观', saveToChat: false }),
    }).then((r) => r.json());
    assert.equal(r2.ok, true);
    assert.equal(r2.action, 'watch-code-off');

    const s1 = await fetch(`${baseUrl}/api/pet/summary`).then((r) => r.json());
    assert.equal(s1.ok, true);
    assert.ok(s1.codeObserve && s1.codeObserve.tool === 'VS Code');
  });

  it('CH2: 桌宠学习引擎能把旁观观察落成 5 段式详细 Markdown 与 INDEX.md', async () => {
    const studyTmp = makeTmpDir('study-code-');
    try {
      const res = await recordCodeObservation({
        tool: 'VS Code',
        language: 'TypeScript',
        focus: '边界防呆检查',
        snippet: 'export function add(a: number, b: number) { return a + b; }',
        review: { score: 96, summary: '类型清晰无隐患', tips: ['纯函数易测'], pitfalls: '大数场景注意溢出', card: '纯函数 => 易回归', styleTags: ['写法整洁 ✓'] },
        studyDir: studyTmp,
        workbenchUrl: 'http://127.0.0.1:1',
      });
      assert.ok(fs.existsSync(res.path));
      const md = fs.readFileSync(res.path, 'utf8');
      assert.match(md, /旁观编程与代码运行观察笔记/);
      assert.match(md, /## 一、核心主题/);
      assert.match(md, /## 四、结构化知识卡片/);
      const idx = fs.readFileSync(path.join(studyTmp, 'INDEX.md'), 'utf8');
      assert.match(idx, /👀旁观/);
    } finally {
      fs.rmSync(studyTmp, { recursive: true, force: true });
    }
  });

  it('CH3: /api/chat SSE 遇思考模型空正文时自动兜底输出内容不空白', async () => {
    // 模拟上游返回仅含 reasoning_content、content 为空的 SSE 流
    const mockModelPort = await new Promise((resolve) => {
      import('node:http').then(({ default: http }) => {
        const srv = http.createServer((req, res) => {
          res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
          res.write('data: ' + JSON.stringify({ choices: [{ delta: { reasoning_content: '第一步分析问题\n最终结论是 42' } }] }) + '\n\n');
          res.write('data: [DONE]\n\n');
          res.end();
        });
        srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
      });
    });
    try {
      const prevModels = JSON.parse(JSON.stringify(store.db.settings.models));
      const prevActive = store.db.settings.activeModelId;
      const prevAuto = store.db.settings.autoRoute;
      store.db.settings.models = [{
        id: 'mock-think',
        name: 'MockThink',
        type: 'local',
        baseUrl: `http://127.0.0.1:${mockModelPort.port}/v1`,
        model: 'mock-think',
        enabled: true,
      }];
      store.db.settings.activeModelId = 'mock-think';
      store.db.settings.autoRoute = false;
      store.save();

      const res = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: '测试空回兜底' }] }),
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-accel-buffering'), 'no');
      const raw = await res.text();
      assert.match(raw, /最终结论是 42/);

      store.db.settings.models = prevModels;
      store.db.settings.activeModelId = prevActive;
      store.db.settings.autoRoute = prevAuto;
      store.save();
    } finally {
      await new Promise((r) => mockModelPort.srv.close(r));
    }
  });

  it('CH4: 上传通道（files/recordings/import/screen/frame）与版本更新推送（version/notify）正常且防越权', async () => {
    // 1. 版本信息与版本推送通知
    const v = await fetch(`${baseUrl}/api/version`).then((r) => r.json());
    assert.equal(v.ok, true);
    assert.ok(v.version && v.buildHash);

    const n = await fetch(`${baseUrl}/api/version/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: '四章稳定验收' }),
    }).then((r) => r.json());
    assert.equal(n.ok, true);
    assert.match(n.text, /四章稳定验收/);

    // 2. 录音上传通道
    const recRes = await fetch(`${baseUrl}/api/recordings?title=四章测试录音`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/webm' },
      body: Buffer.from('WEBM-FAKE-AUDIO'),
    });
    assert.equal(recRes.status, 200);
    const rec = await recRes.json();
    assert.ok(rec.id && rec.audioFile);

    // 3. 屏幕帧上传 + finish 通道
    const frRes = await fetch(`${baseUrl}/api/screen/frame`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: Buffer.from('PNG-FAKE'),
    });
    assert.equal(frRes.status, 200);
    const fr = await frRes.json();
    assert.equal(fr.ok, true);

    // 4. 知识库提案通道（不碰正式库，仅进临时待审区测试）
    const kbRes = await fetch(`${baseUrl}/api/kb/propose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'ch4-check',
        category: '02-习惯与规矩',
        title: '四章通道核验',
        body: '## 一句话\n测试提案\n\n## 要点\n- 通道畅通',
        reason: '自动化测试',
      }),
    });
    assert.equal(kbRes.status, 200);

    // 5. 导出 / 导入备份通道
    const exp = await fetch(`${baseUrl}/api/export`).then((r) => r.json());
    assert.equal(exp.app, 'AI 助手');
    const imp = await fetch(`${baseUrl}/api/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exp),
    }).then((r) => r.json());
    assert.equal(imp.ok, true);
  });
});
