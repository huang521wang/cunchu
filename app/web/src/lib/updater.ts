/**
 * ============================================================================
 * [同步更新与自动更新·核心模块] updater.ts（v1.76）
 * ============================================================================
 * 【给阿珑 & 千问 3.8 Flash 的速查说明】
 * 1. 构建时 vite.config.ts 会把版本号和 buildHash 写入前端，同时产出 dist/version.json。
 * 2. 后端 GET /api/version 返回最新 version / buildHash / packages（含手机/平板最新包号）。
 * 3. 前端在页面启动、切回前台、每 5 分钟静默比对版本：
 *    - 发现新版本 → 若开启「空闲自动更新」且用户当前未在输入/录音，自动清缓存重载；
 *    - 否则顶部展示柔和提示条（update-banner），一键点「立即更新」生效，绝不打断正在打的字！
 * ============================================================================
 */
import { useCallback, useEffect, useState } from 'react';
import { pFetch } from './api';

declare const __APP_VERSION__: string | undefined;
declare const __APP_BUILD_HASH__: string | undefined;

export const LOCAL_VERSION = typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : 'v1.76.0';
export const LOCAL_BUILD_HASH = typeof __APP_BUILD_HASH__ === 'string' && __APP_BUILD_HASH__ ? __APP_BUILD_HASH__ : '';

const AUTO_KEY = 'workbench-auto-update';
const DISMISS_KEY = 'workbench-update-dismissed';
const RELOADED_KEY = 'workbench-update-reloaded';

export interface RemoteVersionInfo {
  version: string;
  buildHash: string;
  builtAt: string;
  notes?: string;
  packages?: {
    phone?: string;
    pad?: string;
    pc?: string;
  };
}

export function isAutoUpdateEnabled(): boolean {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(AUTO_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setAutoUpdateEnabled(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(AUTO_KEY, on ? '1' : '0');
  } catch {
    /* 忽略无痕模式 */
  }
}

/** 判断当前是否正在输入文字/聚焦输入框（防呆：正在打字时绝不强刷） */
export function isUserBusyEditing(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) {
    const val = (el as HTMLInputElement | HTMLTextAreaElement).value;
    return typeof val === 'string' ? val.trim().length > 0 : true;
  }
  return false;
}

/** 清 Service Worker + CacheStorage 并带时间戳安全重载 */
export async function applyAppUpdate(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.serviceWorker?.getRegistrations) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all((regs || []).map((r) => r.unregister()));
    }
  } catch {
    /* 尽力清理 */
  }
  try {
    if (typeof window !== 'undefined' && window.caches) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch {
    /* 尽力清理 */
  }
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('r', String(Date.now()));
    window.location.replace(url.toString());
  }
}

export function isNewerVersion(remote: RemoteVersionInfo | null): boolean {
  if (!remote || !remote.version) return false;
  if (remote.buildHash && LOCAL_BUILD_HASH && remote.buildHash !== LOCAL_BUILD_HASH) {
    // 避免刚刷新完因为浏览器缓存旧页面而陷入死循环：同一会话对同一 buildHash 只自动重载一次
    return true;
  }
  return Boolean(remote.version && LOCAL_VERSION && remote.version !== LOCAL_VERSION);
}

export async function fetchServerVersion(): Promise<RemoteVersionInfo | null> {
  try {
    const r = await pFetch('/api/version');
    if (!r.ok) return null;
    const j = (await r.json()) as RemoteVersionInfo;
    return j && typeof j.version === 'string' ? j : null;
  } catch {
    return null;
  }
}

export function useAppUpdate() {
  const [remote, setRemote] = useState<RemoteVersionInfo | null>(null);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [autoUpdate, setAutoUpdateState] = useState<boolean>(() => isAutoUpdateEnabled());
  const [updating, setUpdating] = useState(false);
  const [checking, setChecking] = useState(false);

  const checkNow = useCallback(async (allowAutoReload = false) => {
    setChecking(true);
    try {
      const info = await fetchServerVersion();
      setRemote(info);
      const newer = isNewerVersion(info);
      setHasUpdate(newer);
      if (newer && info) {
        const key = `${info.version}:${info.buildHash}`;
        let alreadyDismissed = false;
        let alreadyReloaded = false;
        try {
          alreadyDismissed = sessionStorage.getItem(DISMISS_KEY) === key;
          alreadyReloaded = sessionStorage.getItem(RELOADED_KEY) === key;
        } catch {
          /* 忽略 */
        }
        if (allowAutoReload && isAutoUpdateEnabled() && !alreadyReloaded && !isUserBusyEditing()) {
          try {
            sessionStorage.setItem(RELOADED_KEY, key);
          } catch {
            /* 忽略 */
          }
          setUpdating(true);
          await applyAppUpdate();
          return info;
        }
        if (!alreadyDismissed) setDismissed(false);
      }
      return info;
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkNow(true);
    const onVis = () => {
      if (document.visibilityState === 'visible') void checkNow(true);
    };
    document.addEventListener('visibilitychange', onVis);
    const timer = window.setInterval(() => void checkNow(true), 5 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(timer);
    };
  }, [checkNow]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    if (remote) {
      try {
        sessionStorage.setItem(DISMISS_KEY, `${remote.version}:${remote.buildHash}`);
      } catch {
        /* 忽略 */
      }
    }
  }, [remote]);

  const applyNow = useCallback(async () => {
    if (updating) return;
    setUpdating(true);
    if (remote) {
      try {
        sessionStorage.setItem(RELOADED_KEY, `${remote.version}:${remote.buildHash}`);
      } catch {
        /* 忽略 */
      }
    }
    await applyAppUpdate();
  }, [remote, updating]);

  const toggleAutoUpdate = useCallback((on: boolean) => {
    setAutoUpdateState(on);
    setAutoUpdateEnabled(on);
  }, []);

  return {
    localVersion: LOCAL_VERSION,
    localBuildHash: LOCAL_BUILD_HASH,
    remote,
    hasUpdate,
    showBanner: hasUpdate && !dismissed,
    autoUpdate,
    updating,
    checking,
    checkNow,
    applyNow,
    dismiss,
    toggleAutoUpdate,
  };
}
