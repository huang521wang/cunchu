import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/server.js';

/** v1.72.1 防重复量产：连做 15 次创作，同名必须被"翻新替换"，列表内标题零重复 */
test('creations：同名翻新不新增，零重复标题', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'longapp-dup-'));
  process.env.MEMORY_DIR = path.join(dir, 'memory-files');
  const { server, port } = await startServer({ dataDir: dir, port: 0, openBrowser: false });
  const base = `http://127.0.0.1:${port}`;
  const madeFiles = []; // PLAY_DIR 是硬编码真目录，本测试产生的 html 文件结束后必须清干净
  try {
    for (let i = 0; i < 15; i++) {
      const r = await fetch(`${base}/api/creations/make`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.ok(r.ok, 'make 应成功: ' + r.status);
      const j = await r.json();
      const f = (j && (j.file || (j.rec && j.rec.file))) || null;
      if (f) madeFiles.push(f);
    }
    const list = await fetch(`${base}/api/creations`).then((r) => r.json());
    assert.ok(list.length >= 2, '应至少做出几件: ' + list.length);
    const titles = list.map((c) => c.title);
    assert.equal(new Set(titles).size, titles.length, '存在重复标题: ' + titles.join(','));
    // 翻新过的条目：updatedAt 必须晚于 createdAt（保留着首次创作时间）
    const old = list.find((c) => c.createdAt !== c.updatedAt);
    if (old) assert.ok(new Date(old.updatedAt) >= new Date(old.createdAt));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
    const PLAY = 'D:\\月虹的小桌子';
    for (const f of madeFiles) { try { fs.unlinkSync(path.join(PLAY, f)); } catch { /* 已被替换逻辑删掉 */ } }
  }
});
