import type { AllData, Settings } from '../types';

export const PIN_KEY = 'workbench-pin';
export const DEVICE_KEY = 'workbench-device';
export const TOKEN_KEY = 'workbench-token';
export const ROLE_KEY = 'workbench-role';

/** 本机设备码：持久存 localStorage，登录后由服务端绑定角色（v1.74 权限分级；v1.76 改用强随机固定 12 位） */
export function wbDevice(): string {
  let d = typeof localStorage !== 'undefined' ? localStorage.getItem(DEVICE_KEY) : '';
  if (!d || !/^d-[\w-]{4,20}$/.test(d)) {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      d = 'd-' + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
    } else {
      d = 'd-' + String(Date.now().toString(36)) + Math.random().toString(36).slice(2, 8).padEnd(6, '0');
    }
    if (typeof localStorage !== 'undefined') localStorage.setItem(DEVICE_KEY, d);
  }
  return d;
}

export function wbRole(): string {
  return typeof localStorage !== 'undefined' ? localStorage.getItem(ROLE_KEY) || '' : '';
}

/** 退出登录：清令牌、角色与旧式口令缓存（不动别人设备） */
export function logoutWb() {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ROLE_KEY);
  localStorage.removeItem(PIN_KEY);
}

/** 口令/访客码登录：成功后令牌与角色持久化，清掉旧 PIN 缓存避免重复发送 */
export async function loginWithCode(code: string): Promise<{ role: string; device: string }> {
  const r = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device: wbDevice(), code }),
  });
  const b = (await r.json().catch(() => ({}))) as Record<string, string>;
  if (!r.ok || !b.token) throw new Error(b.error || '登录失败');
  localStorage.setItem(TOKEN_KEY, b.token);
  localStorage.setItem(ROLE_KEY, b.role);
  localStorage.removeItem(PIN_KEY);
  return { role: b.role, device: b.device };
}

/** 恢复码应急解锁（一次性换管理员令牌，用后服务端自动换新码） */
export async function redeemRecovery(code: string): Promise<{ role: string; token: string }> {
  const r = await fetch('/api/auth/redeem-recovery', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: code.trim() }),
  });
  const b = (await r.json().catch(() => ({}))) as Record<string, string>;
  if (!r.ok || !b.token) throw new Error(b.error || '恢复码不对');
  localStorage.setItem(TOKEN_KEY, b.token);
  localStorage.setItem(ROLE_KEY, b.role || 'admin');
  localStorage.removeItem(PIN_KEY);
  return { role: b.role || 'admin', token: b.token };
}

/** 局域网访问时服务端要求口令（401 needPin / 429 锁定），由解锁页负责输入 */
export class NeedPinError extends Error {
  constructor(message = '需要访问口令') {
    super(message);
    this.name = 'NeedPinError';
  }
}

/** 所有请求都带上口令与设备令牌（本机访问时服务端不用口令，带了也无妨） */
export function pinHeaders(base?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = { ...((base as Record<string, string>) || {}) };
  if (typeof localStorage === 'undefined') return headers;
  const pin = localStorage.getItem(PIN_KEY);
  if (pin) headers['x-workbench-pin'] = pin;
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers['x-wb-token'] = token;
  return headers;
}

/** 统一请求入口：自动带口令 + 识别"需要口令"（401）和"口令错太多次被锁"（429） */
export async function pFetch(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, { ...init, headers: pinHeaders(init?.headers) });
  if (res.status === 401 || res.status === 429) {
    let body: { needPin?: boolean; error?: string } | null = null;
    try {
      body = await res.clone().json();
    } catch {
      // 不是 JSON 就当普通失败
    }
    if (body && body.needPin) throw new NeedPinError(body.error || '需要访问口令');
  }
  return res;
}

async function j<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `请求失败（${res.status}）`;
    try {
      const b = await res.json();
      if (b && b.error) msg = b.error;
    } catch {
      // 忽略解析失败，用默认提示
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export interface MetaInfo {
  dataDir: string;
  dbFile: string;
  size: number;
  updatedAt: string | null;
  backupCount: number;
}

export const api = {
  all: () => pFetch('/api/all').then(j<{ data: AllData; settings: Settings; role?: string }>),
  create: (c: string, item: Record<string, unknown>) => pFetch(`/api/${c}`, jsonInit('POST', item)).then(j<any>),
  update: (c: string, id: string, patch: Record<string, unknown>) =>
    pFetch(`/api/${c}/${id}`, jsonInit('PATCH', patch)).then(j<any>),
  remove: (c: string, id: string) => pFetch(`/api/${c}/${id}`, jsonInit('DELETE', {})).then(j<{ ok: true }>),
  settings: (patch: Partial<Settings>) => pFetch('/api/settings', jsonInit('PUT', patch)).then(j<Settings>),
  meta: () => pFetch('/api/meta').then(j<MetaInfo>),
  exportAll: () => pFetch('/api/export').then(j<Record<string, unknown>>),
  importAll: (backup: unknown) =>
    pFetch('/api/import', jsonInit('POST', backup)).then(j<{ ok: true; counts: Record<string, number> }>),
  wipe: (confirm: string) => pFetch('/api/wipe', jsonInit('POST', { confirm })).then(j<{ ok: true }>),
  reveal: () => pFetch('/api/reveal-data-folder', jsonInit('POST', {})).then(j<{ ok: true }>),
};
