#!/usr/bin/env node
/**
 * ============================================================================
 * [桌宠升级·便携同步脚本] sync-portable.mjs（v1.76）
 * ============================================================================
 * 用法：
 *   node sync-portable.mjs                          # 同步到默认 D:\月虹桌宠（先自动备份旧文件，绝不删旧）
 *   node sync-portable.mjs --target E:\月虹桌宠便携 # 生成/同步一份完全独立的便携桌宠目录
 * 参数：
 *   --target <目录>   目标桌宠根目录（默认 D:\月虹桌宠）
 *   --dry-run         仅预览将要同步的文件，不写入
 * 铁律遵守：
 *   - 严禁写入 C 盘（硬拒绝 C:\ 目标路径）
 *   - 只新增不删除：覆写目标文件前自动备份为 *.bak-<时间戳>
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function syncPortable(rawTarget, { dryRun = false, silent = false } = {}) {
  if (!rawTarget || /^c:[\\/]/i.test(path.resolve(rawTarget))) {
    throw new Error(`遵守 C 盘禁区：目标桌宠目录只允许放在 D/E 盘，拒绝: ${rawTarget}`);
  }
  const targetHome = path.resolve(rawTarget);
  const targetApp = path.join(targetHome, 'app');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

  const copyPlan = [
    { src: path.join(__dirname, 'main.js'), dst: path.join(targetApp, 'main.js') },
    { src: path.join(__dirname, 'index.html'), dst: path.join(targetApp, 'index.html') },
    { src: path.join(__dirname, 'package.json'), dst: path.join(targetApp, 'package.json') },
    { src: path.join(__dirname, 'tray.png'), dst: path.join(targetApp, 'tray.png') },
    { src: path.join(__dirname, 'tools', 'fg-helper.ps1'), dst: path.join(targetHome, 'tools', 'fg-helper.ps1') },
    { src: path.join(__dirname, 'tools', 'fg-helper.ps1'), dst: path.join(targetApp, 'tools', 'fg-helper.ps1') },
    { src: path.join(__dirname, 'study', 'study-engine.mjs'), dst: path.join(targetHome, 'tv', 'tv.mjs') },
    { src: path.join(__dirname, 'study', 'study-engine.mjs'), dst: path.join(targetHome, 'study', 'study-engine.mjs') },
  ];

  const backupIfExists = (dst) => {
    if (!fs.existsSync(dst)) return null;
    const bak = `${dst}.bak-${stamp}`;
    if (!dryRun) fs.copyFileSync(dst, bak);
    return bak;
  };

  const log = (msg) => { if (!silent) console.log(msg); };
  log(`🐾 月虹桌宠同步工具 ${dryRun ? '(预览模式)' : ''}`);
  log(`   源目录: ${__dirname}`);
  log(`   目标根: ${targetHome}`);

  if (!dryRun) {
    fs.mkdirSync(targetApp, { recursive: true });
    fs.mkdirSync(path.join(targetHome, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(targetApp, 'tools'), { recursive: true });
  }

  const synced = [];
  for (const item of copyPlan) {
    if (!fs.existsSync(item.src)) continue;
    const bak = backupIfExists(item.dst);
    if (!dryRun) {
      fs.mkdirSync(path.dirname(item.dst), { recursive: true });
      fs.copyFileSync(item.src, item.dst);
    }
    synced.push(path.relative(targetHome, item.dst));
    log(`   ✓ ${path.relative(targetHome, item.dst)}${bak ? ` (已备份旧版 -> ${path.basename(bak)})` : ''}`);
  }

  const vbsPath = path.join(targetHome, 'autostart-pet.vbs');
  const runtimeDir = path.join(targetHome, 'runtime');
  if (!fs.existsSync(vbsPath) && fs.existsSync(runtimeDir)) {
    const content = `Set ws = CreateObject("WScript.Shell")\r\nws.Run """${path.join(runtimeDir, 'electron.exe')}"" ""${targetApp}""", 0, False\r\n`;
    if (!dryRun) fs.writeFileSync(vbsPath, content, 'utf8');
  }

  const srcAnim = path.join(__dirname, 'anim');
  const dstAnim = path.join(targetApp, 'anim');
  if (path.resolve(srcAnim).toLowerCase() !== path.resolve(dstAnim).toLowerCase() && fs.existsSync(srcAnim)) {
    if (!dryRun) {
      fs.cpSync(srcAnim, dstAnim, { recursive: true, force: false });
      const srcFish = path.join(__dirname, 'fish');
      const dstFish = path.join(targetApp, 'fish');
      if (fs.existsSync(srcFish)) fs.cpSync(srcFish, dstFish, { recursive: true, force: false });
    }
    log('   ✓ 已补齐 anim/ 与 fish/ 动作素材（仅补缺，不覆盖旧文件）');
  }

  log('✅ 同步完成！重启桌宠即可生效。');
  return { targetHome, synced };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isCli) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const targetIdx = args.indexOf('--target');
  const rawTarget = targetIdx >= 0 ? args[targetIdx + 1] : (process.env.PET_HOME || 'D:\\月虹桌宠');
  try {
    syncPortable(rawTarget, { dryRun });
  } catch (err) {
    console.error('❌', err.message);
    process.exit(1);
  }
}
