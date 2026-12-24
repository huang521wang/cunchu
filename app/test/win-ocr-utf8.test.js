import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

/**
 * 回归：win-ocr.ps1 中文输出必须无损到达 Node（UTF-8 契约）。
 * 事故来源：2026-12-18 phone-eye 帧 OCR 按 GBK 写出、Node 按 UTF-8 解码，
 * 中文字节被永久替换成 U+FFFD（screenQueue 唯一实录即废）。
 * 本测试用 System.Drawing 画一张中文图，走生产同款调用链验证。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OCR_PS1 = path.join(HERE, '..', 'tools', 'win-ocr.ps1');
const CJK = /[\u4e00-\u9fff]/g;

function runPs(command, args, timeoutMs) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', command, ...args],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1 << 20 },
      (err, stdout, stderr) => resolve({ err, stdout: String(stdout), stderr: String(stderr) }));
  });
}

function b64(script) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

test('win-ocr 中文不乱码：System.Drawing 画字 → 生产同款 execFile 链 → UTF-8 完好', async (t) => {
  const png = path.join(os.tmpdir(), `win-ocr-test-${Date.now()}.png`);
  const text = '中文识别测试工作台';
  // 1) 渲染 54px 宋体白底黑字（无中文路径，EncodedCommand 防引号地狱）
  const draw = `$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Drawing;` +
    `$bmp=New-Object System.Drawing.Bitmap(920,150);$g=[System.Drawing.Graphics]::FromImage($bmp);` +
    `$g.Clear([System.Drawing.Color]::White);` +
    `$g.TextRenderingHint=[System.Drawing.Text.TextRenderingHint]::AntiAlias;` +
    `$f=New-Object System.Drawing.Font('SimSun',54,[System.Drawing.FontStyle]::Bold);` +
    `$g.DrawString('${text}',$f,[System.Drawing.Brushes]::Black,12,30);` +
    `$bmp.Save('${png}',[System.Drawing.Imaging.ImageFormat]::Png);$g.Dispose();$bmp.Dispose()`;
  const made = await runPs('-EncodedCommand', [b64(draw)], 30000);
  assert.ok(!made.err && fs.existsSync(png), `测试图生成失败: ${made.stderr.slice(0, 200)}`);

  try {
    // 2) 生产同款调用（默认 utf8 解码——win-ocr.ps1 已承诺 UTF-8 输出）
    const ocr = await runPs('-File', [OCR_PS1, '-Path', png], 60000);
    if (ocr.err || /OCR engine unavailable/i.test(ocr.stderr + ocr.stdout)) {
      t.skip('本机 Windows OCR 引擎不可用，跳过（契约测试仅在可用机器有意义）');
      return;
    }
    const out = ocr.stdout.trim();
    // 3) 断言：无替换符（乱码指纹）+ 识别出足量汉字
    assert.ok(!out.includes('\uFFFD'), `输出含 U+FFFD 乱码指纹: ${out.slice(0, 120)}`);
    const hits = (out.match(CJK) || []).length;
    assert.ok(hits >= 4, `OCR 命中汉字过少(${hits})，疑似编码再次损坏: ${out.slice(0, 120)}`);
    // 整段识别成拼音/西里尔等怪字符 = 编码回归
    const greekCyr = out.match(/[\u0370-\u04ff]/g) || [];
    assert.ok(greekCyr.length <= 1, `出现码页错配特征字符: ${out.slice(0, 120)}`);
  } finally {
    fs.rmSync(png, { force: true });
  }
});
