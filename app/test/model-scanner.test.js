/**
 * 本地模型自动发现 + 版本更新 API 单测（v1.76）
 * 所有临时目录严格落在 D 盘（遵守 02-习惯与规矩/disk，绝不写 C 盘 os.tmpdir()）
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  isSafeModelDir,
  scanDirForGguf,
  syncDiscoveredModels,
  ignoreDiscoveredModel,
  buildAutoModelArgs,
  inferModelMeta,
} from '../server/model-scanner.js';
import { Store } from '../server/store.js';
import { createApp } from '../server/server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TMP_ROOT = path.resolve(__dirname, '..', '..', '.test-tmp', `model-scanner-${Date.now()}`);

test.after(() => {
  fs.rmSync(TMP_ROOT, { recursive: true, force: true });
});

test('isSafeModelDir: 硬拒绝 C 盘、UNC 路径与空字节，放行 D/E 盘', () => {
  assert.equal(isSafeModelDir('C:\\Models'), false);
  assert.equal(isSafeModelDir('c:/models'), false);
  assert.equal(isSafeModelDir('C:'), false);
  assert.equal(isSafeModelDir('\\\\server\\share\\models'), false);
  assert.equal(isSafeModelDir('D:\\Models\\bad\0dir'), false);
  assert.equal(isSafeModelDir(''), false);
  assert.equal(isSafeModelDir('D:\\DeepSeek-R1-7B\\model'), true);
  assert.equal(isSafeModelDir('E:\\AI-Models'), true);
});

test('scanDirForGguf: 自动合并分片 GGUF、配对 mmproj 且按文件名推断角色', () => {
  const dir = path.join(TMP_ROOT, 'scan-unit');
  const sub = path.join(dir, 'vl-pack');
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(dir, 'qwen3-14b-instruct-q4_k_m-00001-of-00002.gguf'), 's1');
  fs.writeFileSync(path.join(dir, 'qwen3-14b-instruct-q4_k_m-00002-of-00002.gguf'), 's2');
  fs.writeFileSync(path.join(dir, 'qwen2.5-coder-14b-q4_k_m.gguf'), 'c1');
  fs.writeFileSync(path.join(dir, 'DeepSeek-R1-Distill-Qwen-14B-Q4_K_M.gguf'), 'r1');
  fs.writeFileSync(path.join(sub, 'Qwen2.5-VL-7B-Q4_K_M.gguf'), 'v1');
  fs.writeFileSync(path.join(sub, 'mmproj-Qwen2.5-VL-7B-f16.gguf'), 'mm1');

  const items = scanDirForGguf(dir);
  assert.equal(items.length, 4, '2 个分片应合并为 1 个模型，且 mmproj 不单独成条');

  const sharded = items.find((x) => x.filename.includes('qwen3-14b'));
  assert.ok(sharded && sharded.sharded && sharded.shards === 2);
  assert.equal(sharded.slot, 'chat');

  const coder = items.find((x) => x.filename.includes('coder'));
  assert.equal(coder.kindTag, 'code');

  const r1 = items.find((x) => x.filename.includes('DeepSeek-R1'));
  assert.equal(r1.kindTag, 'reasoning');

  const vl = items.find((x) => x.filename.includes('VL-7B'));
  assert.equal(vl.kindTag, 'vision');
  assert.equal(vl.slot, 'vision');
  assert.ok(vl.mmprojPath.toLowerCase().includes('mmproj'));
});

test('inferModelMeta & buildAutoModelArgs: 视觉模型自动配 --mmproj 且 -ngl 0', () => {
  const vMeta = inferModelMeta('minicpm-v-2.6-Q4_K_M.gguf', true);
  assert.equal(vMeta.kindTag, 'vision');
  const args = buildAutoModelArgs(
    { ggufPath: 'E:\\models\\minicpm-v.gguf', mmprojPath: 'E:\\models\\mmproj-f16.gguf', alias: 'minicpm-v' },
    8088,
  );
  assert.equal(args.length, 2);
  assert.ok(args[0][1].includes('--mmproj'));
  assert.equal(args[0][1][args[0][1].indexOf('-ngl') + 1], '0');
  assert.equal(args[0][1][args[0][1].indexOf('--port') + 1], '8088');
});

test('syncDiscoveredModels + ignoreDiscoveredModel: 幂等去重 + 忽略后不再弹回', () => {
  const dataDir = path.join(TMP_ROOT, 'store-sync');
  fs.mkdirSync(dataDir, { recursive: true });
  const modelRoot = path.join(TMP_ROOT, 'root-sync');
  const extraDir = path.join(TMP_ROOT, 'extra-sync');
  fs.mkdirSync(path.join(modelRoot, 'model'), { recursive: true });
  fs.mkdirSync(extraDir, { recursive: true });
  // 内置同名文件不重复入列
  fs.writeFileSync(path.join(modelRoot, 'model', 'Qwen3.5-4B-Q4_K_M.gguf'), 'builtin');
  // 新模型文件
  fs.writeFileSync(path.join(modelRoot, 'model', 'gemma-3-12b-q4_k_m.gguf'), 'g1');
  fs.writeFileSync(path.join(extraDir, 'llama-3.3-8b-q4_k_m.gguf'), 'l1');

  const store = new Store(dataDir);
  store.db.settings.modelScanDirs = [extraDir];

  const r1 = syncDiscoveredModels(store, {
    modelRootDir: modelRoot,
    builtinGgufNames: ['Qwen3.5-4B-Q4_K_M.gguf'],
    portStart: 8085,
  });
  assert.equal(r1.scanned, 2);
  assert.equal(r1.added.length, 2);
  assert.deepEqual(
    r1.added.map((m) => m.baseUrl),
    ['http://127.0.0.1:8085/v1', 'http://127.0.0.1:8086/v1'],
  );

  // 第二次扫描完全幂等
  const r2 = syncDiscoveredModels(store, {
    modelRootDir: modelRoot,
    builtinGgufNames: ['Qwen3.5-4B-Q4_K_M.gguf'],
    portStart: 8085,
  });
  assert.equal(r2.added.length, 0);
  assert.equal(r2.existing.length, 2);

  // 忽略其中一个后再次扫描，不再弹回
  const targetId = r1.added[0].id;
  const ig = ignoreDiscoveredModel(store, targetId);
  assert.equal(ig.ok, true);
  const r3 = syncDiscoveredModels(store, {
    modelRootDir: modelRoot,
    builtinGgufNames: ['Qwen3.5-4B-Q4_K_M.gguf'],
    portStart: 8085,
  });
  assert.equal(r3.added.length, 0);
  assert.equal(r3.hidden.length, 1);
  assert.ok(!store.db.settings.models.some((m) => m.id === targetId));
});

test('API 集成: /api/local/scan + /api/local/scan-dirs + 动态启停 + /api/local/ignore + /api/version', async () => {
  const dataDir = path.join(TMP_ROOT, 'api-data');
  fs.mkdirSync(dataDir, { recursive: true });
  const modelRoot = path.join(TMP_ROOT, 'api-models');
  const extraDir = path.join(TMP_ROOT, 'api-extra');
  fs.mkdirSync(path.join(modelRoot, 'model'), { recursive: true });
  fs.mkdirSync(path.join(extraDir, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(extraDir, 'sub', 'glm4-9b-chat-q4_k_m.gguf'), 'fake-gguf');

  process.env.MODEL_DIR = modelRoot;
  process.env.NO_AUTOSTART = '1';
  const portBase = crypto.randomInt(9300, 9700);
  process.env.MODEL_PORT_BASE = String(portBase);

  const store = new Store(dataDir);
  const app = createApp(store);
  const srv = http.createServer(app);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  const base = `http://127.0.0.1:${port}`;

  const reqJson = async (url, opts = {}) => {
    const r = await fetch(`${base}${url}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    const body = await r.json().catch(() => ({}));
    return { status: r.status, body };
  };

  try {
    // 1. C 盘扫描目录必须被拒
    const badDir = await reqJson('/api/local/scan-dirs', {
      method: 'PUT',
      body: JSON.stringify({ extraDirs: ['C:\\Windows\\Models'] }),
    });
    assert.equal(badDir.status, 400);
    assert.match(String(badDir.body.error || ''), /C 盘/);

    // 2. 设置合法 D/E 盘额外目录后扫描，自动加入新 GGUF
    const okDir = await reqJson('/api/local/scan-dirs', {
      method: 'PUT',
      body: JSON.stringify({ autoScanModels: true, extraDirs: [extraDir] }),
    });
    assert.equal(okDir.status, 200);
    assert.equal(okDir.body.extraDirs.length, 1);

    const scan = await reqJson('/api/local/scan', { method: 'POST', body: '{}' });
    assert.equal(scan.status, 200);
    assert.equal(scan.body.addedCount, 1);
    const addedId = scan.body.added[0].id;
    assert.match(addedId, /^auto-[a-f0-9]{8}$/);

    // 3. /api/local/status 立即包含该自动发现模型且 files=true, auto=true
    const st = await reqJson('/api/local/status');
    assert.equal(st.status, 200);
    const row = st.body.models.find((m) => m.kind === addedId);
    assert.ok(row, 'status 应包含自动识别模型');
    assert.equal(row.auto, true);
    assert.equal(row.files, true);

    // 4. /api/local/ensure 按 modelId 自动识别并定位到该模型
    const ens = await reqJson('/api/local/ensure', {
      method: 'POST',
      body: JSON.stringify({ modelId: addedId, force: true }),
    });
    // 无 llama-server.exe 时应返回 409/files/launcher 提示，而不是 400 "没有这个模型" 或 "not-local"
    assert.notEqual(ens.body.reason, 'not-local');
    assert.notEqual(ens.status, 400);

    // 5. /api/local/ignore 忽略后，再扫不再加回
    const ig = await reqJson('/api/local/ignore', {
      method: 'POST',
      body: JSON.stringify({ id: addedId }),
    });
    assert.equal(ig.status, 200);
    assert.equal(ig.body.ok, true);

    const scan2 = await reqJson('/api/local/scan', { method: 'POST', body: '{}' });
    assert.equal(scan2.body.addedCount, 0);
    assert.equal(scan2.body.hiddenCount, 1);

    // 6. /api/version 返回版本清单结构完整
    const ver = await reqJson('/api/version');
    assert.equal(ver.status, 200);
    assert.ok(typeof ver.body.version === 'string' && ver.body.version.length > 0);
    assert.ok(typeof ver.body.buildHash === 'string');
    assert.ok(ver.body.packages && typeof ver.body.packages === 'object');
  } finally {
    await new Promise((r) => srv.close(r));
    delete process.env.MODEL_PORT_BASE;
  }
});
