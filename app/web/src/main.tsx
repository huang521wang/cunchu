/**
 * [三端适配·入口] main.tsx（v1.76）
 * 启动时同步写入 <html data-device="phone|pad|pc"> 与 <html data-orient="portrait|landscape">，
 * 并监听窗口尺寸/横竖屏旋转实时刷新，确保 CSS 三端隔离样式始终生效。
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme.css';
import App from './App';
import { syncDeviceDom, subscribeDevice } from './lib/device';

syncDeviceDom();
subscribeDevice(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
