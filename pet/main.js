// ============================================================================
// [桌宠v2·主进程地图] main.js（v1.76.3 · 灵动交互 + 学习书桌 + 脚底对话 + 深度搜索引擎 + 窗内右键菜单 + 紧凑站位）
// ============================================================================
// 【给阿珑 & 千问 3.8 Flash 的速查说明】
// 1. 窗口尺寸 416×498（原生 1:1 无 zoom），顶部留给气泡与学习书桌，底部留给脚底输入框。
// 2. 30fps 平滑缓动漫步（起步加速→匀速→柔和减速），支持多屏 getDisplayMatching，拖起即停。
// 3. 统一驱动 study-engine.mjs（兼容 tv.mjs）：
//    - 监听 TV_CUE:<phase>|<detail> 实时转给渲染层触发「听课/记笔记/搜索/思考/庆祝」动作
//    - 支持听课模式（tv-go）与浏览器深度搜索模式（search-go）
// 4. 稳定性防崩：监听 render-process-gone / unresponsive 自动重载复活，常驻 fg-helper.ps1 零 C 盘写入，
//    启动写 pet.pid、开机先读 pet-vis.flag 防闪现、右键鱼身弹窗内快捷菜单（v1.76.1 弃用原生托盘弹层，防置顶盖死）。
// ============================================================================
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, powerMonitor, screen, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url'); // [桌宠升级 v1.76.4] 主进程动态 import ESM 需要 file:// URL

// ── [桌宠v2·便携配置加载] ──
function loadPetConfig() {
  const candidates = [
    path.join(__dirname, 'pet.config.json'),
    path.join(__dirname, '..', 'pet.config.json'),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        const j = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (j && typeof j === 'object') return j;
      }
    } catch { /* 配置损坏回落默认 */ }
  }
  return {};
}
const CFG = loadPetConfig();
const PET_HOME = (() => {
  if (process.env.PET_HOME && !/^c:[\\/]/i.test(path.resolve(process.env.PET_HOME))) return path.resolve(process.env.PET_HOME);
  if (CFG.petHome && !/^c:[\\/]/i.test(path.resolve(CFG.petHome))) return path.resolve(CFG.petHome);
  const parent = path.resolve(__dirname, '..');
  if (fs.existsSync(path.join(parent, 'tv')) || fs.existsSync(path.join(parent, 'habits')) || fs.existsSync(path.join(parent, 'pet-vis.flag'))) {
    return parent;
  }
  return fs.existsSync('D:\\月虹桌宠') ? 'D:\\月虹桌宠' : parent;
})();

// 严格限制工作台地址仅允许本机回环，防止配置被改坏引发 SSRF
function safeWorkbenchBase(raw) {
  try {
    const u = new URL(String(raw || 'http://127.0.0.1:8787'));
    const isLoop = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
    if (u.protocol === 'http:' && isLoop && u.port) return u.origin;
  } catch { /* 回落默认 */ }
  return 'http://127.0.0.1:8787';
}

app.commandLine.appendSwitch('allow-file-access-from-files');

const TV = path.join(PET_HOME, 'tv', 'tv.mjs');
const WORKBENCH = safeWorkbenchBase(CFG.workbenchUrl || process.env.WORKBENCH_URL);
const TABLE_PAGE = WORKBENCH + '/concept/' + encodeURIComponent('她的小桌子.html');
const CARD_PAGE = WORKBENCH + '/concept/' + encodeURIComponent('柳月虹外联.html');
const VIS_FLAG = path.join(PET_HOME, 'pet-vis.flag');
const PID_FILE = path.join(PET_HOME, 'pet.pid');
const HABITS_DIR = path.join(PET_HOME, 'habits');
const STUDY_DIR = path.join(PET_HOME, 'study');
const WIN_W = 448;
const WIN_H = 536;

let win = null;
let tray = null;
let tvProc = null;
let fgProc = null;
let quitting = false;

// ── [桌宠v2·多屏工作区边界工具] ──
function getActiveWorkArea() {
  try {
    if (win && !win.isDestroyed()) {
      return screen.getDisplayMatching(win.getBounds()).workArea;
    }
  } catch { /* 回落主屏 */ }
  return screen.getPrimaryDisplay().workArea;
}

// 鱼身+旁观小看板+脚底框在窗口内，透明边允许贴屏幕最右/最底
function clampToWorkArea(ax, ay, wa) {
  const nx = Math.min(Math.max(Math.round(ax), wa.x - 36), wa.x + wa.width - (WIN_W - 40));
  const ny = Math.min(Math.max(Math.round(ay), wa.y - 160), wa.y + wa.height - (WIN_H - 14));
  return [nx, ny];
}

// [第二章·旁观编程应用识别] 识别常见 IDE / 编辑器 / 终端运行环境（只传进程名，绝不采集隐私内容）
function classifyFgApp(appName) {
  const a = String(appName || '').trim();
  const lo = a.toLowerCase();
  if (/^(code|cursor|zcode|trae|windsurf|pycharm64|idea64|webstorm64|devenv|sublime_text|notepad\+\+)$/.test(lo)) {
    const map = { code: 'VS Code', cursor: 'Cursor', zcode: 'ZCode', trae: 'Trae', windsurf: 'Windsurf', pycharm64: 'PyCharm', idea64: 'IDEA', webstorm64: 'WebStorm', devenv: 'Visual Studio', sublime_text: 'Sublime', 'notepad++': 'Notepad++' };
    return { app: a, kind: 'coding', label: map[lo] || a };
  }
  if (/^(windowsterminal|powershell|pwsh|cmd|mintty|git-bash|conemu|wezterm-gui|alacritty|python|python3|node)$/.test(lo)) {
    const map = { windowsterminal: '终端', powershell: 'PowerShell', pwsh: 'PowerShell', cmd: '命令行', mintty: 'Git Bash', 'git-bash': 'Git Bash', python: 'Python 运行', python3: 'Python 运行', node: 'Node 运行' };
    return { app: a, kind: 'run', label: map[lo] || a };
  }
  return { app: a, kind: 'app', label: a };
}

// ── [桌宠v2·零延迟原生 DIP 拖拽 + 平滑缓动漫步] ──
let dragState = null;
let walkTimer = null;

function stopWalk() {
  if (walkTimer) {
    clearInterval(walkTimer);
    walkTimer = null;
  }
}

function readVisFlag() {
  try {
    return fs.readFileSync(VIS_FLAG, 'utf8').trim();
  } catch {
    return '';
  }
}

function writePidFile() {
  try {
    fs.mkdirSync(PET_HOME, { recursive: true });
    fs.writeFileSync(PID_FILE, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), dir: __dirname }));
  } catch { /* 忽略 */ }
}

function cleanPidFile() {
  try {
    if (!fs.existsSync(PID_FILE)) return;
    const raw = fs.readFileSync(PID_FILE, 'utf8').trim();
    const pid = /^\d+$/.test(raw) ? parseInt(raw, 10) : (JSON.parse(raw) || {}).pid;
    if (pid === process.pid) fs.unlinkSync(PID_FILE);
  } catch { /* 忽略 */ }
}

function sendPet(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

function resetToCorner() {
  if (!win || win.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().workArea;
  win.setPosition(wa.x + wa.width - WIN_W - 24, wa.y + wa.height - WIN_H - 28);
}

function createPet() {
  const wa = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x: wa.x + wa.width - WIN_W - 24,
    y: wa.y + wa.height - WIN_H - 28,
    transparent: !process.env.PET_SOLID,
    frame: false,
    alwaysOnTop: true,
    backgroundColor: process.env.PET_SOLID ? '#ffe9f3' : undefined,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  win.setIgnoreMouseEvents(true, { forward: true });

  ipcMain.on('hit-set', (e, on) => {
    try { if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(!on, { forward: true }); } catch {}
  });
  // ── [桌宠升级 v1.76.1·窗内右键菜单 IPC] ──
  // 根治：旧版右键借用托盘原生弹出菜单（Electron tray 弹层），会被 screen-saver 级置顶窗盖住
  // 形成"看着在、点不动"的交互死区；且一次右键经 pointerdown+contextmenu 双路
  // （脚底框处三路）重复发 pet-show-menu 连弹叠加。现改为渲染层窗内 HTML 菜单，
  // 主进程只提供 4 个原子动作；防重由渲染层"只开不 toggle + 420ms 节流"统一处理。
  ipcMain.on('pet-ctx-sleep', () => {
    try { fs.writeFileSync(VIS_FLAG, 'hide'); lastVis = 'hide'; } catch {}
    if (win && !win.isDestroyed()) win.hide();
  });
  ipcMain.on('pet-ctx-corner', () => {
    resetToCorner();
    if (win && !win.isDestroyed()) win.show();
  });
  ipcMain.on('pet-ctx-focus', () => {
    if (win && !win.isDestroyed()) { win.show(); sendPet('focus-foot-input'); }
  });
  // 真退出：app.quit() 触发 before-quit（杀 tvProc/fgProc + 清 pet.pid），无孤儿进程
  ipcMain.on('pet-quit', () => { app.quit(); });
  // [桌宠升级 v1.76.4] 记观察落盘走主进程：渲染层 ESM 拿不到 Node 内置模块（fs/path），
  // 无论 require 还是动态 import 都会失败；主进程 import() 是标准 Node ESM，内置模块齐全。
  ipcMain.handle('pet-save-note', async (e, payload) => {
    // 双布局兼容：仓库源码结构 pet/study/ 与运行结构 月虹桌宠/study/（sync-portable 同步产物）
    const candidates = [
      path.join(__dirname, 'study', 'study-engine.mjs'),
      path.join(__dirname, '..', 'study', 'study-engine.mjs'),
    ];
    const target = candidates.find((f) => fs.existsSync(f));
    if (!target) throw new Error('找不到 study-engine.mjs（已查 pet/study 与 ../study）');
    const mod = await import(pathToFileURL(target).href);
    return mod.recordCodeObservation(Object.assign({ workbenchUrl: WORKBENCH }, payload || {}));
  });
  ipcMain.on('pet-open-study-dir', () => {
    try {
      fs.mkdirSync(STUDY_DIR, { recursive: true });
      shell.openPath(STUDY_DIR).catch(() => {});
    } catch {}
  });

  win.webContents.on('did-finish-load', () => {
    console.log('[pet] page loaded');
    // [桌宠升级 v1.76.3] 取消开机 3 秒自动播报待办（阿珑反馈"一打开很多气泡"）；清单改由 💬胶囊/扇形/脚底手动触发
  });
  // [桌宠v2·渲染崩溃自动复活] 防白屏/假死，异常退出 1.2 秒内自动重新加载恢复
  win.webContents.on('render-process-gone', (e, details) => {
    console.log('[pet] renderer gone:', details && details.reason);
    if (!quitting && win && !win.isDestroyed()) {
      setTimeout(() => {
        if (!quitting && win && !win.isDestroyed()) {
          win.loadFile(path.join(__dirname, 'index.html'), { query: { v: String(Date.now()) } });
        }
      }, 1200);
    }
  });
  win.on('unresponsive', () => {
    console.log('[pet] renderer unresponsive, reloading...');
    if (!quitting && win && !win.isDestroyed()) win.reload();
  });

  win.once('ready-to-show', () => {
    const vis = readVisFlag();
    lastVis = vis || 'show';
    if (vis === 'hide') {
      console.log('[pet] boot hidden by pet-vis.flag');
    } else {
      win.show();
    }
  });
  win.webContents.on('did-fail-load', (e, c, d) => console.log('[pet] LOAD FAIL', c, d));
  win.on('show', () => console.log('[pet] shown at', JSON.stringify(win.getBounds())));
  win.loadFile(path.join(__dirname, 'index.html'), { query: { v: String(Date.now()) } });
}

// ── [桌宠v2·丝滑零漂移拖拽 IPC] ──
ipcMain.on('pet-drag-start', () => {
  if (!win || win.isDestroyed()) return;
  stopWalk();
  try {
    const pt = screen.getCursorScreenPoint();
    const [wx, wy] = win.getPosition();
    dragState = { offsetX: pt.x - wx, offsetY: pt.y - wy };
  } catch {
    dragState = null;
  }
});

ipcMain.on('pet-drag-tick', () => {
  if (!win || win.isDestroyed() || !dragState) return;
  try {
    const pt = screen.getCursorScreenPoint();
    const wa = getActiveWorkArea();
    const [nx, ny] = clampToWorkArea(pt.x - dragState.offsetX, pt.y - dragState.offsetY, wa);
    win.setPosition(nx, ny);
  } catch {}
});

ipcMain.on('pet-drag-end', () => {
  dragState = null;
  try { if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true }); } catch {}
});

ipcMain.handle('pet-anchor', () => {
  if (!win || win.isDestroyed()) return [0, 0, 0, 0];
  const [wx, wy] = win.getPosition();
  try {
    const pt = screen.getCursorScreenPoint();
    return [wx, wy, pt.x, pt.y];
  } catch {
    return [wx, wy, wx, wy];
  }
});

ipcMain.on('pet-move', (e, dx, dy) => {
  if (!win || win.isDestroyed()) return;
  stopWalk();
  const wa = getActiveWorkArea();
  const [x0, y0] = win.getPosition();
  const [nx, ny] = clampToWorkArea(x0 + Math.round(Number(dx) || 0), y0 + Math.round(Number(dy) || 0), wa);
  win.setPosition(nx, ny);
});

ipcMain.on('pet-move-to', (e, ax, ay) => {
  if (!win || win.isDestroyed()) return;
  stopWalk();
  const wa = getActiveWorkArea();
  const [nx, ny] = clampToWorkArea(Math.round(Number(ax) || 0), Math.round(Number(ay) || 0), wa);
  win.setPosition(nx, ny);
});

// ── [桌宠v2·30fps 平滑加减速桌面漫步（与动作连贯衔接；游戏免打扰/低内存时静默让路）] ──
let gamingQuiet = false;
function isResourceConstrained() {
  return gamingQuiet || os.freemem() < 1400 * 1048576;
}
ipcMain.on('pet-walk', (e, targetX) => {
  if (walkTimer || dragState || !win || win.isDestroyed() || isResourceConstrained()) {
    sendPet('pet-arrived');
    return;
  }
  const wa = getActiveWorkArea();
  const [x0, y0] = win.getPosition();
  const minX = wa.x - 36;
  const maxX = wa.x + wa.width - (WIN_W - 40);
  const goal = Math.min(Math.max(Math.round(Number(targetX) || x0), minX), maxX);
  const totalDist = Math.abs(goal - x0);
  if (totalDist < 16) {
    sendPet('pet-arrived');
    return;
  }
  const dir = goal < x0 ? -1 : 1;
  sendPet('facing', dir);
  let progress = 0;
  const stepUnit = Math.max(1 / 180, 2.8 / totalDist); // 60fps 每帧 16ms 平滑推进（~3 秒走完）
  let tick = 0;

  walkTimer = setInterval(() => {
    if (!win || win.isDestroyed() || dragState) {
      stopWalk();
      return;
    }
    tick += 1;
    progress = Math.min(1, progress + stepUnit);
    // 三次缓入缓出（smoothstep）：起步轻柔 → 中段轻快 → 到点稳步停下
    const eased = progress * progress * (3 - 2 * progress);
    const curX = x0 + (goal - x0) * eased;
    // 柔和弹跳：起步与落步归零，中段自然起伏
    const hop = Math.round(Math.sin(progress * Math.PI * 6) * 4 * Math.sin(progress * Math.PI));
    const [cx, cy] = clampToWorkArea(curX, y0 + hop, wa);
    win.setPosition(cx, cy);
    if (progress >= 1 || tick > 400) {
      stopWalk();
      sendPet('pet-arrived');
    }
  }, 16);
});

// [第二章·旁观编程模式主进程联动]
let watchCodeMode = false;
ipcMain.on('code-watch-set', (e, on) => {
  watchCodeMode = Boolean(on);
  sendPet('code-watch-state', { on: watchCodeMode });
});
ipcMain.on('code-watch-review', () => {
  sendPet('code-review-trigger');
});

// ── [桌宠v2·统一听课 / 浏览器深度搜索引擎联动] ──
function sanitizeTvKeyword(kw) {
  const cleaned = String(kw || '科技')
    .replace(/[^\u4e00-\u9fa5A-Za-z0-9 _.,:：+-]/g, '')
    .replace(/^[+-]+/, '')
    .trim()
    .slice(0, 56);
  return cleaned || '科技';
}
function sanitizeTvMinutes(min) {
  const n = Math.floor(Number(min) || 0);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(180, n);
}

function startStudyEngine(kw, minutes, isSearch = false) {
  if (tvProc) { sendPet('tv-status', '已经在学习/搜索中啦，先让它做完这轮~'); return; }
  const resolvedTv = path.resolve(TV);
  const resolvedHome = path.resolve(PET_HOME);
  if (!resolvedTv.startsWith(resolvedHome + path.sep) || !fs.existsSync(resolvedTv)) {
    sendPet('tv-status', '找不到学习引擎 tv.mjs，请检查桌宠目录');
    return;
  }
  const safeKw = sanitizeTvKeyword(kw);
  const safeMin = sanitizeTvMinutes(minutes);
  const argTopic = isSearch ? `SEARCH:${safeKw}` : safeKw;
  sendPet('tv-status', isSearch ? `开始深度搜索：${safeKw}` : `出发！${safeKw}`);
  sendPet('study-cue', {
    phase: isSearch ? 'search' : 'watch',
    mode: isSearch ? 'search' : 'video',
    topic: safeKw,
    detail: isSearch ? `正在浏览器检索「${safeKw}」` : `准备听讲「${safeKw}」`,
    progress: 5,
  });

  tvProc = spawn(
    'node.exe',
    ['--', resolvedTv, argTopic, String(safeMin)],
    {
      shell: false,
      windowsHide: isSearch, // 深度搜索后台静默跑；听课正常弹窗播视频
      env: { ...process.env, PET_HOME, WORKBENCH_URL: WORKBENCH },
    },
  );
  let buf = '';
  tvProc.stdout.on('data', (b) => {
    buf += String(b);
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const raw of lines) {
      const s = raw.trim();
      if (!s) continue;
      if (s.startsWith('TV_CUE:')) {
        const body = s.slice(7);
        const sep = body.indexOf('|');
        const phase = sep >= 0 ? body.slice(0, sep).trim() : body.trim();
        const detail = sep >= 0 ? body.slice(sep + 1).trim() : '';
        sendPet('study-cue', {
          phase,
          mode: isSearch ? 'search' : 'video',
          topic: safeKw,
          detail,
        });
      } else if (s.startsWith('TV:')) {
        sendPet('tv-status', s.slice(3));
      }
    }
  });
  tvProc.on('error', (err) => {
    tvProc = null;
    sendPet('study-cue', { phase: 'idle', detail: '' });
    sendPet('tv-status', '学习引擎启动失败：' + String((err && err.message) || err).slice(0, 40));
  });
  tvProc.on('exit', () => {
    tvProc = null;
    if (quitting) return;
    sendPet('study-cue', { phase: 'idle', mode: isSearch ? 'search' : 'video', topic: safeKw, detail: '' });
    sendPet('tv-status', '回来啦~');
    if (!isSearch && effective === 'her') {
      const h = new Date().getHours();
      if (h >= 8 && h < 24) setTimeout(() => { if (!quitting && effective === 'her' && !tvProc) startStudyEngine('AUTO', 0, false); }, 3 * 60 * 1000);
    }
  });
}

ipcMain.on('tv-go', (e, kw, min) => { console.log('[pet] tv-go', sanitizeTvKeyword(kw), sanitizeTvMinutes(min)); startStudyEngine(kw, min, false); });
ipcMain.on('search-go', (e, kw) => { console.log('[pet] search-go', sanitizeTvKeyword(kw)); startStudyEngine(kw, 5, true); });
ipcMain.on('tv-stop', () => {
  if (tvProc) { try { tvProc.kill(); } catch {} }
  sendPet('study-cue', { phase: 'idle', detail: '' });
});
ipcMain.on('open-url', (e, u) => {
  try {
    const parsed = new URL(String(u || ''));
    const isLoop = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (parsed.protocol !== 'http:' || !isLoop || parsed.origin !== WORKBENCH) return;
    shell.openExternal(parsed.href);
  } catch {}
});

// ── 交班传感器：固定回环工作台 API ──
const SHIFT_ENDPOINT = WORKBENCH + '/api/shift';
let shiftMode = 'auto';
let effective = 'watch';

async function postWorkbenchJson(fixedUrl, obj) {
  try {
    const u = new URL(fixedUrl);
    if (u.protocol !== 'http:' || (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') || u.origin !== WORKBENCH) return null;
    return await fetch(u.href, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(obj),
      redirect: 'error',
    });
  } catch {
    return null;
  }
}

async function refreshShift() {
  try {
    const r = await fetch(SHIFT_ENDPOINT, { redirect: 'error' });
    shiftMode = (await r.json()).shift || 'auto';
  } catch {}
  try {
    const sr = await fetch(WORKBENCH + '/api/pet/summary', { redirect: 'error', signal: AbortSignal.timeout(2500) });
    if (sr.ok) {
      const sj = await sr.json().catch(() => null);
      gamingQuiet = Boolean(sj && sj.gamingQuietMode);
    }
  } catch {}
  const lowMem = os.freemem() < 1400 * 1048576;
  const idle = powerMonitor.getSystemIdleTime();
  const eff = (gamingQuiet || lowMem) ? 'watch' : (shiftMode === 'auto' ? (idle >= 900 ? 'her' : 'watch') : shiftMode);
  if (eff !== effective) {
    const prev = effective;
    effective = eff;
    sendPet('shift-state', { mode: shiftMode, eff });
    if (eff === 'her' && prev === 'watch') {
      sendPet('tv-status', '电脑归我啦，我在边上待命自习~');
      // [桌宠升级 v1.76.3] 交班不再自动开学习引擎：书桌/听课徽章只在显式上课时出现（阿珑反馈"没学习时别出现桌子"）
    }
    if (eff === 'watch' && prev === 'her') {
      sendPet('tv-status', '你回来啦，我边上待命');
      if (tvProc) { try { tvProc.kill(); } catch {} tvProc = null; }
    }
  }
}
setInterval(refreshShift, 60000);

// ── 工作台遥控旗标（pet-vis.flag）──
let lastVis = readVisFlag() || 'show';
setInterval(() => {
  const v = readVisFlag();
  if (!v || v === lastVis) return;
  lastVis = v;
  if (!win || win.isDestroyed()) return;
  if (v === 'hide') win.hide();
  else win.show();
}, 1500);

ipcMain.handle('shift-cycle', async () => {
  const next = { auto: 'her', her: 'watch', watch: 'auto' }[shiftMode] || 'her';
  const r = await postWorkbenchJson(SHIFT_ENDPOINT, { shift: next });
  if (!r) return { shift: shiftMode, eff: effective, err: true };
  shiftMode = next;
  await refreshShift();
  return { shift: shiftMode, eff: effective };
});

ipcMain.handle('shift-toggle', async () => {
  const next = effective === 'watch' ? 'her' : 'watch';
  const r = await postWorkbenchJson(SHIFT_ENDPOINT, { shift: next });
  if (!r) return { shift: shiftMode, eff: effective, err: true };
  shiftMode = next;
  await refreshShift();
  return { shift: next, eff: effective };
});

// ── 自习铃（[桌宠升级 v1.76.3] 已停用自动开课：只轻声提醒，绝不自己摆书桌）──
setInterval(() => {
  if (tvProc || effective !== 'her' || quitting) return;
  const h = new Date().getHours();
  if (h < 10 || h >= 22) return;
  if (crypto.randomInt(0, 100) < 55) sendPet('tv-status', '想自习的话叫我一声「开始学习」~');
}, 90 * 60 * 1000);

// ── [桌宠v2·常驻零 C 盘前台观察器] ──
fs.mkdirSync(HABITS_DIR, { recursive: true });
function dayFile() {
  const d = new Date();
  return path.join(
    HABITS_DIR,
    `usage-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.jsonl`,
  );
}

function resolveFgHelperScript() {
  const local = path.resolve(__dirname, 'tools', 'fg-helper.ps1');
  if (fs.existsSync(local)) return local;
  const homeScript = path.resolve(PET_HOME, 'tools', 'fg-helper.ps1');
  if (fs.existsSync(homeScript)) return homeScript;
  return '';
}

let fgRestarts = [];
function startFgWatcher() {
  if (quitting || fgProc) return;
  const script = resolveFgHelperScript();
  if (!script) return;
  const now = Date.now();
  fgRestarts = fgRestarts.filter((t) => now - t < 3600 * 1000);
  if (fgRestarts.length >= 3) return;
  fgRestarts.push(now);

  const intervalSec = Math.max(15, Math.min(3600, Math.floor(Number(CFG.fgPollSec) || 45)));
  fgProc = spawn(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-IntervalSec', String(intervalSec)],
    { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
  );
  let buf = '';
  fgProc.stdout.on('data', (chunk) => {
    buf += String(chunk);
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      const appName = line.split('|')[0].trim();
      if (!appName) continue;
      try {
        fs.appendFileSync(dayFile(), JSON.stringify({ ts: Date.now(), app: appName }) + '\n');
      } catch {}
      sendPet('fg-app', classifyFgApp(appName));
    }
  });
  fgProc.on('error', () => {
    fgProc = null;
  });
  fgProc.on('exit', () => {
    fgProc = null;
    if (!quitting) setTimeout(startFgWatcher, 15000);
  });
}

// 每 30 分钟习惯总结
const MEMORIES_ENDPOINT = WORKBENCH + '/api/memories';
const GROWTH_ENDPOINT = WORKBENCH + '/api/growth/event';
const KB_PROPOSE_ENDPOINT = WORKBENCH + '/api/kb/propose';

const sentKB = (() => {
  try { return new Set(JSON.parse(fs.readFileSync(path.join(HABITS_DIR, 'sent.json'), 'utf8'))); }
  catch { return new Set(); }
})();
setInterval(() => {
  const f = dayFile();
  if (!fs.existsSync(f)) return;
  const lines = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
  if (lines.length < 20) return;
  const mins = {};
  for (const l of lines) mins[l.app] = (mins[l.app] || 0) + 45 / 60;
  const top = Object.entries(mins).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const h = new Date().getHours();
  const slot = h < 12 ? '上午' : h < 18 ? '下午' : '晚上';
  const star = top[0];
  if (star && star[1] >= 30) {
    postWorkbenchJson(MEMORIES_ENDPOINT, { branch: 'life', text: '阿珑' + slot + '最常开着 ' + star[0] + '（今天约' + Math.round(star[1]) + '分钟）', source: 'habit-watch', weight: '1' });
    postWorkbenchJson(GROWTH_ENDPOINT, { kind: 'habit', data: '她注意到阿珑' + slot + '一直开着「' + star[0] + '」，她偷偷记下了主人的作息' });
  }
  const days = fs.readdirSync(HABITS_DIR).filter((x) => x.startsWith('usage-'));
  if (days.length >= 3) {
    const cnt = {};
    for (const df of days.slice(-7)) {
      const perDay = {};
      for (const l of fs.readFileSync(path.join(HABITS_DIR, df), 'utf8').split('\n').filter(Boolean)) {
        try { const o = JSON.parse(l); perDay[o.app] = (perDay[o.app] || 0) + 0.75; } catch {}
      }
      for (const [a, m] of Object.entries(perDay)) if (m >= 20) cnt[a] = (cnt[a] || 0) + 1;
    }
    for (const [a, d] of Object.entries(cnt)) {
      if (d >= 3 && !sentKB.has(a) && !/^(electron|powershell|conhost|searchhost|taskmgr)$/i.test(a)) {
        sentKB.add(a);
        postWorkbenchJson(KB_PROPOSE_ENDPOINT, {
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
      try { fs.writeFileSync(path.join(HABITS_DIR, 'sent.json'), JSON.stringify([...sentKB])); } catch {}
    }
  }
}, 30 * 60 * 1000);

function setShiftMode(mode) {
  postWorkbenchJson(SHIFT_ENDPOINT, { shift: mode });
  shiftMode = mode;
  refreshShift();
}

function buildMenu() {
  return Menu.buildFromTemplate([
    { label: '🖥️ 打开工作台', click: () => shell.openExternal(WORKBENCH) },
    { label: '🛠️ 她的小桌子', click: () => shell.openExternal(TABLE_PAGE) },
    { label: '🪪 人设卡/回灌', click: () => shell.openExternal(CARD_PAGE) },
    { label: '📂 打开学习笔记目录', click: () => { try { fs.mkdirSync(STUDY_DIR, { recursive: true }); shell.openPath(STUDY_DIR); } catch {} } },
    { type: 'separator' },
    { label: '📺 看电视听课（科技区）', click: () => startStudyEngine('科技', 5, false) },
    { label: '🧮 上数学课', click: () => startStudyEngine('高等数学 极限', 10, false) },
    { label: '💻 上编程课', click: () => startStudyEngine('JavaScript 异步编程 事件循环', 10, false) },
    { label: '🎓 编程能力特训（立刻上一课）', click: () => { fetch(WORKBENCH + '/api/cognition/teach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.json()).then((j) => { if (j && j.lesson) sendPet('tv-status', `特训 Lv${j.lesson.level}《${j.lesson.title}》${j.evaluation.score}分！`); }).catch(() => {}); } },
    { label: '📚 随课表自习（边听边记）', click: () => startStudyEngine('AUTO', 25, false) },
    { label: '🔍 浏览器深度搜索研报', click: () => startStudyEngine('Python 异步编程 教程', 5, true) },
    { label: '⏹ 停止当前学习/搜索', click: () => { if (tvProc) { try { tvProc.kill(); } catch {} } sendPet('study-cue', { phase: 'idle', detail: '' }); } },
    { type: 'separator' },
    { label: '📖 开工：学习+记录', click: () => setShiftMode('her') },
    { label: '👀 旁观编程模式（看代码与运行）', type: 'checkbox', checked: watchCodeMode, click: () => { watchCodeMode = !watchCodeMode; sendPet('code-watch-state', { on: watchCodeMode }); if (watchCodeMode) setShiftMode('watch'); } },
    { label: '✨ 旁观点评当前代码/运行', click: () => { watchCodeMode = true; sendPet('code-watch-state', { on: true }); sendPet('code-review-trigger'); } },
    { label: '🔄 自动交班（离开15分钟接班）', click: () => setShiftMode('auto') },
    { type: 'separator' },
    { label: '💬 聚焦脚底对话框', click: () => { if (win && !win.isDestroyed()) { win.show(); sendPet('focus-foot-input'); } } },
    { label: '📍 回到右下角', click: () => { resetToCorner(); if (win && !win.isDestroyed()) win.show(); } },
    { label: '🔃 重新加载桌宠', click: () => { if (win && !win.isDestroyed()) win.reload(); } },
    { label: '😴 打瞌睡(隐藏)', click: () => { try { fs.writeFileSync(VIS_FLAG, 'hide'); lastVis = 'hide'; } catch {} if (win) win.hide(); } },
    { label: '👀 出来(显示)', click: () => { try { fs.writeFileSync(VIS_FLAG, 'show'); lastVis = 'show'; } catch {} if (win) win.show(); } },
    { role: 'quit', label: '退出' },
  ]);
}

const got = app.requestSingleInstanceLock();
if (!got) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win && !win.isDestroyed()) win.show(); });
  app.whenReady().then(() => {
    writePidFile();
    try {
      session.defaultSession.webRequest.onBeforeSendHeaders(
        { urls: [WORKBENCH + '/*'] },
        (details, cb) => {
          delete details.requestHeaders.Origin;
          cb({ requestHeaders: details.requestHeaders });
        },
      );
    } catch {}
    createPet();
    startFgWatcher();
    try {
      tray = new Tray(path.join(__dirname, 'tray.png'));
      tray.setToolTip('月虹桌宠 · 柳月虹');
      tray.setContextMenu(buildMenu());
      tray.on('click', () => win && !win.isDestroyed() && win.show());
    } catch {}
  });
  app.on('before-quit', () => {
    quitting = true;
    stopWalk();
    if (fgProc) { try { fgProc.kill(); } catch {} fgProc = null; }
    if (tvProc) { try { tvProc.kill(); } catch {} tvProc = null; }
    cleanPidFile();
  });
  app.on('window-all-closed', () => {
    cleanPidFile();
    app.quit();
  });
}
