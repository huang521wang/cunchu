import type { AllData, Settings } from '../types';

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
  all: () => fetch('/api/all').then(j<{ data: AllData; settings: Settings }>),
  create: (c: string, item: Record<string, unknown>) => fetch(`/api/${c}`, jsonInit('POST', item)).then(j<any>),
  update: (c: string, id: string, patch: Record<string, unknown>) =>
    fetch(`/api/${c}/${id}`, jsonInit('PATCH', patch)).then(j<any>),
  remove: (c: string, id: string) => fetch(`/api/${c}/${id}`, jsonInit('DELETE', {})).then(j<{ ok: true }>),
  settings: (patch: Partial<Settings>) => fetch('/api/settings', jsonInit('PUT', patch)).then(j<Settings>),
  meta: () => fetch('/api/meta').then(j<MetaInfo>),
  exportAll: () => fetch('/api/export').then(j<Record<string, unknown>>),
  importAll: (backup: unknown) =>
    fetch('/api/import', jsonInit('POST', backup)).then(j<{ ok: true; counts: Record<string, number> }>),
  wipe: (confirm: string) => fetch('/api/wipe', jsonInit('POST', { confirm })).then(j<{ ok: true }>),
  reveal: () => fetch('/api/reveal-data-folder', jsonInit('POST', {})).then(j<{ ok: true }>),
};
