// 月虹桌宠 · 主进程：透明置顶小人 + 托盘 + 看电视进程管理
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');

const NODE = 'C:\\Program Files\\nodejs\\New Folder\\node.exe';
// 注意：不要禁用硬件加速——那会让 125% DPI 下的透明窗位图拉伸发糊、点击坐标偏移
app.commandLine.appendSwitch('allow-file-access-from-files'); // 允许canvas读取file://视频像素做轮廓判定
const TV = path.join('D:', '月虹桌宠', 'tv', 'tv.mjs');
const WORKBENCH = 'http://127.0.0.1:8787';
const TABLE_PAGE = 'http://127.0.0.1:8787/concept/' + encodeURIComponent('她的小桌子.html');
const CARD_PAGE = 'http://127.0.0.1:8787/concept/' + encodeURIComponent('柳月虹外联.html');

let win = null, tray = null, tvProc = null;

function createPet() {
  const { width, height } = require('electron').screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: 382, height: 434,
    x: width - 410, y: height - 470,
    transparent: !process.env.PET_SOLID, frame: false, alwaysOnTop: true,
    backgroundColor: process.env.PET_SOLID ? '#ffe9f3' : undefined,
    resizable: false, skipTaskbar: true, hasShadow: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  // 边缘框优化：默认整窗鼠标穿透（forward 保留 hover 事件），
  // 渲染层发现指针真的碰到她/按钮/气泡时才"实体化"接收点击
  win.setIgnoreMouseEvents(true, { forward: true });
  ipcMain.on('hit-set', (e, on) => {
    try { win.setIgnoreMouseEvents(!on, { forward: true }); } catch { /* 窗口已关 */ }
  });
  win.webContents.on('did-finish-load', () => {
    console.log('[pet] page loaded');
    win.webContents.executeJavaScript('setTimeout(()=>window.speakTasks&&window.speakTasks(true),3000)').catch(() => {});
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('did-fail-load', (e, c, d) => console.log('[pet] LOAD FAIL', c, d));
  win.on('show', () => console.log('[pet] shown at', JSON.stringify(win.getBounds())));
  win.loadFile(path.join(__dirname, 'index.html'), { query: { v: Date.now() } });
}

function sendPet(channel, data) { if (win && !win.isDestroyed()) win.webContents.send(channel, data); }

ipcMain.on('pet-move', (e, dx, dy) => {
  if (!win) return;
  const wa = require('electron').screen.getPrimaryDisplay().workArea;
  const [x0, y0] = win.getPosition();
  const nx = Math.min(Math.max(x0 + dx, wa.x - 93), wa.x + wa.width - 289);
  const ny = Math.min(Math.max(y0 + dy, wa.y - 157), wa.y + wa.height - 379);
  win.setPosition(nx, ny); // 只移动不缩窗（旧版 setBounds 会把窗裁回 250 宽，右侧按钮就是这么没的）
});
// v1.71.1 绝对锚定落位：渲染端拖起时取一次窗口原点，之后每帧直接给目标坐标——
// 不再"读位置+加增量"，125% DPI 取整残差不累积，右下飘逸根治。
// 夹取按鱼身（窗口内 x95..287 / y159..377）算，透明边允许越界 → 她能贴屏幕最右/最底。
ipcMain.handle('pet-anchor', () => (win ? win.getPosition() : [0, 0]));
ipcMain.on('pet-move-to', (e, ax, ay) => {
  if (!win) return;
  const wa = require('electron').screen.getPrimaryDisplay().workArea;
  const nx = Math.min(Math.max(ax, wa.x - 93), wa.x + wa.width - 289);
  const ny = Math.min(Math.max(ay, wa.y - 157), wa.y + wa.height - 379);
  win.setPosition(nx, ny);
});

function startTv(kw, minutes) {
  if (tvProc) { sendPet('tv-status', '已经在看啦，别急'); return; }
  sendPet('tv-status', '出发！' + (kw || '随便逛逛'));
  tvProc = spawn(NODE, [TV, kw || '科技', String(minutes || 4)], { windowsHide: false });
  tvProc.stdout.on('data', (b) => {
    const s = String(b).trim();
    if (s.startsWith('TV:')) sendPet('tv-status', s.slice(3));
  });
  tvProc.on('exit', () => {
    tvProc = null;
    sendPet('tv-status', '回来啦~');
    // 阿珑指令（12-19）：值班期间连读不设上限——休息3分钟自动开下一课
    if (effective === 'her') {
      const h = new Date().getHours();
      if (h >= 8 && h < 24) setTimeout(() => { if (effective === 'her' && !tvProc) startTv('AUTO', 0); }, 3 * 60 * 1000);
    }
  });
}

ipcMain.on('tv-go', (e, kw, min) => { console.log('[pet] tv-go', kw, min); startTv(kw, min); });
ipcMain.on('tv-stop', () => { if (tvProc) { try { tvProc.kill(); } catch {} } });
ipcMain.on('open-url', (e, u) => { console.log('[pet] open-url', u); shell.openExternal(u); });

// ── 桌面漫步：主进程平滑移动窗口，回头告诉朝向 ──
let walkTimer = null;
ipcMain.on('pet-walk', (e, targetX) => {
  if (walkTimer || !win) return;
  const wa = require('electron').screen.getPrimaryDisplay().workArea;
  const [x0, y0] = win.getPosition();
  let x = x0;
  const dir = targetX < x0 ? -1 : 1;
  sendPet('facing', dir);
  const step = 3 * dir;
  walkTimer = setInterval(() => {
    if (!win) { clearInterval(walkTimer); walkTimer = null; return; }
    x += step;
    const hop = Math.round(Math.sin(x / 14) * 4);
    win.setBounds({ x, y: y0 + hop, width: 382, height: 434 });
    if ((dir > 0 && x >= targetX) || (dir < 0 && x <= targetX) || x < wa.x - 93 || x > wa.x + wa.width - 289) {
      clearInterval(walkTimer); walkTimer = null;
      ipcMain.emit('pet-arrived');
      win.webContents.send('pet-arrived');
    }
  }, 40);
});

// ── 交班传感器：每班状态= 手动档(auto/her/watch) + 系统空闲 ──
let shiftMode = 'auto', effective = 'watch';
async function refreshShift() {
  try {
    const r = await fetch('http://127.0.0.1:8787/api/shift');
    shiftMode = (await r.json()).shift || 'auto';
  } catch { /* 服务器没起就维持现状 */ }
  const idle = powerMonitor.getSystemIdleTime();
  const eff = shiftMode === 'auto' ? (idle >= 900 ? 'her' : 'watch') : shiftMode;
  if (eff !== effective) {
    const prev = effective;
    effective = eff;
    sendPet('shift-state', { mode: shiftMode, eff });
    if (eff === 'her' && prev === 'watch') {
      sendPet('tv-status', '电脑归我啦，我自习去~');
      if (!tvProc) startTv('AUTO', 25); // 交班即开一课，不空等90分钟
    }
    if (eff === 'watch' && prev === 'her') {
      sendPet('tv-status', '你回来啦，我边上待命');
      if (tvProc) { try { tvProc.kill(); } catch {} tvProc = null; }
    }
  }
}
setInterval(refreshShift, 60000);
// v1.71 工作台遥控：设置页写旗标文件，这里轮询应用（1.5s 内响应；只认变化，防抖）
const VIS_FLAG = path.join('D:', '月虹桌宠', 'pet-vis.flag');
let lastVis = 'show';
setInterval(() => {
  let v = '';
  try { v = fs.readFileSync(VIS_FLAG, 'utf8').trim(); } catch { return; } // 没旗标=不动
  if (!v || v === lastVis) return;
  lastVis = v;
  if (!win || win.isDestroyed()) return;
  if (v === 'hide') win.hide(); else win.show();
}, 1500);
ipcMain.handle('shift-cycle', async () => {
  const next = { auto: 'her', her: 'watch', watch: 'auto' }[shiftMode] || 'her';
  try {
    await fetch('http://127.0.0.1:8787/api/shift', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shift: next }),
    });
  } catch { return { shift: shiftMode, eff: effective, err: true }; }
  shiftMode = next;
  await refreshShift();
  return { shift: shiftMode, eff: effective };
});

// 一键开关：watch ↔ her 二态互切（学习+记录 开 / 只旁观 关）
ipcMain.handle('shift-toggle', async () => {
  const next = effective === 'watch' ? 'her' : 'watch';
  try {
    await fetch('http://127.0.0.1:8787/api/shift', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shift: next }),
    });
  } catch { return { shift: shiftMode, eff: effective, err: true }; }
  shiftMode = next;
  await refreshShift();
  return { shift: next, eff: effective };
});

// ── 自习铃：每90分钟掷骰子，她自己去上一节课（10~22点，55%概率）──
setInterval(() => {
  if (tvProc || effective !== 'her') return; // 非值班不闹腾
  const h = new Date().getHours();
  if (h < 10 || h >= 22) return;
  if (Math.random() < 0.55) startTv('AUTO', 25);
}, 90 * 60 * 1000);

// ── 生活习惯观察（只记 App 名，窗口标题即读即弃不落盘）──
const HABITS_DIR = path.join('D:', '月虹桌宠', 'habits');
require('fs').mkdirSync(HABITS_DIR, { recursive: true });
function dayFile() {
  const d = new Date();
  return path.join(HABITS_DIR, 'usage-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.jsonl');
}
setInterval(() => {
  execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join('D:', '月虹桌宠', 'tools', 'fg.ps1')], { windowsHide: true }, (err, out) => {
    if (err || !out) return;
    const [app, title] = String(out).trim().split('|');
    if (!app) return;
    try {
      require('fs').appendFileSync(dayFile(), JSON.stringify({ ts: Date.now(), app }) + '\n');
    } catch {}
    if (win) sendPet('fg-app', app);
  });
}, 45000);

// 每 30 分钟总结：当日新模式进记忆树；跨天稳定模式进知识库待审
function apiPost(url, obj) {
  return fetch('http://127.0.0.1:8787' + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(obj),
  }).catch(() => {});
}
const sentKB = (() => { try { return new Set(JSON.parse(require('fs').readFileSync(path.join(HABITS_DIR, 'sent.json'), 'utf8'))); } catch { return new Set(); } })();
setInterval(() => {
  const fs2 = require('fs');
  const f = dayFile();
  if (!fs2.existsSync(f)) return;
  const lines = fs2.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  if (lines.length < 20) return; // 观察量不足不乱下结论
  const mins = {};
  for (const l of lines) mins[l.app] = (mins[l.app] || 0) + 45 / 60;
  const top = Object.entries(mins).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const h = new Date().getHours();
  const slot = h < 12 ? '上午' : h < 18 ? '下午' : '晚上';
  const star = top[0];
  if (star && star[1] >= 30) {
    apiPost('/api/memories', { branch: 'life', text: '阿珑' + slot + '最常开着 ' + star[0] + '（今天约' + Math.round(star[1]) + '分钟）', source: 'habit-watch', weight: '1' });
    apiPost('/api/growth/event', { kind: 'habit', data: '她注意到阿珑' + slot + '一直开着「' + star[0] + '」，她偷偷记下了主人的作息' });
  }
  // 跨天规律 → 知识库提案（每天各≥20分钟、出现≥3天、不重复提交）
  const days = fs2.readdirSync(HABITS_DIR).filter((x) => x.startsWith('usage-'));
  if (days.length >= 3) {
    const cnt = {};
    for (const df of days.slice(-7)) {
      const perDay = {};
      for (const l of fs2.readFileSync(path.join(HABITS_DIR, df), 'utf8').split('\n').filter(Boolean)) {
        try { const o = JSON.parse(l); perDay[o.app] = (perDay[o.app] || 0) + 0.75; } catch {}
      }
      for (const [a, m] of Object.entries(perDay)) if (m >= 20) cnt[a] = (cnt[a] || 0) + 1;
    }
    for (const [a, d] of Object.entries(cnt)) {
      if (d >= 3 && !sentKB.has(a) && !/^(electron|powershell|conhost|searchhost|taskmgr)$/i.test(a)) {
        sentKB.add(a);
        apiPost('/api/kb/propose', {
          id: 'habit-' + a.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          category: '01-用户画像',
          title: '生活习惯：常使用 ' + a,
          tags: ['习惯', '桌宠观察'],
          body: '## 一句话\n桌宠连续 ' + d + ' 天观察到阿珑每天较长时间使用「' + a + '」（日均≥20分钟）。\n\n## 要点\n- 数据来源：月虹桌宠前台应用观察（仅 App 名，无窗口标题/内容）\n- 采集起始：' + days[0],
          reason: '桌宠习惯观察满 3 天，自动提案',
          from: 'pet',
        });
        sendPet('habit-hit', a);
      }
      try { fs2.writeFileSync(path.join(HABITS_DIR, 'sent.json'), JSON.stringify([...sentKB])); } catch {}
    }
  }
}, 30 * 60 * 1000);

function buildMenu() {
  return Menu.buildFromTemplate([
    { label: '🖥️ 打开工作台', click: () => shell.openExternal(WORKBENCH) },
    { label: '🛠️ 她的小桌子', click: () => shell.openExternal(TABLE_PAGE) },
    { label: '🪪 人设卡/回灌', click: () => shell.openExternal(CARD_PAGE) },
    { type: 'separator' },
    { label: '📺 看电视(默认科技区)', click: () => startTv('科技', 4) },
    { label: '🧮 上数学课', click: () => startTv('高等数学 极限', 6) },
    { label: '💻 上编程课', click: () => startTv('Python 零基础教程', 6) },
    { label: '📚 随课表自习', click: () => startTv('AUTO', 25) },
    { label: '⏹ 关掉电视', click: () => { if (tvProc) tvProc.kill(); } },
    { type: 'separator' },
    { label: '📖 开工：学习+记录', click: async () => { await fetch('http://127.0.0.1:8787/api/shift', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shift: 'her' }) }); shiftMode = 'her'; refreshShift(); } },
    { label: '👀 旁观：只看不闹', click: async () => { await fetch('http://127.0.0.1:8787/api/shift', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shift: 'watch' }) }); shiftMode = 'watch'; refreshShift(); } },
    { label: '🔄 自动交班（离开15分钟接班）', click: async () => { await fetch('http://127.0.0.1:8787/api/shift', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shift: 'auto' }) }); shiftMode = 'auto'; refreshShift(); } },
    { type: 'separator' },
    { label: '😴 打瞚(隐藏)', click: () => win.hide() },
    { label: '👀 出来(显示)', click: () => win.show() },
    { role: 'quit', label: '退出' },
  ]);
}

const got = app.requestSingleInstanceLock();
if (!got) app.quit();
else {
  app.on('second-instance', () => { if (win) { win.show(); } });
  app.whenReady().then(() => {
    // 工作台口令中间件会拦 Origin:null 的请求；桌宠是本机自己人，出站时去掉 Origin
    try {
      const { session } = require('electron');
      session.defaultSession.webRequest.onBeforeSendHeaders(
        { urls: ['http://127.0.0.1:8787/*', 'http://localhost:8787/*'] },
        (details, cb) => {
          delete details.requestHeaders.Origin;
          cb({ requestHeaders: details.requestHeaders });
        }
      );
    } catch (e) { /* 兜底：失败也不拦启动 */ }
    createPet();
    try {
      tray = new Tray(path.join(__dirname, 'tray.png'));
      tray.setToolTip('月虹桌宠');
      tray.setContextMenu(buildMenu());
      tray.on('click', () => win && win.show());
    } catch (e) { /* 没图标就只留窗口 */ }
  });
  app.on('window-all-closed', () => app.quit());
}
