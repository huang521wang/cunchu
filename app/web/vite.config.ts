/**
 * [三端适配 & 自动更新·构建配置] vite.config.ts（v1.76）
 * 构建时自动从 index.html 读取版本号并生成唯一 buildHash，
 * 同步注入前端 __APP_VERSION__ / __APP_BUILD_HASH__，并写出 dist/version.json 供 /api/version 检测更新。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function readHtmlVersion(): string {
  try {
    const html = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
    const m = html.match(/<title>[^<]*?(v\d+\.\d+\.\d+)[^<]*?<\/title>/i);
    if (m) return m[1];
  } catch {
    /* 兜底 */
  }
  return 'v1.76.0';
}

function versionManifestPlugin(version: string, buildHash: string): Plugin {
  return {
    name: 'workbench-version-manifest',
    writeBundle(options) {
      const outDir = options.dir || path.resolve(__dirname, 'dist');
      try {
        fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(
          path.join(outDir, 'version.json'),
          JSON.stringify(
            {
              version,
              buildHash,
              builtAt: new Date().toISOString(),
            },
            null,
            2,
          ),
          'utf8',
        );
      } catch (e) {
        console.warn('[version-manifest] 写入 dist/version.json 失败:', e);
      }
    },
  };
}

export default defineConfig(() => {
  const version = readHtmlVersion();
  const buildHash = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  return {
    plugins: [react(), versionManifestPlugin(version, buildHash)],
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __APP_BUILD_HASH__: JSON.stringify(buildHash),
    },
    server: {
      proxy: {
        '/api': 'http://localhost:8787',
      },
    },
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          // 把 React 运行时拆成独立 vendor 块：业务代码再改，这层缓存不失效
          manualChunks: {
            vendor: ['react', 'react-dom'],
          },
        },
      },
    },
  };
});
