import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { startServer } from '../server/server.js';

/** v1.71 桌宠遥控接口形状回归（只读，不 start/stop——避免影响真机状态） */
test('pet 路由：status 返回稳定形状', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'longapp-pet-'));
  process.env.MEMORY_DIR = path.join(dir, 'memory-files');
  const { server, port } = await startServer({ dataDir: dir, port: 0, openBrowser: false });
  const base = `http://127.0.0.1:${port}`;
  try {
    const r = await fetch(`${base}/api/pet/status`);
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(typeof j.running, 'boolean');
    assert.equal(typeof j.pid, 'number');
    assert.ok(['show', 'hide'].includes(j.vis), 'vis 只能是 show/hide: ' + j.vis);
    // vis 接口对不在跑的桌宠：要么拒绝(400)，要么当时恰好在跑(200)，不许 500/乱码
    const v = await fetch(`${base}/api/pet/vis`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vis: 'show' }),
    });
    assert.ok([200, 400].includes(v.status), 'vis 应答码异常: ' + v.status);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
