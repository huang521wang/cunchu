import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startServer, similarity, guessMemoryBranch, boostMemoryIfMatched } from '../server/server.js';

const J = { 'Content-Type': 'application/json' };

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'longapp-mem-'));
}

async function boot(dir) {
  const { server, port } = await startServer({ dataDir: dir, port: 0, openBrowser: false });
  return { base: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(r)) };
}

test('记忆工具：相似度/分支猜测/加强', () => {
  assert.equal(similarity('我周末不接工作电话', '我周末不接工作电话'), 1);
  assert.ok(similarity('我周末不接工作电话', '周末我不接工作电话') > 0.5);
  assert.ok(similarity('完全无关的内容', '另一个话题') < 0.5);
  assert.equal(guessMemoryBranch('我喜欢低饱和的配色'), 'preference');
  assert.equal(guessMemoryBranch('我在做小程序项目'), 'work');
  assert.equal(guessMemoryBranch('我住在成都'), 'about');
  const list = [{ text: '我住在成都', weight: 1, updatedAt: '2026-01-01T00:00:00Z' }];
  assert.equal(boostMemoryIfMatched(list, '对了我在成都'), true);
  assert.equal(list[0].weight, 2);
  assert.equal(boostMemoryIfMatched(list, '今晚吃什么'), false);
});

test('记忆保存：与旧记忆相似 → 只加强不新增；新内容 → 入树带权重与猜测分支', async () => {
  const dir = tmpDir();
  const t = await boot(dir);
  try {
    const save = (body) => fetch(`${t.base}/api/memory/save`, { method: 'POST', headers: J, body: JSON.stringify(body) }).then((r) => r.json());
    await save({ text: '我不喜欢开会' });
    const memories1 = await (await fetch(`${t.base}/api/memories`)).json();
    assert.equal(memories1.length, 1);
    assert.equal(memories1[0].weight, 1);
    assert.equal(memories1[0].branch, 'preference');
    assert.equal(memories1[0].source, 'discover');

    // 再来一条相似 → 加强
    const r2 = await save({ text: '开会我不喜欢' });
    assert.equal(r2.boosted, true);
    assert.equal(r2.saved, null);
    const memories2 = await (await fetch(`${t.base}/api/memories`)).json();
    assert.equal(memories2.length, 1);
    assert.equal(memories2[0].weight, 2);
  } finally {
    await t.close();
  }
});

test('自动发现：模型提议只进待确认；确认才写入；每小时限 2 次；可关', async () => {
  const dir = tmpDir();
  // 桩模型：发现提示 → 输出两条候选；其它请求无所谓
  const stub = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      if (req.url === '/v1/models') {
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ data: [{ id: 'stub' }] }));
      }
      const body = JSON.parse(raw || '{}');
      const sys = ((body.messages || []).find((m) => m.role === 'system') || {}).content || '';
      let content = '无';
      if (sys.includes('记忆整理助手')) content = '我下周三要答辩\n我喜欢蓝色';
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  const t = await boot(dir);
  try {
    await fetch(`${t.base}/api/settings`, {
      method: 'PUT',
      headers: J,
      body: JSON.stringify({ modelApi: { baseUrl: `http://127.0.0.1:${stub.address().port}/v1`, model: 'stub' } }),
    });
    // 有聊天内容才触发发现
    await fetch(`${t.base}/api/chatMessages`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ role: 'user', content: '我下周三要答辩，记得提醒我' }),
    });

    const d1 = await fetch(`${t.base}/api/memory/discover`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ text: '我下周三要答辩，记得提醒我' }),
    }).then((r) => r.json());
    assert.equal(d1.pending.length, 2, '模型找到的两条都进待确认');
    assert.ok(d1.pending.some((p) => p.text === '我下周三要答辩'));

    // 还没确认：memories 里什么都没有
    const memories = await (await fetch(`${t.base}/api/memories`)).json();
    assert.equal(memories.length, 0);

    // 确认一条 → 写入
    const saved = await fetch(`${t.base}/api/memory/save`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ text: '我下周三要答辩', branch: 'work' }),
    }).then((r) => r.json());
    assert.equal(saved.saved.branch, 'work');
    const memories2 = await (await fetch(`${t.base}/api/memories`)).json();
    assert.equal(memories2.length, 1);

    // 忽略另一条
    await fetch(`${t.base}/api/memory/ignore`, { method: 'POST', headers: J, body: JSON.stringify({ text: '我喜欢蓝色' }) });

    // 配额：本次小时已用 1 次，还能再发现；同内容不重复提议
    const d2 = await fetch(`${t.base}/api/memory/discover`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ text: '我下周三要答辩' }),
    }).then((r) => r.json());
    assert.equal(d2.pending.length, 0, '已有/已忽略的内容不再提议');

    // 关掉自动发现 → 不再产生
    await fetch(`${t.base}/api/settings`, {
      method: 'PUT',
      headers: J,
      body: JSON.stringify({ autoMemory: false }),
    });
    await fetch(`${t.base}/api/chatMessages`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ role: 'user', content: '我明天要交周报' }),
    });
    const d3 = await fetch(`${t.base}/api/memory/discover`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ text: '我明天要交周报' }),
    }).then((r) => r.json());
    assert.equal(d3.pending.length, 0);
  } finally {
    await t.close();
    await new Promise((r) => stub.close(r));
  }
});

test('注入排序：强度高的记忆排在前面', async () => {
  const dir = tmpDir();
  const captured = { messages: null };
  const stub = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      if (req.url === '/v1/models') {
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ data: [{ id: 'stub' }] }));
      }
      captured.messages = JSON.parse(raw || '{}').messages;
      res.setHeader('Content-Type', 'text/event-stream');
      res.write('data: {"choices":[{"delta":{"content":"好"}}]}\n\n');
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  const t = await boot(dir);
  try {
    await fetch(`${t.base}/api/settings`, {
      method: 'PUT',
      headers: J,
      body: JSON.stringify({ modelApi: { baseUrl: `http://127.0.0.1:${stub.address().port}/v1`, model: 'stub' } }),
    });
    await fetch(`${t.base}/api/memories`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ branch: 'life', text: '低权重的记忆乙', pinned: false, source: 'manual', weight: 1 }),
    });
    await fetch(`${t.base}/api/memories`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ branch: 'life', text: '高权重的记忆甲', pinned: false, source: 'manual', weight: 4 }),
    });
    await fetch(`${t.base}/api/chat`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ messages: [{ role: 'user', content: '你好' }] }),
    });
    const sys = captured.messages.filter((m) => m.role === 'system').find((m) => m.content.includes('记忆乙'));
    assert.ok(sys, '应有记忆注入');
    assert.ok(
      sys.content.indexOf('高权重的记忆甲') < sys.content.indexOf('低权重的记忆乙'),
      '强度高的记忆应排在前面',
    );
  } finally {
    await t.close();
    await new Promise((r) => stub.close(r));
  }
});
