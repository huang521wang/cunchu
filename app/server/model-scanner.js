/**
 * ============================================================================
 * [本地模型自动发现·地图] model-scanner.js（v1.76）
 * ============================================================================
 * 【给阿珑 & 千问 3.8 Flash 的速查说明】
 * 1. 作用：自动扫描本机 D/E 盘的 .gguf 模型文件，自动加入工作台模型列表并支持一键启动。
 * 2. 铁律守卫：
 *    - 绝不扫描 C 盘（isSafeScanDir 硬拒绝 C: 盘路径，遵守 02-习惯与规矩/disk）
 *    - 分片 GGUF（如 *-00001-of-00002.gguf）自动合并为 1 个模型，绝不重复出现
 *    - 视觉投影文件（mmproj-*.gguf）自动配对给视觉模型，不单独当成聊天模型列出
 *    - 幂等去重：按归一化路径去重；用户手动「忽略」过的模型记入 ignoredModels，不再反复自动加入
 * 3. 启动方式：动态分配 8085+ 空闲端口，复用本机 llama-cuda\llama-server.exe（回退 CPU 版），
 *    非视觉模型自动加入聊天共享显卡位（CHAT_SLOT），防显存冲突。
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** 拒绝 C 盘、UNC 网络路径和空字节（遵守 02-习惯与规矩/disk：模型与扫描一律只落 D/E 盘） */
export function isSafeModelDir(dirPath) {
  const s = String(dirPath || '').trim();
  if (!s || s.includes('\0') || /^\\\\/.test(s) || /^\/\//.test(s)) return false;
  const norm = path.resolve(s);
  if (/^c:[\\/]/i.test(norm) || norm.toUpperCase() === 'C:') return false;
  return /^[a-z]:[\\/]/i.test(norm) && !/^c:/i.test(norm);
}

/** 路径归一化（Windows 下大小写无关比较） */
export function normModelPath(p) {
  return path.resolve(String(p || '')).toLowerCase();
}

/** 从 GGUF 文件名提取稳定 alias（供 llama-server -a 使用） */
export function inferAliasFromFilename(filename) {
  return String(filename || 'local-model')
    .replace(/\.gguf$/i, '')
    .replace(/-\d{5}-of-\d{5}$/i, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'local-model';
}

/** 按文件名智能推断中文显示名、类型（chat/code/reasoning/vision）与用途备注 */
export function inferModelMeta(filename, hasMmproj = false) {
  const lower = String(filename || '').toLowerCase();
  const alias = inferAliasFromFilename(filename);
  if (hasMmproj || /(?:^|[-_.])(vl|vision|llava|minicpm-v|moondream|qwen\d*\.?5?-vl)/i.test(lower)) {
    return {
      kindTag: 'vision',
      slot: 'vision',
      icon: '👁',
      roleLabel: '视觉',
      name: `✨ 视觉 · ${alias}`,
      note: '自动识别 · 看图/多模态视觉模型',
    };
  }
  if (/coder|code|starcoder|codellama|codestral/i.test(lower)) {
    return {
      kindTag: 'code',
      slot: 'chat',
      icon: '💻',
      roleLabel: '编程',
      name: `✨ 编程 · ${alias}`,
      note: '自动识别 · 编程写代码/找 bug',
    };
  }
  if (/deepseek-r1|reasoner|thinking|qwq/i.test(lower)) {
    return {
      kindTag: 'reasoning',
      slot: 'chat',
      icon: '🧠',
      roleLabel: '深度思考',
      name: `✨ 推理 · ${alias}`,
      note: '自动识别 · 深度思考/数学/逻辑推理',
    };
  }
  return {
    kindTag: 'chat',
    slot: 'chat',
    icon: '💬',
    roleLabel: '聊天',
    name: `✨ 聊天 · ${alias}`,
    note: '自动识别 · 本机 GGUF 对话模型',
  };
}

/**
 * 扫描单个目录里的 GGUF 模型：
 * - 自动跳过 mmproj-*.gguf（不作为独立主模型）
 * - 若目录内存在 mmproj 且该模型是视觉模型（或子目录含唯一主模型+mmproj），自动配对
 * - 自动合并分片文件（-00001-of-NNNNN.gguf 作为主入口，其余分片归并）
 */
export function scanDirForGguf(dirPath) {
  if (!isSafeModelDir(dirPath)) return [];
  const root = path.resolve(dirPath);
  if (!fs.existsSync(root)) return [];
  const found = [];
  const mmprojRe = /^mmproj[-_.].*\.gguf$/i;
  const shardRe = /^(.*)-(\d{5})-of-(\d{5})\.gguf$/i;

  const walk = (dir, depth) => {
    if (depth > 2) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const files = entries.filter((e) => e.isFile()).map((e) => e.name);
    const mmprojs = files.filter((f) => mmprojRe.test(f)).map((f) => path.join(dir, f));
    const ggufs = files.filter((f) => /\.gguf$/i.test(f) && !mmprojRe.test(f));

    // 分片归并：按 prefix + total 分组，只保留 00001 号分片
    const shardGroups = new Map();
    const singles = [];
    for (const f of ggufs) {
      const m = f.match(shardRe);
      if (m) {
        const key = `${m[1].toLowerCase()}|${m[3]}`;
        const idx = Number(m[2]);
        const prev = shardGroups.get(key);
        if (!prev || idx < prev.idx) {
          shardGroups.set(key, { idx, total: Number(m[3]), file: f, count: (prev ? prev.count : 0) + 1 });
        } else {
          prev.count += 1;
        }
      } else {
        singles.push(f);
      }
    }

    const mainFiles = [
      ...singles.map((f) => ({ file: f, sharded: false, shards: 1 })),
      ...[...shardGroups.values()].map((g) => ({ file: g.file, sharded: true, shards: g.total })),
    ];

    for (const item of mainFiles) {
      const absModel = path.join(dir, item.file);
      const meta = inferModelMeta(item.file, false);
      // 仅当主模型本身是视觉模型，或同子目录只有这 1 个主模型且存在 mmproj 时配对 mmproj
      let mmprojPath = '';
      if (mmprojs.length > 0 && (meta.kindTag === 'vision' || mainFiles.length === 1)) {
        mmprojPath = mmprojs[0];
      }
      const finalMeta = inferModelMeta(item.file, Boolean(mmprojPath));
      const idHash = crypto.createHash('sha256').update(normModelPath(absModel)).digest('hex').slice(0, 8);
      found.push({
        kind: `auto-${idHash}`,
        alias: inferAliasFromFilename(item.file),
        filename: item.file,
        sharded: item.sharded,
        shards: item.shards,
        ggufPath: absModel,
        mmprojPath,
        dir: root,
        ...finalMeta,
      });
    }

    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.') && e.name.toLowerCase() !== 'ollama-models') {
        walk(path.join(dir, e.name), depth + 1);
      }
    }
  };

  walk(root, 0);
  return found;
}

/** 收集全部要扫描的 D/E 盘目录（默认主模型目录 + 用户自定义目录，去重且拦截 C 盘） */
export function resolveScanDirs(defaultDir, extraDirs = []) {
  const out = [];
  const seen = new Set();
  const candidates = [defaultDir, ...(Array.isArray(extraDirs) ? extraDirs : [])];
  for (const raw of candidates) {
    const s = String(raw || '').trim();
    if (!s || !isSafeModelDir(s)) continue;
    const abs = path.resolve(s);
    const key = abs.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(abs);
  }
  return out;
}

/**
 * 扫描并把新发现的本地 GGUF 模型幂等合并进 settings.models：
 * - 已有内置 5 模型（或已入列同路径/同 id 模型）绝不重复添加
 * - 被用户忽略（ignoredModels）或隐藏（hiddenBuiltins）的不再弹回
 * - 返回 { dirs, scanned, added, existing, hidden, models, discovered }
 */
export function syncDiscoveredModels(store, { modelRootDir, builtinGgufNames = [], portStart = 8085 } = {}) {
  const s = store.db.settings;
  const defaultDir = path.join(modelRootDir, 'model');
  const dirs = resolveScanDirs(defaultDir, s.modelScanDirs);
  const builtinSet = new Set(builtinGgufNames.map((n) => String(n).toLowerCase()));
  const ignoredSet = new Set((Array.isArray(s.ignoredModels) ? s.ignoredModels : []).map((x) => normModelPath(x)));
  const hiddenKinds = new Set(Array.isArray(s.hiddenModelKinds) ? s.hiddenModelKinds : []);

  const allScanned = [];
  for (const d of dirs) {
    for (const item of scanDirForGguf(d)) {
      // 已由内置模型接管的同名 GGUF 不计入新发现，也不重复入列
      if (builtinSet.has(item.filename.toLowerCase())) continue;
      allScanned.push(item);
    }
  }

  if (!Array.isArray(s.models)) s.models = [];
  const usedPaths = new Set(s.models.map((m) => (m && m.ggufPath ? normModelPath(m.ggufPath) : '')).filter(Boolean));
  const usedIds = new Set(s.models.map((m) => m && m.id).filter(Boolean));
  const usedPorts = new Set(
    s.models
      .map((m) => {
        const match = String((m && m.baseUrl) || '').match(/:(\d+)\//);
        return match ? Number(match[1]) : 0;
      })
      .filter((p) => p > 0),
  );

  const allocPort = () => {
    let p = Number(portStart) || 8085;
    while (usedPorts.has(p) && p < 8999) p += 1;
    usedPorts.add(p);
    return p;
  };

  const added = [];
  const existing = [];
  const hidden = [];

  for (const item of allScanned) {
    const key = normModelPath(item.ggufPath);
    if (ignoredSet.has(key) || hiddenKinds.has(item.kind)) {
      hidden.push(item);
      continue;
    }
    if (usedPaths.has(key) || usedIds.has(item.kind)) {
      existing.push(item);
      continue;
    }
    const port = allocPort();
    const entry = {
      id: item.kind,
      name: item.name,
      type: 'local',
      baseUrl: `http://127.0.0.1:${port}/v1`,
      model: item.alias,
      apiKey: '',
      note: item.note,
      localKind: item.kind,
      ggufPath: item.ggufPath,
      ...(item.mmprojPath ? { mmprojPath: item.mmprojPath } : {}),
    };
    s.models.push(entry);
    usedPaths.add(key);
    usedIds.add(item.kind);
    added.push(entry);
  }

  if (added.length > 0) {
    store.save();
  }

  return {
    dirs,
    scanned: allScanned.length,
    added,
    existing,
    hidden,
    models: s.models,
  };
}

/** 忽略/移除一个自动识别的本地模型：从 settings.models 删除并记入 ignoredModels，不再反复弹回 */
export function ignoreDiscoveredModel(store, id) {
  const cleanId = String(id || '').trim();
  if (!/^auto-[a-f0-9]{8}$/.test(cleanId)) return { ok: false, status: 400, error: '模型编号格式不正确' };
  const list = store.db.settings.models || [];
  const target = list.find((m) => m && m.localKind === cleanId);
  if (!target) return { ok: false, status: 404, error: '没找到这个自动识别的模型' };
  if (target.ggufPath) {
    const ig = new Set(store.db.settings.ignoredModels || []);
    ig.add(target.ggufPath);
    store.db.settings.ignoredModels = [...ig].slice(-100);
  }
  store.db.settings.models = list.filter((m) => m.id !== cleanId);
  if (store.db.settings.models.length && !store.db.settings.models.some((m) => m.id === store.db.settings.activeModelId)) {
    store.db.settings.activeModelId = store.db.settings.models[0].id;
  }
  store.save();
  return { ok: true, id: cleanId, ggufPath: target.ggufPath || '' };
}

/** 为自动发现的本地模型构造 llama-server 启动参数（优先 CUDA，回退 CPU 版） */
export function buildAutoModelArgs(item, port) {
  const common = ['-m', item.ggufPath];
  if (item.mmprojPath) common.push('--mmproj', item.mmprojPath);
  common.push('-a', item.alias, '--host', '127.0.0.1', '--port', String(port), '-c', '4096');
  const gpuArgs = [...common, '-ngl', item.mmprojPath ? '0' : '99'];
  return [
    ['llama-cuda\\llama-server.exe', gpuArgs],
    ['llama\\llama-server.exe', common],
  ];
}
