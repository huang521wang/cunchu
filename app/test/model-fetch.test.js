import test from 'node:test';
import assert from 'node:assert/strict';
import { modelFetch } from '../server/server.js';

/** 4B 空闲死连接回归：第一次复用死线失败（fetch failed），必须自动换线重试，用户不再看到"有时不回话" */

test('modelFetch：死连接错误自动重试一次，第二次成功', async () => {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push(url);
    if (calls.length === 1) {
      const e = new TypeError('fetch failed');
      e.cause = Object.assign(new Error('ECONNRESET'), { code: 'ECONNRESET' });
      throw e;
    }
    return { ok: true, status: 200, json: async () => ({ hi: 1 }) };
  };
  try {
    const r = await modelFetch('http://127.0.0.1:8084/v1/chat/completions', { method: 'POST' });
    assert.equal(r.status, 200);
    assert.equal(calls.length, 2, '死线一次 + 重试一次');
  } finally {
    globalThis.fetch = orig;
  }
});

test('modelFetch：真超时（AbortError）绝不无限重试', async () => {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async () => {
    calls.push(1);
    const e = new DOMException('The operation was aborted', 'AbortError');
    throw e;
  };
  try {
    await assert.rejects(() => modelFetch('http://x/v1/chat/completions', {}), /aborted/);
    assert.equal(calls.length, 1, '超时只打一次，不掩盖真挂了');
  } finally {
    globalThis.fetch = orig;
  }
});

test('modelFetch：非连接类错误原样上抛', async () => {
  const orig = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async () => { n += 1; throw new SyntaxError('别的东西坏了'); };
  try {
    await assert.rejects(() => modelFetch('http://x', {}), /别的东西坏了/);
    assert.equal(n, 1);
  } finally {
    globalThis.fetch = orig;
  }
});

/* ---------- waitModelReady：加载等待 ---------- */
import { waitModelReady } from '../server/server.js';

test('waitModelReady：503 加载中 → 等到 200 返回 true', async () => {
  const orig = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async () => {
    n += 1;
    return n < 3 ? { ok: false, status: 503 } : { ok: true, status: 200 };
  };
  try {
    const ready = await waitModelReady('http://127.0.0.1:8084/v1/models', { maxMs: 5000, intervalMs: 10 });
    assert.equal(ready, true);
    assert.ok(n >= 3);
  } finally {
    globalThis.fetch = orig;
  }
});

test('waitModelReady：始终 503 → 超预算返回 false，不死等', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 503 });
  try {
    const t0 = Date.now();
    const ready = await waitModelReady('http://x/v1/models', { maxMs: 1500, intervalMs: 300 });
    assert.equal(ready, false);
    assert.ok(Date.now() - t0 < 6000, '按时放弃');
  } finally {
    globalThis.fetch = orig;
  }
});
