// 测试用假 ffmpeg：按输出模板写 2 个假帧文件（内容无所谓，视觉桩不读图）
import fs from 'node:fs';
const args = process.argv.slice(2);
const outPat = args[args.length - 1];
for (let i = 1; i <= 2; i++) {
  const p = outPat.replace('%02d', String(i).padStart(2, '0'));
  fs.writeFileSync(p, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
}
