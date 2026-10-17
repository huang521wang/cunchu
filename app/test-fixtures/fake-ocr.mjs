// 测试用假 OCR：忽略图片参数，输出固定的中文文字（供屏幕整理全链测试）
// 用法：node fake-ocr.mjs <图片路径>
const out = [
  '第三章课后习题 截止时间：下周一',
  '老师邮箱：math@school.edu.cn',
  '记得周三前交实验报告',
];
console.log(out.join('\n'));
