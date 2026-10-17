import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startServer, isReasoningTask } from '../server/server.js';

const J = { 'Content-Type': 'application/json' };

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'longapp-route-'));
}

async function boot(dir) {
  const { server, port } = await startServer({ dataDir: dir, port: 0, openBrowser: false });
  return { base: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(r)) };
}

/** 桩模型：/v1/models + /v1/chat/completions（JSON 或 SSE），回答固定标记 */
function stubModel(tag, sse = false) {
  const srv = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ data: [{ id: 'stub' }] }));
    }
    if (req.url === '/v1/chat/completions') {
      if (sse) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.write(`data: {"choices":[{"delta":{"content":"${tag}"}}]}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ choices: [{ message: { content: tag } }] }));
    }
    res.statusCode = 404;
    res.end();
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () =>
      resolve({ port: srv.address().port, close: () => new Promise((r) => srv.close(r)) }),
    );
  });
}

test('推理任务识别：数学/代码/逻辑 → true；日常闲聊 → false', () => {
  assert.equal(isReasoningTask('帮我解方程 3x+5=20'), true);
  assert.equal(isReasoningTask('这段代码有个 bug 帮我看看'), true);
  assert.equal(isReasoningTask('深度思考一下人生意义'), true);
  assert.equal(isReasoningTask('今天天气怎么样'), false);
  assert.equal(isReasoningTask('帮我记一下明天交方案'), false);
});

test('自动调度：日常→千问；数学/逻辑→R1；手动模式→当前激活；离线自动降级', async () => {
  const dir = tmpDir();
  const r1 = await stubModel('R1-STUB');
  const qwen = await stubModel('QWEN-STUB');
  const t = await boot(dir);
  const setModels = (autoRoute) =>
    fetch(`${t.base}/api/settings`, {
      method: 'PUT',
      headers: J,
      body: JSON.stringify({
        models: [
          { id: 'r1m', name: '本机 · DeepSeek-R1-7B', type: 'local', baseUrl: `http://127.0.0.1:${r1.port}/v1`, model: 'r1' },
          { id: 'qwenm', name: '本机 · 千问 7B', type: 'local', baseUrl: `http://127.0.0.1:${qwen.port}/v1`, model: 'qwen' },
        ],
        activeModelId: 'r1m',
        autoRoute,
      }),
    });
  const chatOnce = async (text) => {
    const r = await fetch(`${t.base}/api/chat-once`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ messages: [{ role: 'user', content: text }] }),
    });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };

  try {
    await setModels(true);

    // 日常 → 千问
    const a = await chatOnce('今天天气怎么样');
    assert.equal(a.body.model, 'qwen', '日常应路由到千问');
    assert.ok(a.body.content.includes('QWEN-STUB'));
    assert.equal(a.body.auto, true);

    // 数学 → R1
    const b = await chatOnce('帮我解方程 3x+5=20');
    assert.equal(b.body.model, 'r1', '数学应路由到 R1');
    assert.ok(b.body.content.includes('R1-STUB'));

    // 手动模式 → 用当前激活（R1）
    await setModels(false);
    const c = await chatOnce('今天天气怎么样');
    assert.equal(c.body.model, 'r1');
    assert.equal(c.body.auto, false);

    // 自动模式 + 千问离线 → 降级到 R1
    await setModels(true);
    await qwen.close();
    const d = await chatOnce('今天天气怎么样');
    assert.equal(d.body.model, 'r1', '千问离线应降级到 R1');
    assert.ok(d.body.content.includes('R1-STUB'));
  } finally {
    await t.close();
    await r1.close();
    try {
      await qwen.close();
    } catch {
      // 已关
    }
  }
});

test('SSE 对话带元信息：前端能知道"这次由谁回答"', async () => {
  const dir = tmpDir();
  const qwen = await stubModel('SSE-QWEN', true);
  const t = await boot(dir);
  try {
    await fetch(`${t.base}/api/settings`, {
      method: 'PUT',
      headers: J,
      body: JSON.stringify({
        models: [
          { id: 'qwenm', name: '本机 · 千问 7B', type: 'local', baseUrl: `http://127.0.0.1:${qwen.port}/v1`, model: 'qwen' },
        ],
        activeModelId: 'qwenm',
        autoRoute: true,
      }),
    });
    const r = await fetch(`${t.base}/api/chat`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ messages: [{ role: 'user', content: '你好' }] }),
    });
    const text = await r.text();
    const firstData = text.split('\n').find((l) => l.startsWith('data: '));
    assert.ok(firstData.includes('"meta"'), '第一条应是元信息');
    assert.ok(firstData.includes('千问'), '元信息里应有模型名');
    assert.ok(text.includes('SSE-QWEN'));
  } finally {
    await t.close();
    await qwen.close();
  }
});
