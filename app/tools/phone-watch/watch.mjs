// 月虹的手机眼睛：adb 抓手机画面 → 投喂工作台「屏幕助手」流水线
// 用法: node watch.mjs [设备序列号] [抓帧间隔秒] [会话分钟]
//       node watch.mjs --once   ← 试跑：抓2帧→立即结束整理→退出
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCleanup } from './cleanup.mjs';

const pexec = promisify(execFile);
const ADB = 'D:\\platform-tools\\adb.exe';
const BASE = 'http://127.0.0.1:8787';
const LOG = 'D:\\long.app\\app\\tools\\phone-watch\\watch.log';
// 囤帧闭环目录：与本脚本同级的 pending/ 与 quarantine/
const CLEAN = makeCleanup(path.dirname(fileURLToPath(import.meta.url)));

const args = process.argv.slice(2);
const ONCE = args.includes('--once');
const pos = args.filter((a) => !a.startsWith('--'));
const USB_SERIAL = pos[0] || '10AFCZ1FYC00342';
const WIFI_TARGET = pos[3] || '192.168.5.30:5555'; // 手机无线adb（重启手机后失效，插线会自动重建）
let target = null;
const INTERVAL = (Number(pos[1]) || 25) * 1000;
const WINDOW = (Number(pos[2]) || 10) * 60000;

async function resolveDevice() {
  const listed = async () => {
    const { stdout } = await pexec(ADB, ['devices']);
    return stdout.split(/\r?\n/).filter((l) => l.endsWith('\tdevice')).map((l) => l.split('\t')[0]);
  };
  let devs = await listed();
  if (target && devs.includes(target)) return true;
  if (devs.includes(WIFI_TARGET)) { target = WIFI_TARGET; return true; }
  if (devs.includes(USB_SERIAL)) {
    target = USB_SERIAL;
    // 顺手把无线模式拉起来，方便随时拔线
    if (!devs.includes(WIFI_TARGET)) {
      try { await pexec(ADB, ['-s', USB_SERIAL, 'tcpip', '5555']); await new Promise((r) => setTimeout(r, 2500)); await pexec(ADB, ['connect', WIFI_TARGET]); } catch {}
      devs = await listed();
      if (devs.includes(WIFI_TARGET)) target = WIFI_TARGET;
    }
    return true;
  }
  try { await pexec(ADB, ['connect', WIFI_TARGET]); devs = await listed(); } catch {}
  if (devs.includes(WIFI_TARGET)) { target = WIFI_TARGET; return true; }
  return false;
}

function log(msg) {
  const line = `[${new Date().toLocaleString('zh-CN')}] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(LOG, line + '\n'); } catch {}
}

async function snap() {
  const { stdout } = await pexec(ADB, ['-s', target, 'exec-out', 'screencap', '-p'], {
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'buffer',
  });
  return stdout;
}
async function pushFrame(buf) {
  let r = await fetch(BASE + '/api/screen/frame', { method: 'POST', body: buf });
  if (r.status === 429) {
    await finishSession();
    r = await fetch(BASE + '/api/screen/frame', { method: 'POST', body: buf });
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}
async function finishSession() {
  log('会话到点，交给柳月虹整理（OCR 需要一两分钟）…');
  const r = await fetch(BASE + '/api/screen/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(600000),
  });
  const j = await r.json().catch(() => ({}));
  log(`整理完成：${(j.items || []).length} 条待确认 · 摘要：${String(j.summary || '无').slice(0, 80)}`);
  return j;
}

async function main() {
  log(`手机眼睛启动：无线=${WIFI_TARGET} / USB=${USB_SERIAL} 间隔=${INTERVAL / 1000}s 会话=${WINDOW / 60000}min${ONCE ? '（试跑模式）' : ''}`);
  // 启动兜底（第六节）：空件即删、超48h挪隔离、隔离7天过期删；然后把上次囤的帧补交出去
  try {
    const sw = CLEAN.sweep();
    if (sw.removed || sw.moved) log(`清理兜底：删 ${sw.removed} 个、挪隔离 ${sw.moved} 个`);
    if (CLEAN.pendingCount()) {
      const d = await CLEAN.drain(pushFrame);
      if (d.sent || d.quarantined) log(`上次囤帧补交：送出 ${d.sent}${d.quarantined ? `、隔离 ${d.quarantined}` : ''}${d.paused ? '（服务器仍不可达，继续囤着）' : ''}`);
    }
  } catch (e) { log(`启动清理异常（不影响本轮观察）：${String(e.message || e).slice(0, 80)}`); }
  let winStart = Date.now();
  let count = 0;
  let ticks = 0;
  let lastHash = '';
  let skippedDup = 0;

  while (true) {
    ticks++;
    if (ONCE && (count >= 2 || ticks > 6)) break;
    try {
      if (!(await resolveDevice())) {
        if (ticks % 12 === 1) log('手机还没连上（无线/USB 都没有），继续等…');
        await new Promise((r) => setTimeout(r, INTERVAL));
        continue;
      }
      const buf = await snap();
      const h = createHash('md5').update(buf).digest('hex');
      if (h === lastHash) {
        skippedDup++;
        if (skippedDup % 12 === 1) log(`画面没变化（锁屏/静止），跳过（已连续跳 ${skippedDup} 次）`);
      } else {
        lastHash = h;
        let j = null;
        try {
          j = await pushFrame(buf);
        } catch (e) {
          // 投喂失败：囤本地待补交（第六节闭环：电脑断/服务崩都不丢帧）
          CLEAN.savePending(buf, h.slice(0, 8));
          log(`投喂失败：已囤帧（待补 ${CLEAN.pendingCount()}），恢复后自动补交——${String(e.message || e).slice(0, 60)}`);
          try {
            const d = await CLEAN.drain(pushFrame);
            if (d.sent) log(`即时补交 ${d.sent} 张${d.paused ? '（服务器又断了，剩下继续囤）' : ''}`);
            if (d.quarantined) log(`${d.quarantined} 张连续传不上，已挪进隔离夹`);
          } catch { /* 下轮再试 */ }
        }
        if (j) {
          count++;
          if (count % 5 === 1) log(`已投喂第 ${j.frames} 帧`);
          if (!ONCE && Date.now() - winStart > WINDOW) {
            await finishSession();
            winStart = Date.now();
            skippedDup = 0;
          }
        }
      }
    } catch (e) {
      const m = String(e.message || e);
      if (/device|offline|unauthorized|econnreset|timeout/i.test(m)) {
        target = null;
        log('连接断了：拔线/重启过？插一下线就自动恢复（无线也会自己重连）');
      } else log('出错：' + m.slice(0, 120));
    }
    await new Promise((r) => setTimeout(r, ONCE ? 3000 : INTERVAL));
    if (ONCE && count >= 2) break;
  }
  await finishSession();
  log('试跑结束——去工作台「屏幕助手」卡里看整理出的清单，勾选即入账');
}
main();
