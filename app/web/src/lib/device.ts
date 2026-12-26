/**
 * ============================================================================
 * [三端适配·地图] 设备判定与实时响应核心模块（v1.76）
 * ============================================================================
 * 【给所有 AI 模型（含千问 3.8 Flash）的速查说明】
 * 1. 全站只有三种端型（DeviceKind）：
 *    - 'phone'：手机端（iPhone 17 Pro / 安卓手机，UA 命中或触屏且宽度 < 600px）
 *    - 'pad'  ：平板端（红米 KPad / iPad，UA 命中或触屏且宽度 600~1099px）
 *    - 'pc'   ：电脑端（Windows 游戏本 / 桌面浏览器，宽度 >= 1100px 或非触屏桌面）
 * 2. DOM 根节点自动挂载两个属性（可直接用于 CSS 精准隔离，禁止跨端串改）：
 *    - <html data-device="phone|pad|pc">
 *    - <html data-orient="portrait|landscape">
 * 3. 想加某端专属功能？严禁把判断写死在公共页面里——统一去同目录 deviceFeatures.ts 注册！
 * 4. 向下兼容约束：保留旧静态导出 DEVICE，确保老组件/老手机版零破坏。
 * ============================================================================
 */
import { useEffect, useState } from 'react';

export type DeviceKind = 'phone' | 'pad' | 'pc';
export type OrientKind = 'portrait' | 'landscape';

export interface DeviceMeta {
  kind: DeviceKind;
  /** 顶栏徽标短文案 */
  shortLabel: string;
  /** 完整中文名称 */
  label: string;
  /** 图标 */
  icon: string;
  /** 端型定位说明 */
  desc: string;
}

/** [三端适配·元数据表] 供界面徽标、日志与调试面板统一读取 */
export const DEVICE_META: Record<DeviceKind, DeviceMeta> = {
  phone: {
    kind: 'phone',
    icon: '📱',
    shortLabel: '手机端',
    label: '手机端（紧凑触控版）',
    desc: '底部拇指 Dock + 单列布局 + 触控热区≥44px，隐藏桌面重型模块',
  },
  pad: {
    kind: 'pad',
    icon: '📟',
    shortLabel: '平板端',
    label: '平板端（红米 KPad / iPad）',
    desc: '无底部 Dock + 浮起圆角抽屉/横屏紧凑分栏，保留办公模块、隐藏本机抓屏',
  },
  pc: {
    kind: 'pc',
    icon: '💻',
    shortLabel: '电脑端',
    label: '电脑端（桌面全功能版）',
    desc: '豆包式居中阅读列 + 右侧悬浮毛玻璃抽屉 + 全部 14 个模块与快捷键',
  },
};

export interface DeviceSnapshot {
  kind: DeviceKind;
  orient: OrientKind;
  width: number;
  height: number;
  touch: boolean;
  /** 人类与 AI 一眼能看懂的判定原因 */
  reason: string;
}

/** [三端适配·核心判定] UA 优先、触屏+宽度兜底、大屏一律判 pc（笔记本触屏不误判） */
export function detectDeviceDetailed(): DeviceSnapshot {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const w = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const h = typeof window !== 'undefined' ? window.innerHeight : 800;
  const touch =
    typeof navigator !== 'undefined' &&
    ((navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window);
  const orient: OrientKind = h > w ? 'portrait' : 'landscape';

  if (/iPhone|iPod|Android.*Mobile/i.test(ua)) {
    return { kind: 'phone', orient, width: w, height: h, touch, reason: '命中手机 UA' };
  }
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) {
    if (w < 600) {
      return { kind: 'phone', orient, width: w, height: h, touch, reason: '平板 UA 但窄屏(<600px)分流至手机布局' };
    }
    return { kind: 'pad', orient, width: w, height: h, touch, reason: '命中平板 UA' };
  }
  if (w < 600 && touch) {
    return { kind: 'phone', orient, width: w, height: h, touch, reason: `触屏窄屏(${w}px < 600px)` };
  }
  if (w >= 1100) {
    return { kind: 'pc', orient, width: w, height: h, touch, reason: `桌面宽屏(${w}px ≥ 1100px)` };
  }
  if (touch && w >= 600) {
    return { kind: 'pad', orient, width: w, height: h, touch, reason: `触屏中等屏(${w}px)` };
  }
  return { kind: 'pc', orient, width: w, height: h, touch, reason: `桌面非触屏(${w}px)` };
}

export function detectDevice(): DeviceKind {
  return detectDeviceDetailed().kind;
}

/** 向后兼容静态导出（老组件直接读 DEVICE 不报错；新组件请用 useDevice()） */
export const DEVICE: DeviceKind = detectDevice();

/** 同步把最新端型与横竖屏写到 <html>，供 CSS [data-device=...] 精准命中 */
export function syncDeviceDom(snap: DeviceSnapshot = detectDeviceDetailed()): DeviceSnapshot {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.device = snap.kind;
    document.documentElement.dataset.orient = snap.orient;
  }
  return snap;
}

/** 订阅窗口尺寸与横竖屏变化（120ms 防抖，端型未变不触发多余 React 重渲染） */
export function subscribeDevice(onChange: (snap: DeviceSnapshot) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let last = syncDeviceDom();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const check = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const next = syncDeviceDom();
      if (next.kind !== last.kind || next.orient !== last.orient) {
        last = next;
        onChange(next);
      }
    }, 120);
  };
  window.addEventListener('resize', check, { passive: true });
  window.addEventListener('orientationchange', check, { passive: true });
  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener('resize', check);
    window.removeEventListener('orientationchange', check);
  };
}

/** [三端适配·React Hook] 在组件内获取实时端型与判定详情 */
export function useDevice(): DeviceSnapshot & { meta: DeviceMeta } {
  const [snap, setSnap] = useState<DeviceSnapshot>(() => detectDeviceDetailed());
  useEffect(() => {
    syncDeviceDom(snap);
    return subscribeDevice(setSnap);
  }, []);
  return { ...snap, meta: DEVICE_META[snap.kind] };
}
