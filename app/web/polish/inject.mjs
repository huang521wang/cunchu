// 把 ui-polish 层注入 dist/index.html（幂等：同名 style 先删后插；首次自动留 .bak-polish 备份）
import fs from 'node:fs';
const TARGET = process.argv[2] || 'D:/long.app/app/web/dist/index.html';
const CSS = process.argv[3] || 'D:/long.app/app/web/polish/ui-polish-v1.css';
const ID = 'ui-polish-v1';
let html = fs.readFileSync(TARGET, 'utf8');
if (!fs.existsSync(TARGET + '.bak-polish')) fs.writeFileSync(TARGET + '.bak-polish', html);
html = html.replace(new RegExp('\\s*<style id="' + ID + '">[\\s\\S]*?</style>'), '');
const css = fs.readFileSync(CSS, 'utf8');
const tag = '\n<style id="' + ID + '">\n' + css + '\n</style>';
const i = html.lastIndexOf('</head>');
if (i < 0) throw new Error('no </head>');
fs.writeFileSync(TARGET, html.slice(0, i) + tag + html.slice(i));
console.log('injected', css.length, 'chars ->', TARGET);
