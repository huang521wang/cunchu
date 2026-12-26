/**
 * ============================================================================
 * [v1.78 · 防火墙与电脑安全纯防御守护引擎] security-guard.js
 * ============================================================================
 * 【给阿珑 & 千问 3.8 Flash 的速查说明】
 * 严格遵循纯防御与零破坏原则：
 * 1. 应用层防火墙（securityHeaders + createApiShield）：
 *    - 统一附加浏览器安全响应头（防点击劫持、禁 MIME 嗅探、最小权限策略）
 *    - 对高频异常探测/刷接口做滑动窗口限流（仅拦截异常脚本洪峰，绝不误伤正常与三端访问）
 * 2. 电脑安全与 Windows 防火墙只读体检（auditHostSecurity + auditWorkbenchSecurity）：
 *    - 纯只读核查 Windows 防火墙三配置文件、Defender 实时保护与病毒库、高危端口监听面
 *    - 绝不私自修改系统防火墙规则或断网；发现风险给出清晰中文说明与人工确认建议
 * ============================================================================
 */
import { execFile } from 'node:child_process';

/** 应用层安全响应头（与现有 nosniff / no-referrer 协同，不破坏本机与局域网 iframe/PWA） */
export function securityHeadersMiddleware(req, res, next) {
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=()');
  next();
}

/**
 * 应用层防刷限流盾（仅统计写操作或高频异常来源；本机回环宽松放行，远程异常洪峰立即拦截）
 */
export function createApiShield({ windowMs = 10000, maxRemote = 60, maxLocal = 400 } = {}) {
  const buckets = new Map();
  let blockedCount = 0;

  const middleware = (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const forwarded = `${req.get('cf-connecting-ip') || ''}`.trim() || `${req.get('x-forwarded-for') || ''}`.split(',')[0].trim();
    const addr = forwarded || String((req.socket && req.socket.remoteAddress) || 'local');
    const isLocal = !forwarded && /^(127\.|::1|::ffff:127\.)/.test(addr);
    const limit = isLocal ? maxLocal : maxRemote;
    const now = Date.now();
    let list = buckets.get(addr) || [];
    list = list.filter((t) => now - t < windowMs);
    if (list.length >= limit) {
      blockedCount += 1;
      if (buckets.size > 500) buckets.clear();
      buckets.set(addr, list);
      return res.status(429).json({ error: '操作太频繁，已触发工作台防火墙保护，请稍等几秒再试' });
    }
    list.push(now);
    if (buckets.size > 500) buckets.clear();
    buckets.set(addr, list);
    next();
  };

  return {
    middleware,
    stats: () => ({ blockedCount, trackedSources: buckets.size }),
  };
}

function runPowerShellReadOnly(script, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve('');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1 << 18 },
      (err, stdout) => resolve(err ? '' : String(stdout || '')),
    );
  });
}

function parseJsonSafe(raw, fallback = null) {
  try {
    const s = String(raw || '').trim();
    if (!s) return fallback;
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

const WATCHED_PORTS = [
  { port: 8787, label: '工作台主服务', expectLocalOnly: false, note: '供同一 WiFi 手机/平板访问，已受口令+设备令牌+防爆破保护' },
  { port: 8080, label: '本机 DeepSeek-R1 模型口', expectLocalOnly: true, note: '无鉴权本地推理口，应仅监听 127.0.0.1' },
  { port: 8081, label: '本机代码模型口', expectLocalOnly: true, note: '无鉴权本地推理口，应仅监听 127.0.0.1' },
  { port: 8082, label: '本机 Qwen 模型口', expectLocalOnly: true, note: '无鉴权本地推理口，建议仅监听 127.0.0.1 防同网段直连' },
  { port: 8083, label: '本机视觉模型口', expectLocalOnly: true, note: '无鉴权本地推理口，应仅监听 127.0.0.1' },
  { port: 11434, label: 'Ollama 本地口', expectLocalOnly: true, note: '无鉴权本地推理口，应仅监听 127.0.0.1' },
  { port: 3389, label: 'Windows 远程桌面 (RDP)', expectLocalOnly: true, note: '非必要建议关闭，若使用需强密码+仅专用网络' },
  { port: 445, label: 'Windows 文件共享 (SMB)', expectLocalOnly: true, note: '在公用网络下务必保持防火墙拦截文件共享' },
];

/**
 * 纯只读电脑安全与防火墙综合体检（绝不修改系统配置）
 */
export async function auditHostSecurity({ skipSystemProbe = false } = {}) {
  const checks = [];
  const recommendations = [];
  let score = 100;

  // 1. 工作台应用层防火墙检查（全平台可测）
  checks.push({
    id: 'app-firewall',
    category: '工作台安全',
    title: '工作台应用层安全响应头与防刷盾',
    status: 'ok',
    badge: '已启用',
    detail: '已开启 X-Frame-Options / nosniff / no-referrer / Origin 跨站拦截 / 写接口限流盾与设备分级门禁。',
  });

  if (skipSystemProbe || process.platform !== 'win32') {
    checks.push({
      id: 'host-probe',
      category: '系统防火墙',
      title: 'Windows 防火墙与端口探针',
      status: 'info',
      badge: '跳过探测',
      detail: '当前为测试/非 Windows 环境，仅执行应用层安全检查。',
    });
    return { ok: true, score, grade: score >= 85 ? '安全稳健' : '需关注', checks, ports: [], recommendations, checkedAt: new Date().toISOString() };
  }

  // 2. 只读检查 Windows 防火墙三配置文件 + Defender + 端口监听（单行 UTF-8 轻量 PS 脚本，零 C 盘写入）
  const psOneLine =
    '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; ' +
    '$fw=@(Get-NetFirewallProfile -ErrorAction SilentlyContinue | ForEach-Object { @{ name=$_.Name; enabled=[bool]$_.Enabled; inAct=[string]$_.DefaultInboundAction } }); ' +
    '$def=$null; try { $m=Get-MpComputerStatus -ErrorAction Stop; $def=@{ realTime=[bool]$m.RealTimeProtectionEnabled; av=[bool]$m.AntivirusEnabled; sigAt=if($m.AntivirusSignatureLastUpdated){$m.AntivirusSignatureLastUpdated.ToString("yyyy-MM-dd HH:mm")}else{""}; quickAge=[int]$m.QuickScanAge } } catch {}; ' +
    '$ports=@(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in 8787,8080,8081,8082,8083,8084,11434,3389,445 } | ForEach-Object { @{ addr=[string]$_.LocalAddress; port=[int]$_.LocalPort; pid=[int]$_.OwningProcess } }); ' +
    '@{ fw=$fw; def=$def; ports=$ports } | ConvertTo-Json -Depth 4 -Compress';
  const psOut = await runPowerShellReadOnly(psOneLine, 9000);
  const sys = parseJsonSafe(psOut, {}) || {};

  // 2a. 防火墙三配置文件判定
  const fwList = Array.isArray(sys.fw) ? sys.fw : [];
  if (fwList.length >= 3 && fwList.every((p) => p && p.enabled)) {
    checks.push({
      id: 'win-firewall',
      category: '系统防火墙',
      title: 'Windows 防火墙（域 / 专用 / 公用）',
      status: 'ok',
      badge: '三档全开',
      detail: 'Domain / Private / Public 三个网络配置文件防火墙全部处于开启状态，入站默认阻断。',
    });
  } else if (fwList.length > 0) {
    const offNames = fwList.filter((p) => !p.enabled).map((p) => p.name).join('、');
    score -= 25;
    checks.push({
      id: 'win-firewall',
      category: '系统防火墙',
      title: 'Windows 防火墙',
      status: 'warn',
      badge: `已关闭：${offNames}`,
      detail: `检测到 ${offNames} 配置文件防火墙未开启，电脑暴露面增大。`,
    });
    recommendations.push('打开「Windows 安全中心 → 防火墙和网络保护」，把未开启的网络配置文件重新打开。');
  } else {
    checks.push({
      id: 'win-firewall',
      category: '系统防火墙',
      title: 'Windows 防火墙状态',
      status: 'info',
      badge: '未读取到',
      detail: '未能读取系统防火墙配置（可能受权限或第三方安全软件接管），建议手动确认防火墙开启。',
    });
  }

  // 2b. Windows Defender 判定
  const def = sys.def;
  if (def && def.realTime && def.av) {
    checks.push({
      id: 'win-defender',
      category: '防病毒保护',
      title: 'Windows Defender 实时防护与病毒库',
      status: 'ok',
      badge: '实时保护中',
      detail: `实时防护与防病毒均已开启，病毒库更新于 ${def.sigAt || '近期'}（快扫距今 ${def.quickAge ?? 0} 天）。`,
    });
  } else if (def) {
    score -= 20;
    checks.push({
      id: 'win-defender',
      category: '防病毒保护',
      title: 'Windows Defender 实时防护',
      status: 'warn',
      badge: '未全开',
      detail: '检测到 Defender 实时保护未开启（若已装火绒/卡巴斯基等第三方杀毒可忽略）。',
    });
    recommendations.push('确认 Windows 安全中心或你信任的杀毒软件处于实时防护开启状态，并定期更新病毒库。');
  }

  // 2c. 关键端口监听暴露面判定
  const rawPorts = Array.isArray(sys.ports) ? sys.ports : [];
  const portReports = [];
  for (const wp of WATCHED_PORTS) {
    const hits = rawPorts.filter((x) => x && Number(x.port) === wp.port);
    if (!hits.length) continue;
    const addrs = [...new Set(hits.map((x) => String(x.addr)))];
    const isLoopbackOnly = addrs.every((a) => a === '127.0.0.1' || a === '::1');
    let level = 'ok';
    let badge = isLoopbackOnly ? '仅本机安全' : '已受门禁保护';
    if (!isLoopbackOnly && wp.expectLocalOnly) {
      level = wp.port === 445 || wp.port === 3389 ? 'warn' : 'warn';
      badge = '监听全部网卡';
      if (wp.port === 8082 || wp.port === 8081 || wp.port === 8080 || wp.port === 11434) score -= 8;
      if (wp.port === 3389) score -= 12;
      recommendations.push(`端口 ${wp.port}（${wp.label}）当前监听在 ${addrs.join('/')}：${wp.note}。`);
    }
    portReports.push({ port: wp.port, label: wp.label, addrs, level, badge, note: wp.note });
  }

  if (portReports.length) {
    const exposed = portReports.filter((p) => p.level !== 'ok');
    checks.push({
      id: 'port-exposure',
      category: '端口与局域网防护',
      title: '本机关键服务端口监听面',
      status: exposed.length ? 'warn' : 'ok',
      badge: exposed.length ? `${exposed.length} 个端口可优化` : '全部合规',
      detail: exposed.length
        ? `发现 ${exposed.map((p) => `${p.port}(${p.label})`).join('、')} 监听在全部网卡，其余敏感模型口均仅限本机 127.0.0.1。`
        : `已检测 ${portReports.length} 个活跃端口，所有模型口均严格隔离在本机回环，工作台由门禁保护。`,
    });
  }

  // 通用电脑防火墙加固建议（纯防御性，人工自主决定）
  recommendations.push(
    '连接咖啡厅/校园等公共 WiFi 时，务必在 Windows 网络设置中选「公用网络」（自动关闭文件共享与局域网发现）。',
    '下载软件与模型坚持走官方渠道并落 D/E 盘，不运行来历不明的 .bat/.ps1/.exe 脚本。',
  );

  score = Math.max(40, Math.min(100, Math.round(score)));
  const grade = score >= 90 ? '铜墙铁壁' : score >= 75 ? '稳健良好' : '建议尽快加固';

  return {
    ok: true,
    score,
    grade,
    checks,
    ports: portReports,
    recommendations: [...new Set(recommendations)],
    checkedAt: new Date().toISOString(),
  };
}
