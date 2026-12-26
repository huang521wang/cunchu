#!/usr/bin/env node
/**
 * GitHub 发布工具（阿珑钦定结构：版本主文件夹 + 里面按功能分类）
 * 用法：node tools/发布github.mjs            → 从最新 commit 消息里认版本号
 *       node tools/发布github.mjs v1.62      → 指定版本号
 * 行为：在 .github-release/ 独立 git 仓里生成/追加 `AI助手vX.XX/` 版本夹（白名单拷贝，
 *      绝不含 node_modules/dist/数据/账号密钥/日志），旧版本夹保留不动。
 *      脚本只 commit 不 push——推送由阿珑过目后拍板执行（push 命令会打印出来）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = 'D:\\long.app';
const OUT = path.join(ROOT, '.github-release');
const argVer = process.argv[2];

// 版本号：参数优先，否则取最新提交消息里的 vX.YY(Z)
const version =
  argVer || (execSync('git log -1 --pretty=%s', { cwd: ROOT }).toString().match(/v\d+\.\d+\w*/)?.[0] ?? '').trim();
if (!/^v\d+\.\d+/.test(version)) {
  console.error('认不出版本号，请手动传参：node tools/发布github.mjs v1.62');
  process.exit(1);
}
const msg = execSync('git log -1 --pretty=%s', { cwd: ROOT }).toString().trim();

// 硬性排除：账号、密钥、数据、构建产物、依赖、临时、历史 .bak-* 备份与大体积二进制素材
const DENY = /(^|[\\/])(node_modules|dist|data|\.shots|\.shots-data|\.e2e-data|test-results|playwright-report|anim|fish)([\\/]|$)|\.bak-|config\.json$|bridge-state\.json$|\.log$|db\.json$|frpc\.toml$|\.reg$|\.exe$|\.zip$|\.db$/;
const safe = (rel) => !DENY.test(rel.replace(/\\/g, '/'));

// 功能分类映射：源路径(相对仓库根) → 版本夹内目标文件夹
const MAP = [
  ['app/server/', '01-主程序-后端'],
  ['app/package.json', '01-主程序-后端'],
  ['app/web/', '02-主程序-前端界面'],
  ['app/test/', '03-测试-单元'],
  ['app/e2e/', '04-测试-端到端'],
  ['app/playwright.config.ts', '04-测试-端到端'],
  ['app/tools/qqbot/', '05-功能-QQ机器人'],
  ['app/tools/外网访问-云服务器/', '06-功能-外网访问'],
  ['app/tools/外网访问/', '06-功能-外网访问'],
  ['app/tools/知识库/', '07-功能-知识库构建器'],
  ['app/autostart-workbench.vbs', '08-开机自启'],
  ['pet/', '10-桌面宠物'],
  ['docs/', '09-文档'],
  ['AGENTS.md', '09-文档'],
  ['README.md', '09-文档'],
];

function copyTree(srcAbs, dstAbs, relBase) {
  const st = fs.statSync(srcAbs);
  if (st.isFile()) {
    if (!safe(relBase)) return 0;
    fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
    fs.copyFileSync(srcAbs, dstAbs);
    return 1;
  }
  let n = 0;
  for (const e of fs.readdirSync(srcAbs, { withFileTypes: true })) {
    const rel = relBase ? relBase + '/' + e.name : e.name;
    if (!safe(rel)) continue;
    n += copyTree(path.join(srcAbs, e.name), path.join(dstAbs, e.name), rel);
  }
  return n;
}

const vDir = path.join(OUT, `AI助手${version}`);
fs.rmSync(vDir, { recursive: true, force: true }); // 同版本重发：只重建当前版本夹，旧版本不动
fs.mkdirSync(vDir, { recursive: true });

let files = 0;
for (const [src, dst] of MAP) {
  const abs = path.join(ROOT, src);
  if (!fs.existsSync(abs)) continue;
  const targetDir = path.join(vDir, dst);
  if (fs.statSync(abs).isFile()) {
    if (!safe(path.basename(abs))) continue;
    fs.mkdirSync(targetDir, { recursive: true });
    fs.copyFileSync(abs, path.join(targetDir, path.basename(abs)));
    files++;
  } else {
    files += copyTree(abs, targetDir, '');
  }
}

fs.writeFileSync(
  path.join(vDir, 'README.md'),
  [
    `# AI 助手 ${version}`,
    '',
    `> 本版本说明：${msg}`,
    '',
    '## 文件夹 = 功能（一眼对上）',
    '',
    '- 01-主程序-后端：Express 服务 + 学习通/知识库/画图/视觉等模块',
    '- 02-主程序-前端界面：React 页面与主题（粉紫毛玻璃）',
    '- 03/04-测试：单元测试 + 端到端测试（提交前全绿的凭据）',
    '- 05~08-功能：QQ 机器人 / 外网访问 / 知识库构建 / 开机自启',
    '- 09-文档：功能分类索引、协作规矩（AGENTS）',
    '',
    '**包内绝无**：账号、密钥、token、数据库、聊天记录、模型文件、依赖库（拿到包先 npm install）。',
    '',
  ].join('\n'),
);

// 发布仓 git 化（首次自动 init）
if (!fs.existsSync(path.join(OUT, '.git'))) {
  execSync('git init -b main', { cwd: OUT });
  execSync('git remote add github https://github.com/huang521wang/cunchu.git', { cwd: OUT });
}
execSync('git add -A', { cwd: OUT });
execSync(`git commit -m "发布 ${version}（版本主夹+功能分类结构首落地）" || true`, { cwd: OUT });

console.log(`✅ ${version} 发布树就绪：${files} 个文件 → ${vDir}`);
console.log('');
console.log('本地提交已完成。推 GitHub 前请阿珑拍板（旧仓历史是否一并覆盖）：');
console.log('  追加历史推：  cd .github-release && git push github main');
console.log('  覆盖旧历史：  cd .github-release && git push -f github main   （连同 GitHub 上旧的密码残留一起抹掉，推荐）');
