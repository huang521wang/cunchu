import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/server.js';

/**
 * v1.74 权限分级回归：访客码=只能聊天且数据隔离、错码锁定、恢复码一次性、设备封禁。
 * 非本机访问用 X-Forwarded-For 模拟（中间件对隧道/代理头认账）。
 */

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'longapp-auth-'));
}

const FWD = { 'X-Forwarded-For': '9.9.9.9' };
const JH = { 'Content-Type': 'application/json' };

test('auth：访客限能/隔离/锁定/恢复码/封禁 全链路', async () => {
  const dir = tmpDir();
  process.env.MEMORY_DIR = path.join(dir, 'memory-files');
  const { server, store, port } = await startServer({ dataDir: dir, port: 0, openBrowser: false });
  const base = `http://127.0.0.1:${port}`;
  const pin = JSON.parse(fs.readFileSync(path.join(dir, 'lan-access.json'), 'utf8')).pin;
  try {
    const devG = 'd-guest001';
    // 1) 错码被拒（第 1 次失败）
    let r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { ...FWD, ...JH }, body: JSON.stringify({ device: devG, code: '000001' }) });
    assert.equal(r.status, 401, '错码应 401');

    // 2) 亲友码登录 → guest 角色 + 令牌
    const gc = store.db.settings.auth.guestCode;
    r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { ...FWD, ...JH }, body: JSON.stringify({ device: devG, code: gc }) });
    assert.equal(r.status, 200, '亲友码应登录成功');
    const gj = await r.json();
    assert.equal(gj.role, 'guest');
    const gt = gj.token;
    const gh = { ...JH, ...FWD, 'x-wb-token': gt };

    // 3) 访客摸私密集合 → 403；写别的集合 → 403
    r = await fetch(`${base}/api/tasks`, { headers: { ...FWD, 'x-wb-token': gt } });
    assert.equal(r.status, 403, '访客不能读 tasks');
    r = await fetch(`${base}/api/memos`, { method: 'POST', headers: gh, body: JSON.stringify({ text: 'x' }) });
    assert.equal(r.status, 403, '访客不能写 memos');

    // 4) /api/all 对访客降级：只回本人聊天，settings 为 null
    r = await fetch(`${base}/api/all`, { headers: { ...FWD, 'x-wb-token': gt } });
    const all = await r.json();
    assert.equal(all.role, 'guest');
    assert.equal(all.settings, null, '访客拿不到设置');

    // 5) 访客写自己聊天：dev 由服务端钉死；管理员的私聊访客看不见
    await fetch(`${base}/api/chatMessages`, { method: 'POST', headers: { ...JH, 'x-workbench-pin': pin }, body: JSON.stringify({ role: 'user', content: '主人的私密消息' }) });
    r = await fetch(`${base}/api/chatMessages`, { method: 'POST', headers: gh, body: JSON.stringify({ role: 'user', content: '访客来聊', dev: 'd-spoof', role2: 'x' }) });
    const guestMsg = await r.json();
    assert.equal(guestMsg.dev, devG, 'dev 必须是本人设备码');
    r = await fetch(`${base}/api/chatMessages`, { headers: { ...FWD, 'x-wb-token': gt } });
    const mine = await r.json();
    assert.ok(Array.isArray(mine) && mine.length === 1, '访客只看到自己 1 条');
    assert.equal(mine[0].dev, devG);
    assert.ok(!JSON.stringify(mine).includes('主人的私密消息'), '管理员消息绝不外泄');

    // 6) 防爆破：注意第 2 步的成功登录会清零计数——从这起连错 5 次才锁
    for (let i = 0; i < 5; i++) {
      await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { ...FWD, ...JH }, body: JSON.stringify({ device: devG, code: 'bad00' + i }) });
    }
    r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { ...FWD, ...JH }, body: JSON.stringify({ device: devG, code: gc }) });
    assert.equal(r.status, 429, '错 5 次应锁定');
    // 其他来源不受影响（分桶）
    r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'X-Forwarded-For': '8.8.8.8', ...JH }, body: JSON.stringify({ device: 'd-otherdev', code: pin }) });
    assert.equal(r.status, 200, '锁定只针对肇事来源');
    const aj = await r.json();
    assert.equal(aj.role, 'admin', '主口令=管理员');

    // 7) 恢复码一次性：兑换成功→角色 admin，旧码立刻失效，新码已生成
    const rec = store.db.settings.auth.recovery;
    r = await fetch(`${base}/api/auth/redeem-recovery`, { method: 'POST', headers: { 'X-Forwarded-For': '7.7.7.7', ...JH }, body: JSON.stringify({ code: rec }) });
    assert.equal(r.status, 200);
    const rj = await r.json();
    assert.equal(rj.role, 'admin');
    r = await fetch(`${base}/api/auth/redeem-recovery`, { method: 'POST', headers: { 'X-Forwarded-For': '7.7.7.7', ...JH }, body: JSON.stringify({ code: rec }) });
    assert.equal(r.status, 401, '旧恢复码必须作废');
    assert.notEqual(store.db.settings.auth.recovery, rec, '应已换新码');

    // 8) 管理员封禁设备：令牌即刻作废（匿名化→401/403），且无法再登录（403）
    r = await fetch(`${base}/api/auth/devices/${devG}`, { method: 'POST', headers: { ...JH, 'X-Forwarded-For': '8.8.8.8', 'x-wb-token': aj.token }, body: JSON.stringify({ role: 'blocked' }) });
    assert.equal(r.status, 200);
    r = await fetch(`${base}/api/chatMessages`, { headers: { 'X-Forwarded-For': '6.6.6.6', 'x-wb-token': gt } });
    assert.ok([401, 403].includes(r.status), '被封设备的令牌应立刻作古，实得 ' + r.status);
    r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'X-Forwarded-For': '6.6.6.6', ...JH }, body: JSON.stringify({ device: devG, code: gc }) });
    assert.equal(r.status, 403, '封禁设备连正确码也应拒登');

    // 9) wipe 回归（21:28 崩溃实录）：清空数据绝不能把门禁洗掉——设备/码/令牌必须原样活着
    r = await fetch(`${base}/api/wipe`, { method: 'POST', headers: JH, body: JSON.stringify({ confirm: '清空' }) });
    assert.equal(r.status, 200);
    r = await fetch(`${base}/api/auth/devices`);
    assert.equal(r.status, 200, 'wipe 后 devices 路由不能炸');
    const devsAfter = await r.json();
    assert.ok(devsAfter.find((d) => d.code === devG && d.role === 'blocked'), '封禁记录应活过 wipe');
    r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'X-Forwarded-For': '5.5.5.5', ...JH }, body: JSON.stringify({ device: 'd-afterwipe', code: store.db.settings.auth.guestCode }) });
    assert.equal(r.status, 200, 'wipe 后亲友码仍可用（同一个码）');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('auth：两台访客设备会话互不可见且不可互改互删；管理员可见全部', async () => {
  const dir = tmpDir();
  process.env.MEMORY_DIR = path.join(dir, 'memory-files');
  const { server, store, port } = await startServer({ dataDir: dir, port: 0, openBrowser: false });
  const base = `http://127.0.0.1:${port}`;
  try {
    const gc = store.db.settings.auth.guestCode;
    const loginAs = async (device, ip) => {
      const r = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'X-Forwarded-For': ip, ...JH },
        body: JSON.stringify({ device, code: gc }),
      });
      assert.equal(r.status, 200);
      return (await r.json()).token;
    };

    const tokA = await loginAs('d-guestA01', '10.0.0.1');
    const tokB = await loginAs('d-guestB02', '10.0.0.2');
    const hA = { 'X-Forwarded-For': '10.0.0.1', 'x-wb-token': tokA, ...JH };
    const hB = { 'X-Forwarded-For': '10.0.0.2', 'x-wb-token': tokB, ...JH };

    const msgA = await (await fetch(`${base}/api/chatMessages`, { method: 'POST', headers: hA, body: JSON.stringify({ role: 'user', content: 'A的悄悄话' }) })).json();
    const msgB = await (await fetch(`${base}/api/chatMessages`, { method: 'POST', headers: hB, body: JSON.stringify({ role: 'user', content: 'B的悄悄话' }) })).json();

    // 各自只看到自己的 1 条
    const listA = await (await fetch(`${base}/api/chatMessages`, { headers: hA })).json();
    const listB = await (await fetch(`${base}/api/chatMessages`, { headers: hB })).json();
    assert.equal(listA.length, 1);
    assert.equal(listA[0].content, 'A的悄悄话');
    assert.equal(listB.length, 1);
    assert.equal(listB[0].content, 'B的悄悄话');

    // B 企图改/删 A 的消息 → 403
    const patchCross = await fetch(`${base}/api/chatMessages/${msgA.id}`, { method: 'PATCH', headers: hB, body: JSON.stringify({ content: '篡改' }) });
    assert.equal(patchCross.status, 403, '访客不能修改其他访客的聊天记录');
    const delCross = await fetch(`${base}/api/chatMessages/${msgA.id}`, { method: 'DELETE', headers: hB });
    assert.equal(delCross.status, 403, '访客不能删除其他访客的聊天记录');

    // 管理员看得到两条
    const adminList = await (await fetch(`${base}/api/chatMessages`)).json();
    assert.equal(adminList.length, 2);
    assert.ok(adminList.some((m) => m.id === msgA.id) && adminList.some((m) => m.id === msgB.id));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
