// 手机眼（电脑侧 watch.mjs）自动清理闭环——见《桌宠与外联-明日接续.md》第六节
// 语义：投喂失败 → 囤进 pending/ → 恢复后按时序补交，成功即删
//       同一帧连续 3 次逻辑失败（非断网）→ 挪进 quarantine/；隔离夹 7 天后自动删
//       兜底 sweep：空文件即删；pending 超 48h → 挪隔离夹；pending 上限 400 张 LRU
// 防呆：重复跑不损坏、服务器不可达时绝不误判为坏帧、全部动作可注入时钟方便测试
import fs from 'node:fs';
import path from 'node:path';

/** 网络层错误（服务器不可达/断连）：不算帧的错，囤着等补交 */
export function isTransportErr(e) {
  const m = [e && e.message, e && e.code, typeof e === 'string' ? e : '', e && e.name].filter(Boolean).join(' ');
  return e instanceof TypeError || /fetch failed|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|aborted|socket hang up|TimeoutError/i.test(m);
}

export function makeCleanup(base, opts = {}) {
  const {
    maxPending = 400,
    maxFails = 3,
    staleHours = 48,
    quarantineDays = 7,
    now = () => Date.now(),
  } = opts;
  const pendingDir = path.join(base, 'pending');
  const quarantineDir = path.join(base, 'quarantine');
  const fails = new Map(); // 文件名 -> 已失败次数（只在内存，重启从头计数可接受）

  const list = (dir) =>
    fs.existsSync(dir)
      ? fs.readdirSync(dir).filter((f) => /\.(png|jpe?g)$/i.test(f)).map((f) => path.join(dir, f))
      : [];
  const byMtime = (files) =>
    files
      .map((p) => { try { return [p, fs.statSync(p).mtimeMs]; } catch { return null; } })
      .filter(Boolean)
      .sort((a, b) => a[1] - b[1]);

  function moveQuarantine(p) {
    fs.mkdirSync(quarantineDir, { recursive: true });
    const q = path.join(quarantineDir, path.basename(p));
    try { fs.renameSync(p, q); return q; } catch { return null; }
  }

  return {
    dirs: { pendingDir, quarantineDir },
    pendingCount() { return list(pendingDir).length; },
    quarantineCount() { return list(quarantineDir).length; },

    /** 囤一帧；0 字节坏帧直接不收（返回 null） */
    savePending(buf, tag = 'frame') {
      if (!buf || !buf.length) return null;
      fs.mkdirSync(pendingDir, { recursive: true });
      const f = path.join(pendingDir, `${now()}-${tag}.jpg`);
      fs.writeFileSync(f, buf);
      // 超上限：最旧的先删（LRU 防膨胀）
      const files = byMtime(list(pendingDir));
      while (files.length > maxPending) {
        const [p] = files.shift();
        try { fs.unlinkSync(p); } catch { /* 下轮再清 */ }
      }
      return f;
    },

    /** 按时序补交。pushFn 成功即删文件；网络错 → 本轮暂停（不计坏帧）；逻辑错 → 计次，满 maxFails 进隔离 */
    async drain(pushFn) {
      let sent = 0, quarantined = 0, paused = false;
      for (const [p] of byMtime(list(pendingDir))) {
        let buf = null;
        try {
          const st = fs.statSync(p);
          if (!st.size) { fs.unlinkSync(p); continue; } // 空文件即删
          buf = fs.readFileSync(p);
        } catch { continue; }
        try {
          await pushFn(buf);
          try { fs.unlinkSync(p); } catch { /* 已送出，残留文件下轮清 */ }
          fails.delete(p);
          sent++;
        } catch (e) {
          if (isTransportErr(e)) { paused = true; break; }
          const n = (fails.get(p) || 0) + 1;
          fails.set(p, n);
          if (n >= maxFails) { if (moveQuarantine(p)) { fails.delete(p); quarantined++; } }
        }
      }
      return { sent, quarantined, paused };
    },

    /** 启动兜底：空件即删 + 超时挪隔离 + 隔离过期删 + pending LRU */
    sweep() {
      let removed = 0, moved = 0;
      for (const [p, mt] of byMtime(list(pendingDir))) {
        try {
          if (!fs.statSync(p).size) { fs.unlinkSync(p); removed++; continue; }
          if (now() - mt > staleHours * 3600e3) { if (moveQuarantine(p)) moved++; }
        } catch { /* 并发下文件可能已没了，忽略 */ }
      }
      for (const [p, mt] of byMtime(list(quarantineDir))) {
        if (now() - mt > quarantineDays * 864e5) {
          try { fs.unlinkSync(p); removed++; } catch { /* 下轮再删 */ }
        }
      }
      const files = byMtime(list(pendingDir));
      while (files.length > maxPending) {
        const [p] = files.shift();
        try { fs.unlinkSync(p); removed++; } catch { /* 下轮再删 */ }
      }
      return { removed, moved };
    },
  };
}
