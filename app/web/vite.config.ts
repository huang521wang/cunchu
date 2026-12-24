import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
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
});
