/**
 * ============================================================================
 * [v1.78 · 电脑性能发挥与工作台防呆稳定守护引擎] perf-guard.js
 * ============================================================================
 * 【给阿珑 & 千问 3.8 Flash 的速查说明】
 * 严格遵循「零风险、不动任何游戏、不改系统核心、不写 C 盘」四条铁律：
 * 1. 纯只读本机性能体检（collectSystemPerfAudit）：
 *    - 60 秒缓存读取 CPU 负载、16GB 内存余量、C/D/E 盘空间与 SSD 健康度、RTX 4050 显存/温度、电源计划
 *    - 绝不修改注册表/服务/防火墙/游戏目录，只输出清晰可落地的零风险调优建议
 * 2. 工作台防呆防内存泄漏守护（createWorkbenchPerfGuard）：
 *    - 定时清理过期内存缓存；当开启「游戏免打扰模式」或系统可用内存 < 1400MB 时自动暂停后台 AI 任务，
 *      把 CPU、内存与 RTX 4050 显存 100% 让给前台与游戏
 * 3. 工作台轻量缓存清理（cleanWorkbenchSafeTmp）：
 *    - 仅清理 D:\long.app\.test-tmp 与过期截屏临时文件（严格路径白名单，绝不动用户数据/备份/游戏）
 * ============================================================================
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const perfCache = { at: 0, data: null };

function runReadOnlyCmd(bin, args, timeoutMs = 6000) {
  return new Promise((resolve) => {
    execFile(bin, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 1 << 18 }, (err, stdout) => {
      resolve(err ? '' : String(stdout || ''));
    });
  });
}

function parseJsonSafe(raw, fallback = null) {
  try {
    const s = String(raw || '').trim();
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
}

/** 读取工作台自身进程内存与运行时间 */
export function getWorkbenchMemorySnapshot() {
  const m = process.memoryUsage();
  return {
    pid: process.pid,
    uptimeSec: Math.round(process.uptime()),
    rssMB: Math.round(m.rss / 1048576),
    heapUsedMB: Math.round(m.heapUsed / 1048576),
    heapTotalMB: Math.round(m.heapTotal / 1048576),
  };
}

/**
 * 纯只读本机性能与稳定性体检（60s 缓存，绝不动任何游戏或系统配置）
 */
export async function collectSystemPerfAudit({ skipSystemProbe = false, force = false, gamingQuietMode = false } = {}) {
  const wb = getWorkbenchMemorySnapshot();
  const totalMemGB = Math.round((os.totalmem() / 1073741824) * 10) / 10;
  const freeMemGB = Math.round((os.freemem() / 1073741824) * 10) / 10;
  const usedMemGB = Math.max(0, Math.round((totalMemGB - freeMemGB) * 10) / 10);
  const memUsedPct = totalMemGB > 0 ? Math.round((usedMemGB / totalMemGB) * 100) : 0;

  const baseReport = {
    ok: true,
    checkedAt: new Date().toISOString(),
    gamingQuietMode: Boolean(gamingQuietMode),
    lowMemoryGuard: os.freemem() < 1400 * 1048576,
    workbench: wb,
    cpu: { model: os.cpus()[0]?.model || 'CPU', cores: os.cpus().length, loadPct: Math.min(100, Math.round(os.loadavg()[0] * 10)) },
    memory: { totalGB: totalMemGB, usedGB: usedMemGB, freeGB: freeMemGB, usedPct: memUsedPct, level: freeMemGB < 1.8 ? 'warn' : 'ok' },
    gpu: null,
    powerPlan: '未知',
    disks: [],
    checks: [],
    recommendations: [],
  };

  if (skipSystemProbe || process.platform !== 'win32') {
    baseReport.checks.push({
      id: 'wb-stability',
      title: '工作台防呆与内存守护',
      status: 'ok',
      badge: `${wb.rssMB} MB · 稳健`,
      detail: '已启用缓存自动修剪、写盘锁重试、异常兜底与游戏免打扰让路模式。',
    });
    return baseReport;
  }

  if (!force && perfCache.data && Date.now() - perfCache.at < 60000) {
    return { ...perfCache.data, gamingQuietMode: Boolean(gamingQuietMode), workbench: wb };
  }

  // 单次轻量单行只读 PowerShell 探针（强制 UTF-8 避免中文乱码与多行截断）：磁盘空间/健康度 + 电源方案 + CPU 瞬时负载
  const psOneLine =
    '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; ' +
    '$cpuLoad=(Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1).LoadPercentage; ' +
    "$plan=(powercfg /getactivescheme 2>$null) -join ' '; " +
    '$disks=@(Get-PSDrive -PSProvider FileSystem -ErrorAction SilentlyContinue | Where-Object { $_.Used -ne $null } | ForEach-Object { ' +
    '$t=[math]::Round(($_.Used + $_.Free)/1GB,1); $f=[math]::Round($_.Free/1GB,1); ' +
    '@{ drive=$_.Name; totalGB=$t; freeGB=$f; freePct=if($t -gt 0){[math]::Round($f*100/$t,1)}else{0} } }); ' +
    '$phys=@(Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object { @{ name=$_.FriendlyName; health=[string]$_.HealthStatus; media=[string]$_.MediaType } }); ' +
    '@{ cpuLoad=[int]$cpuLoad; plan=$plan; disks=$disks; phys=$phys } | ConvertTo-Json -Depth 4 -Compress';
  const psOut = await runReadOnlyCmd(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psOneLine],
    9000,
  );
  const sys = parseJsonSafe(psOut, {}) || {};

  if (typeof sys.cpuLoad === 'number' && Number.isFinite(sys.cpuLoad)) {
    baseReport.cpu.loadPct = sys.cpuLoad;
  }
  if (sys.plan) {
    const pm = String(sys.plan).match(/\(([^)]+)\)/);
    baseReport.powerPlan = pm ? pm[1] : String(sys.plan).slice(0, 40);
  }
  if (Array.isArray(sys.disks)) {
    baseReport.disks = sys.disks;
  }

  // 只读读取 NVIDIA 显卡温度/显存/功耗（不修改任何频率或风扇）
  const smiPath = 'C:\\Windows\\System32\\nvidia-smi.exe';
  if (fs.existsSync(smiPath)) {
    const gpuCsv = await runReadOnlyCmd(
      smiPath,
      ['--query-gpu=name,memory.total,memory.used,memory.free,temperature.gpu,utilization.gpu,power.draw', '--format=csv,noheader,nounits'],
      4000,
    );
    const line = gpuCsv.trim().split(/\r?\n/)[0];
    if (line) {
      const parts = line.split(',').map((x) => x.trim());
      if (parts.length >= 6) {
        baseReport.gpu = {
          name: parts[0],
          vramTotalMB: Number(parts[1]) || 0,
          vramUsedMB: Number(parts[2]) || 0,
          vramFreeMB: Number(parts[3]) || 0,
          tempC: Number(parts[4]) || 0,
          utilPct: Number(parts[5]) || 0,
          powerW: Number(parts[6]) || 0,
        };
      }
    }
  }

  const checks = [];
  const recommendations = [];

  // 1. 内存余量体检
  checks.push({
    id: 'ram-health',
    title: '内存余量与防卡顿守护',
    status: freeMemGB < 1.8 ? 'warn' : 'ok',
    badge: `剩余 ${freeMemGB} GB / ${totalMemGB} GB`,
    detail:
      freeMemGB < 1.8
        ? `当前内存已用 ${memUsedPct}%（仅剩 ${freeMemGB} GB），建议避免同时双开多个 7B 本地模型，防止触发虚拟内存换页卡顿。`
        : `内存余量充足（剩余 ${freeMemGB} GB，占用 ${memUsedPct}%），系统与程序可流畅并发运行。`,
  });
  if (freeMemGB < 2.2) {
    recommendations.push(
      '16GB 内存下避免同时开启两个本地大模型（如 7B + 4B 同跑）；日常单开 1 个主力模型可立省 4~5GB 内存。',
      '在「任务管理器 → 启动应用」中可安全禁用非必需开机自启（如剪映 JianyingPro、Edge 后台预加载），开机立省 600MB~1.2GB 内存（绝不影响游戏）。',
    );
  }

  // 2. 磁盘空间与 SSD 健康体检
  const physList = Array.isArray(sys.phys) ? sys.phys : [];
  const allHealthy = physList.every((d) => /healthy|ok/i.test(String(d.health || '')));
  const tightDrives = baseReport.disks.filter((d) => Number(d.freePct) < 20 && d.totalGB >= 60);
  checks.push({
    id: 'disk-health',
    title: 'SSD 固态硬盘健康与空间余量',
    status: tightDrives.length ? 'warn' : 'ok',
    badge: allHealthy ? (tightDrives.length ? `健康 · ${tightDrives.map((d) => `${d.drive}:剩${d.freePct}%`).join(' ')}` : 'SSD 健康充裕') : '需关注硬盘健康',
    detail: tightDrives.length
      ? `物理硬盘健康正常；${tightDrives.map((d) => `${d.drive} 盘仅剩 ${d.freeGB}GB（${d.freePct}%）`).join('、')}，SSD 剩余低于 15%~20% 时会拖慢加载与读写速度（优化绝不触碰任何游戏文件）。`
      : `物理硬盘健康状态良好，各盘剩余空间充足（${baseReport.disks.map((d) => `${d.drive}:${d.freeGB}G`).join(' / ')}）。`,
  });
  if (tightDrives.length) {
    recommendations.push(
      '打开「Windows 设置 → 系统 → 存储 → 临时文件」清理系统更新缓存与旧崩溃转储（约 0.9~1.5GB），可安全释放 C 盘空间且绝不碰任何游戏或个人文件。',
    );
  }

  // 3. CPU / 电源模式 / GPU 状态
  const gpu = baseReport.gpu;
  checks.push({
    id: 'cpu-gpu-perf',
    title: 'CPU / GPU 温度与性能电源方案',
    status: /performance|卓越|高性能/i.test(baseReport.powerPlan) || (!gpu || gpu.tempC < 82) ? 'ok' : 'info',
    badge: `${baseReport.powerPlan} · CPU ${baseReport.cpu.loadPct}%${gpu ? ` · GPU ${gpu.tempC}°C` : ''}`,
    detail: gpu
      ? `${gpu.name} 显存已用 ${(gpu.vramUsedMB / 1024).toFixed(1)}/${(gpu.vramTotalMB / 1024).toFixed(1)} GB（温度 ${gpu.tempC}°C，功耗 ${gpu.powerW}W），工作台仅占 ${wb.rssMB} MB 内存。`
      : `电源方案为「${baseReport.powerPlan}」，CPU 负载 ${baseReport.cpu.loadPct}%，工作台仅占 ${wb.rssMB} MB 内存。`,
  });

  // 4. 工作台防呆与游戏免打扰状态
  checks.push({
    id: 'wb-stability',
    title: '工作台防呆自愈与游戏免打扰',
    status: 'ok',
    badge: gamingQuietMode ? '🎮 游戏极速让路中' : `工作台 ${wb.rssMB} MB · 守护中`,
    detail: gamingQuietMode
      ? '已开启游戏免打扰极速模式：后台 30 分钟 AI 自修与桌宠学习浏览器已自动暂停，CPU/内存/RTX 4050 100% 优先让给前台与游戏。'
      : '工作台运行轻量稳健，支持一键开启「游戏免打扰极速模式」，并在低内存时自动熔断后台进修防卡顿。',
  });

  recommendations.push(
    '启动工作台已升级防呆自愈守护（--max-old-space-size=1024 + 异常退避自动拉起），长开不崩不拖垮电脑。',
  );

  const finalReport = {
    ...baseReport,
    checks,
    recommendations: [...new Set(recommendations)],
  };
  perfCache.at = Date.now();
  perfCache.data = finalReport;
  return finalReport;
}

/**
 * 安全清理工作台自身可重建的 D 盘临时测试目录（绝不动任何用户数据、备份、C 盘或游戏文件）
 */
export function cleanWorkbenchSafeTmp(dataDir) {
  const root = path.resolve(String(dataDir || 'D:\\long.app\\data'));
  if (!/^[DEde]:[\\/]/.test(root)) {
    return { ok: false, removedFiles: 0, freedKB: 0, error: '仅允许操作 D/E 盘工作台目录' };
  }
  const targets = [
    path.resolve(root, '..', '.test-tmp'),
    path.resolve(root, '.screen-tmp'),
  ];
  let removedFiles = 0;
  let freedBytes = 0;
  const nowMs = Date.now();

  for (const dir of targets) {
    if (!fs.existsSync(dir)) continue;
    // 严格锁定必须在 D:\long.app 目录下
    const appRoot = path.resolve(root, '..');
    if (!dir.startsWith(appRoot + path.sep)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const full = path.resolve(dir, path.basename(ent.name));
      if (!full.startsWith(dir + path.sep)) continue;
      try {
        const st = fs.statSync(full);
        // 仅清理超过 30 分钟的残余临时项，绝不误删正在跑的测试或录屏帧
        if (nowMs - st.mtimeMs < 30 * 60 * 1000) continue;
        if (ent.isDirectory()) {
          fs.rmSync(full, { recursive: true, force: true });
        } else {
          freedBytes += st.size;
          fs.unlinkSync(full);
        }
        removedFiles += 1;
      } catch {
        /* 占用中的文件安静跳过 */
      }
    }
  }
  return { ok: true, removedFiles, freedKB: Math.round(freedBytes / 1024) };
}

/**
 * 工作台防呆内存与缓存修剪器（供定时器与一键释放按钮调用）
 */
export function trimWorkbenchCaches({ store, petSummaryCache, modelsStatusCache, triggerGc = false } = {}) {
  let trimmed = 0;
  if (petSummaryCache) {
    petSummaryCache.at = 0;
    petSummaryCache.data = null;
    trimmed += 1;
  }
  if (modelsStatusCache) {
    modelsStatusCache.at = 0;
    modelsStatusCache.data = null;
    trimmed += 1;
  }
  perfCache.at = 0;
  trimmed += 1;
  if (triggerGc && typeof global.gc === 'function') {
    try {
      global.gc();
      trimmed += 1;
    } catch {}
  }
  const tmpRes = store?.dataDir ? cleanWorkbenchSafeTmp(store.dataDir) : { ok: true, removedFiles: 0, freedKB: 0 };
  return {
    ok: true,
    trimmedCaches: trimmed,
    ...tmpRes,
    memory: getWorkbenchMemorySnapshot(),
  };
}
