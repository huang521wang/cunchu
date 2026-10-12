// 测试用假 whisper 引擎：把固定的"转写文字"写到 --output-file 指定的 .txt
// 参数兼容：-m 模型 -f 音频 --output-txt --output-file <前缀>
import fs from 'node:fs';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--output-file');
if (outIdx === -1 || !args[outIdx + 1]) {
  console.error('fake-whisper: 缺少 --output-file');
  process.exit(1);
}
const prefix = args[outIdx + 1];
const text = [
  '大家好，这节课我们讲第三章矩阵的秩。',
  '重点概念：行秩等于列秩，秩不超过行数和列数的最小值。',
  '作业是第三章课后习题，下周一截止，记得交。',
].join('\n');
fs.writeFileSync(`${prefix}.txt`, text);
process.exit(0);
