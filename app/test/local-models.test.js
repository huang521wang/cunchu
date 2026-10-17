import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/server.js';

const J = { 'Content-Type': 'application/json' };

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'longapp-local-'));
}

test('本地模型管理：状态包含三件套；文件不全时启动返回 409；非法 kind 返回 400', async () => {
  const dir = tmpDir();
  process.env.MODEL_DIR = path.join(dir, 'no-models');
  process.env.WHISPER_DIR = path.join(dir, 'no-whisper');
  const { server, port } = await startServer({ dataDir: dir, port: 0, openBrowser: false });
  try {
    const st = await (await fetch(`http://127.0.0.1:${port}/api/local/status`)).json();
    const kinds = st.models.map((m) => m.kind);
    assert.ok(
      kinds.includes('chat') && kinds.includes('vision') && kinds.includes('whisper') && kinds.includes('qwen'),
      '聊天(R1)/视觉/语音/千问 四件套都在',
    );

    const chat = st.models.find((m) => m.kind === 'chat');
    const vision = st.models.find((m) => m.kind === 'vision');
    assert.equal(chat.files, false, 'MODEL_DIR 指向空目录时聊天模型文件不全');
    assert.equal(vision.files, false);

    // 文件不全 → 409（不会硬拉起）
    const r = await fetch(`http://127.0.0.1:${port}/api/local/start`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ kind: 'vision' }),
    });
    assert.equal(r.status, 409);

    // 非法 kind → 400
    const bad = await fetch(`http://127.0.0.1:${port}/api/local/start`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ kind: 'nope' }),
    });
    assert.equal(bad.status, 400);

    // 停止不存在的 → 也安全返回
    const stop = await fetch(`http://127.0.0.1:${port}/api/local/stop`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ kind: 'vision' }),
    }).then((x) => x.json());
    assert.equal(stop.ok, true);
  } finally {
    await new Promise((r) => server.close(r));
    delete process.env.MODEL_DIR;
    delete process.env.WHISPER_DIR;
  }
});
