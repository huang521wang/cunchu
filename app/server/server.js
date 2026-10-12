import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Store, COLLECTIONS, THEMES } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(APP_ROOT, '..');
const WEB_DIST = path.join(APP_ROOT, 'web', 'dist');
export const DEFAULT_DATA_DIR = path.join(PROJECT_ROOT, 'data');

const now = () => new Date().toISOString();
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isCollection = (name) => COLLECTIONS.includes(name);

export function createApp(store) {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, name: '我的工作台' });
  });

  app.get('/api/all', (req, res) => {
    res.json({ data: store.db.data, settings: store.db.settings });
  });

  app.get('/api/settings', (req, res) => {
    res.json(store.db.settings);
  });

  app.put('/api/settings', (req, res) => {
    const body = req.body;
    if (!isObject(body)) return res.status(400).json({ error: '设置内容必须是对象' });
    const next = { ...store.db.settings };
    if ('theme' in body) {
      if (!THEMES.includes(body.theme)) return res.status(400).json({ error: '主题值不合法' });
      next.theme = body.theme;
    }
    if ('platforms' in body) {
      if (!Array.isArray(body.platforms) || body.platforms.some((p) => typeof p !== 'string')) {
        return res.status(400).json({ error: '平台列表不合法' });
      }
      next.platforms = body.platforms;
    }
    if ('weeklyPlan' in body) {
      const w = body.weeklyPlan;
      if (!Array.isArray(w) || w.length !== 7 || w.some((x) => typeof x !== 'string')) {
        return res.status(400).json({ error: '周计划必须是 7 条内容' });
      }
      next.weeklyPlan = w;
    }
    if ('gamePlan' in body) {
      const g = body.gamePlan;
      if (!Array.isArray(g) || g.length !== 7 || g.some((x) => typeof x !== 'string')) {
        return res.status(400).json({ error: '游戏周计划必须是 7 条内容' });
      }
      next.gamePlan = g;
    }
    if ('waterGoal' in body) {
      if (typeof body.waterGoal !== 'number' || !(body.waterGoal > 0)) {
        return res.status(400).json({ error: '喝水目标不合法' });
      }
      next.waterGoal = body.waterGoal;
    }
    store.db.settings = next;
    store.save();
    res.json(next);
  });

  app.get('/api/meta', (req, res) => {
    const exists = fs.existsSync(store.file);
    const stat = exists ? fs.statSync(store.file) : null;
    const backupCount = fs.existsSync(store.backupDir) ? fs.readdirSync(store.backupDir).length : 0;
    res.json({
      dataDir: store.dataDir,
      dbFile: store.file,
      size: stat ? stat.size : 0,
      updatedAt: stat ? stat.mtime.toISOString() : null,
      backupCount,
    });
  });

  app.get('/api/export', (req, res) => {
    res.json({
      app: '我的工作台',
      version: 1,
      exportedAt: now(),
      settings: store.db.settings,
      data: store.db.data,
    });
  });

  app.post('/api/import', (req, res) => {
    const body = req.body;
    if (!isObject(body) || !isObject(body.data)) {
      return res.status(400).json({ error: '这不是一个有效的备份文件' });
    }
    store.backupNow('import');
    store.replaceAll(body);
    res.json({ ok: true, counts: store.counts() });
  });

  app.post('/api/wipe', (req, res) => {
    const body = req.body;
    if (!isObject(body) || body.confirm !== '清空') {
      return res.status(400).json({ error: '需要输入“清空”两个字确认' });
    }
    store.backupNow('wipe');
    store.reset();
    res.json({ ok: true });
  });

  app.post('/api/reveal-data-folder', (req, res) => {
    const dir = store.dataDir;
    const cmd =
      process.platform === 'win32'
        ? `explorer "${dir}"`
        : process.platform === 'darwin'
          ? `open "${dir}"`
          : `xdg-open "${dir}"`;
    exec(cmd, () => {});
    res.json({ ok: true });
  });

  app.get('/api/:collection', (req, res) => {
    const c = req.params.collection;
    if (!isCollection(c)) return res.status(404).json({ error: '未知的数据集合' });
    res.json(store.db.data[c]);
  });

  app.post('/api/:collection', (req, res) => {
    const c = req.params.collection;
    if (!isCollection(c)) return res.status(404).json({ error: '未知的数据集合' });
    if (!isObject(req.body)) return res.status(400).json({ error: '请求内容必须是对象' });
    const item = { ...req.body };
    delete item.id;
    delete item.createdAt;
    delete item.updatedAt;
    delete item.seq;
    const created = {
      id: crypto.randomUUID(),
      seq: store.nextSeq(),
      createdAt: now(),
      updatedAt: now(),
      ...item,
    };
    store.db.data[c].push(created);
    store.save();
    res.json(created);
  });

  app.patch('/api/:collection/:id', (req, res) => {
    const { collection: c, id } = req.params;
    if (!isCollection(c)) return res.status(404).json({ error: '未知的数据集合' });
    if (!isObject(req.body)) return res.status(400).json({ error: '请求内容必须是对象' });
    const list = store.db.data[c];
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) return res.status(404).json({ error: '找不到这条记录' });
    const patch = { ...req.body };
    delete patch.id;
    delete patch.createdAt;
    list[idx] = { ...list[idx], ...patch, updatedAt: now() };
    store.save();
    res.json(list[idx]);
  });

  app.delete('/api/:collection/:id', (req, res) => {
    const { collection: c, id } = req.params;
    if (!isCollection(c)) return res.status(404).json({ error: '未知的数据集合' });
    const list = store.db.data[c];
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) return res.status(404).json({ error: '找不到这条记录' });
    list.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  });

  if (fs.existsSync(WEB_DIST)) {
    app.use(express.static(WEB_DIST));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(WEB_DIST, 'index.html'));
    });
  }

  return app;
}

function openUrl(url) {
  const cmd =
    process.platform === 'win32'
      ? `start "" "${url}"`
      : process.platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

async function instanceRunning(port) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: ctrl.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export function startServer({
  dataDir = process.env.DATA_DIR ? path.resolve(process.cwd(), process.env.DATA_DIR) : DEFAULT_DATA_DIR,
  port = Number(process.env.PORT) || 8787,
  openBrowser = !process.env.NO_OPEN,
  maxTries = 11,
} = {}) {
  const store = new Store(dataDir);
  store.load();
  const app = createApp(store);
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const tryListen = (p) => {
      const server = app.listen(p);
      server.once('listening', () => {
        const actual = server.address().port;
        if (openBrowser) openUrl(`http://localhost:${actual}`);
        resolve({ server, store, port: actual });
      });
      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && attempt < maxTries) {
          attempt += 1;
          tryListen(p + 1);
        } else {
          reject(err);
        }
      });
    };
    tryListen(port);
  });
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  (async () => {
    const basePort = Number(process.env.PORT) || 8787;
    if (!process.env.NO_INSTANCE_CHECK && (await instanceRunning(basePort))) {
      console.log('🌸 工作台已经在运行，正在打开浏览器…');
      openUrl(`http://localhost:${basePort}`);
      return;
    }
    const { port } = await startServer({});
    console.log('');
    console.log(`🌸 我的工作台已启动： http://localhost:${port}`);
    console.log('   数据已实时保存。关闭这个窗口即退出，不影响数据。');
    console.log('');
  })().catch((err) => {
    console.error('启动失败：', err);
    process.exit(1);
  });
}
