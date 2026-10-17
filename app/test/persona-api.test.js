import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/server.js';

const J = { 'Content-Type': 'application/json' };

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'longapp-persona-'));
}

async function boot(dir) {
  const { server, port } = await startServer({ dataDir: dir, port: 0, openBrowser: false });
  return { base: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(r)) };
}

test('她：默认人设是柳月虹；能改名/称呼/自由程度/性格档案；重置清空', async () => {
  const dir = tmpDir();
  const t = await boot(dir);
  try {
    const g = await (await fetch(`${t.base}/api/persona`)).json();
    assert.equal(g.persona.name, '柳月虹');
    assert.equal(g.persona.addressAs, '阿珑');
    assert.equal(g.persona.freedom, 'free');
    assert.deepEqual(g.persona.traits, []);

    // 改名 + 加一条性格 + 改自由程度
    const put = await fetch(`${t.base}/api/persona`, {
      method: 'PUT',
      headers: J,
      body: JSON.stringify({
        name: '月虹',
        addressAs: '主人',
        freedom: 'active',
        traits: [{ text: '说话喜欢带小小的比喻', weight: 1, source: 'manual' }],
      }),
    });
    assert.equal(put.status, 200);
    const g2 = await (await fetch(`${t.base}/api/persona`)).json();
    assert.equal(g2.persona.name, '月虹');
    assert.equal(g2.persona.addressAs, '主人');
    assert.equal(g2.persona.freedom, 'active');
    assert.equal(g2.persona.traits.length, 1);
    assert.equal(g2.persona.traits[0].source, 'manual');

    // 非法 freedom 被拒（保持原值）
    const bad = await fetch(`${t.base}/api/persona`, {
      method: 'PUT',
      headers: J,
      body: JSON.stringify({ freedom: 'crazy' }),
    });
    assert.equal(bad.status, 200);
    const g3 = await (await fetch(`${t.base}/api/persona`)).json();
    assert.equal(g3.persona.freedom, 'active');

    // 重置
    await fetch(`${t.base}/api/persona`, {
      method: 'PUT',
      headers: J,
      body: JSON.stringify({ reset: true }),
    });
    const g4 = await (await fetch(`${t.base}/api/persona`)).json();
    assert.deepEqual(g4.persona.traits, []);
    assert.equal(g4.persona.name, '月虹', '重置只清档案，不改名字');
  } finally {
    await t.close();
  }
});

test('她：tick 在活跃时保持在线；聊天会刷新 lastActiveAt', async () => {
  const dir = tmpDir();
  const t = await boot(dir);
  try {
    const r = await fetch(`${t.base}/api/persona/tick`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ activeAt: new Date().toISOString(), seed: 123 }),
    });
    const out = await r.json();
    assert.equal(out.state, 'online');

    // 聊天后 lastActiveAt 更新（wakeLine 应为空）
    await fetch(`${t.base}/api/chat-once`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ messages: [{ role: 'user', content: '在吗' }] }),
    });
    const g = await (await fetch(`${t.base}/api/persona`)).json();
    const gap = Date.now() - new Date(g.persona.lastActiveAt).getTime();
    assert.ok(gap < 10 * 1000, '聊天应该刷新 lastActiveAt');
    assert.equal(g.wakeLine, null);
  } finally {
    await t.close();
  }
});

test('她：wake 会把睡觉中的她叫醒', async () => {
  const dir = tmpDir();
  const t = await boot(dir);
  try {
    await fetch(`${t.base}/api/persona`, {
      method: 'PUT',
      headers: J,
      body: JSON.stringify({
        state: 'sleep',
        dreams: [{ at: new Date().toISOString(), text: '梦见云朵排队', type: '奇怪' }],
      }),
    });
    const r = await fetch(`${t.base}/api/persona/wake`, { method: 'POST' });
    const out = await r.json();
    assert.ok(out.greet, '应该有一句醒来的问候');
    assert.ok(out.greet.includes('云朵排队'));
    const g = await (await fetch(`${t.base}/api/persona`)).json();
    assert.equal(g.persona.state, 'online');
  } finally {
    await t.close();
  }
});
