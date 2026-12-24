// 手机眼电脑侧囤帧闭环单测（cleanup.mjs）——对应《桌宠与外联-明日接续.md》第六节验收
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeCleanup, isTransportErr } from '../tools/phone-watch/cleanup.mjs';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'longapp-cleanup-'));
}
const BUF = Buffer.from('fake-jpeg-bytes');

test('savePending：0 字节坏帧直接不收', () => {
  const c = makeCleanup(tmpDir());
  assert.equal(c.savePending(Buffer.alloc(0), 'x'), null);
  assert.equal(c.pendingCount(), 0);
  assert.ok(c.savePending(BUF, 'ok'));
  assert.equal(c.pendingCount(), 1);
});

test('drain：服务器恢复后按时序补交，成功即删', async () => {
  const c = makeCleanup(tmpDir());
  c.savePending(Buffer.from('a'), '1');
  c.savePending(Buffer.from('b'), '2');
  const order = [];
  const d = await c.drain(async (buf) => { order.push(buf.toString()); });
  assert.deepEqual(order, ['a', 'b']); // 按 mtime 时序
  assert.equal(d.sent, 2);
  assert.equal(c.pendingCount(), 0);
});

test('drain：网络不可达 → 暂停且不计坏帧（不误隔离）', async () => {
  const c = makeCleanup(tmpDir(), { maxFails: 1 });
  c.savePending(BUF, 'x');
  const d = await c.drain(async () => { throw new TypeError('fetch failed'); });
  assert.equal(d.paused, true);
  assert.equal(d.quarantined, 0);
  assert.equal(c.pendingCount(), 1); // 继续囤着
});

test('drain：逻辑失败连续 3 次 → 进隔离夹', async () => {
  const c = makeCleanup(tmpDir(), { maxFails: 3 });
  c.savePending(BUF, 'bad');
  const err = () => { throw new Error('HTTP 415'); };
  for (let i = 0; i < 2; i++) {
    const d = await c.drain(err);
    assert.equal(d.quarantined, 0);
  }
  const d3 = await c.drain(err);
  assert.equal(d3.quarantined, 1);
  assert.equal(c.pendingCount(), 0);
  assert.equal(c.quarantineCount(), 1);
});

test('sweep：空件即删、pending 超 48h 挪隔离、隔离 7 天过期删、LRU 上限', () => {
  const base = tmpDir();
  let clock = 1700000000000;
  const c = makeCleanup(base, { maxPending: 3, staleHours: 48, quarantineDays: 7, now: () => clock });
  // 空文件
  fs.mkdirSync(path.join(base, 'pending'), { recursive: true });
  fs.writeFileSync(path.join(base, 'pending', '0-empty.jpg'), '');
  // 一帧超龄（mtime 拨回 49 小时前）
  const old = c.savePending(BUF, 'old');
  const t = clock - 49 * 3600e3;
  fs.utimesSync(old, new Date(t), new Date(t));
  // 隔离夹里一帧过期 8 天
  fs.mkdirSync(path.join(base, 'quarantine'), { recursive: true });
  const qf = path.join(base, 'quarantine', 'rotten.jpg');
  fs.writeFileSync(qf, BUF);
  const t2 = clock - 8 * 864e5;
  fs.utimesSync(qf, new Date(t2), new Date(t2));
  const r = c.sweep();
  assert.equal(r.removed, 2); // 空件 + 过期隔离
  assert.equal(r.moved, 1);   // 超龄 pending → 隔离
  assert.equal(c.pendingCount(), 0);
  // LRU：塞 5 张只留 3 张最旧被删（savePending 自带裁剪）
  for (let i = 0; i < 5; i++) { clock += 1000; c.savePending(BUF, 'l' + i); }
  assert.equal(c.pendingCount(), 3);
});

test('isTransportErr：断网类误报拦截 / HTTP 业务错不算', () => {
  assert.equal(isTransportErr(new TypeError('fetch failed')), true);
  assert.equal(isTransportErr(Object.assign(new Error('x'), { code: 'ECONNREFUSED' })), true);
  assert.equal(isTransportErr(new Error('fetch failed')), true);
  assert.equal(isTransportErr(new Error('HTTP 415')), false);
  assert.equal(isTransportErr(new Error('too many frames')), false);
});
