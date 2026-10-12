import fs from 'node:fs';
import path from 'node:path';

export const COLLECTIONS = [
  'tasks',
  'memos',
  'memories',
  'chatMessages',
  'studyItems',
  'lessonNotes',
  'files',
  'documents',
  'ideas',
  'contentItems',
  'publishStats',
  'projects',
  'projectTasks',
  'devLogs',
  'clients',
  'followUps',
  'commLogs',
  'timeEntries',
  'workoutLogs',
  'weightLogs',
  'mealDays',
  'gameItems',
  'playLogs',
];

export const THEMES = ['light', 'dark', 'system'];

export function defaultSettings() {
  return {
    theme: 'light',
    platforms: ['小红书', '抖音', 'B站', '公众号', '其他'],
    weeklyPlan: ['休息', '休息', '休息', '休息', '休息', '休息', '休息'],
    gamePlan: ['休息', '休息', '休息', '休息', '休息', '休息', '休息'],
    waterGoal: 8,
    // 本地 AI 模型服务（llama-server / 任何 OpenAI 兼容接口，跑在本机）
    modelApi: { baseUrl: 'http://127.0.0.1:8080/v1', model: 'deepseek-r1-7b' },
    // 是否让 AI 助手在对话时带上"记忆树"的内容
    memoryEnabled: true,
  };
}

export function emptyDb() {
  const data = {};
  for (const c of COLLECTIONS) data[c] = [];
  // seq：全局递增序号，保证"最新一条"的排序在 createdAt 相同（同一毫秒）时依然稳定
  return { version: 1, seq: 0, settings: defaultSettings(), data };
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function localDateStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function timestampStr(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function normalizeSettings(raw) {
  const s = defaultSettings();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    if (THEMES.includes(raw.theme)) s.theme = raw.theme;
    if (Array.isArray(raw.platforms) && raw.platforms.every((x) => typeof x === 'string')) {
      s.platforms = raw.platforms;
    }
    if (
      Array.isArray(raw.weeklyPlan) &&
      raw.weeklyPlan.length === 7 &&
      raw.weeklyPlan.every((x) => typeof x === 'string')
    ) {
      s.weeklyPlan = raw.weeklyPlan;
    }
    if (
      Array.isArray(raw.gamePlan) &&
      raw.gamePlan.length === 7 &&
      raw.gamePlan.every((x) => typeof x === 'string')
    ) {
      s.gamePlan = raw.gamePlan;
    }
    if (typeof raw.waterGoal === 'number' && raw.waterGoal > 0) s.waterGoal = raw.waterGoal;
    if (raw.modelApi && typeof raw.modelApi === 'object') {
      if (typeof raw.modelApi.baseUrl === 'string') s.modelApi.baseUrl = raw.modelApi.baseUrl.trim();
      if (typeof raw.modelApi.model === 'string') s.modelApi.model = raw.modelApi.model.trim();
    }
    if (typeof raw.memoryEnabled === 'boolean') s.memoryEnabled = raw.memoryEnabled;
  }
  return s;
}

export class Store {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.backupDir = path.join(dataDir, 'backups');
    this.file = path.join(dataDir, 'db.json');
    this.db = emptyDb();
    this._lastDailyBackupDate = null;
    // 可注入，便于测试"跨天自动备份"
    this._today = () => localDateStr(new Date());
  }

  load() {
    fs.mkdirSync(this.backupDir, { recursive: true });
    if (fs.existsSync(this.file)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.db = this._normalize(parsed);
      } catch (e) {
        // 数据文件损坏：先保留损坏文件，再重建空库，避免数据被直接覆盖
        const broken = `${this.file}.broken-${timestampStr(new Date())}`;
        try {
          fs.copyFileSync(this.file, broken);
        } catch {}
        console.error('数据文件损坏，已保留损坏副本：', broken);
        this.db = emptyDb();
        this.save();
      }
    } else {
      this.db = emptyDb();
      this.save();
      // 全新安装创建空库不占当天的备份名额：
      // 当天第一次真正写入数据时，仍会备份一次"这天的起始状态"
      this._lastDailyBackupDate = null;
    }
    return this.db;
  }

  _normalize(parsed) {
    const db = emptyDb();
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      db.settings = normalizeSettings(parsed.settings);
      const d = parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data) ? parsed.data : {};
      for (const c of COLLECTIONS) {
        if (Array.isArray(d[c])) {
          db.data[c] = d[c].filter((x) => x && typeof x === 'object' && !Array.isArray(x));
        }
      }
    }
    // 序号从"现有记录的最大值"和"备份里的记录值"中取较大者，避免导入后序号回退
    let maxSeq = 0;
    for (const c of COLLECTIONS) {
      for (const r of db.data[c]) {
        if (typeof r.seq === 'number' && r.seq > maxSeq) maxSeq = r.seq;
      }
    }
    const parsedSeq = typeof parsed?.seq === 'number' ? parsed.seq : 0;
    db.seq = Math.max(maxSeq, parsedSeq);
    return db;
  }

  nextSeq() {
    this.db.seq += 1;
    return this.db.seq;
  }

  _writeNow(db) {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  _dailyBackupIfNeeded() {
    const today = this._today();
    if (this._lastDailyBackupDate === today) return;
    this._lastDailyBackupDate = today;
    if (!fs.existsSync(this.file)) return;
    try {
      fs.copyFileSync(this.file, path.join(this.backupDir, `auto-${today}.json`));
      this._pruneBackups();
    } catch (e) {
      console.error('自动备份失败：', e);
    }
  }

  _pruneBackups() {
    try {
      const prune = (prefix, keep) => {
        const files = fs.readdirSync(this.backupDir).filter((f) => f.startsWith(prefix)).sort();
        while (files.length > keep) {
          const f = files.shift();
          try {
            fs.unlinkSync(path.join(this.backupDir, f));
          } catch {}
        }
      };
      prune('auto-', 30);
      prune('before-', 20);
    } catch {}
  }

  save() {
    try {
      this._dailyBackupIfNeeded();
      this._writeNow(this.db);
    } catch (e) {
      console.error('写入数据文件失败：', e);
      throw e;
    }
  }

  /** 在重要操作（导入/清空）前手动留一份备份 */
  backupNow(label = 'manual') {
    if (!fs.existsSync(this.file)) return null;
    const dest = path.join(this.backupDir, `before-${label}-${timestampStr(new Date())}.json`);
    fs.copyFileSync(this.file, dest);
    this._pruneBackups();
    return dest;
  }

  replaceAll(parsed) {
    this.db = this._normalize(parsed);
    this.save();
  }

  reset() {
    this.db = emptyDb();
    this.save();
  }

  counts() {
    const out = {};
    for (const c of COLLECTIONS) out[c] = this.db.data[c].length;
    return out;
  }
}
