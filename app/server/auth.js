import crypto from 'node:crypto';

const CMP_KEY = crypto.randomBytes(32);

/** 常量时间字符串比对，避免口令/令牌/恢复码的时序侧信道 */
export function safeEqual(a, b) {
  const ha = crypto.createHmac('sha256', CMP_KEY).update(String(a ?? ''), 'utf8').digest();
  const hb = crypto.createHmac('sha256', CMP_KEY).update(String(b ?? ''), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * 严格 Origin 校验（防跨站借本机免密调用）：
 * - 必须为合法 http/https URL（拒绝 Origin: null 及非法串）
 * - 同源放行，或主机名严格等于 localhost / 127.0.0.1 / ::1（杜绝 localhost.evil.com / *.trycloudflare.com 绕过）
 */
export function isAllowedOrigin(originHeader, hostHeader) {
  if (!originHeader) return true;
  let u;
  try {
    u = new URL(String(originHeader));
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  const host = String(hostHeader || '').trim().toLowerCase();
  if (host && u.host.toLowerCase() === host) return true;
  const hn = u.hostname.toLowerCase();
  return hn === 'localhost' || hn === '127.0.0.1' || hn === '[::1]' || hn === '::1';
}

/** 对前端/导出脱敏设置：绝不回传 auth 令牌/恢复码、云端 apiKey、画图密钥、邮箱授权码、学习通 cookie */
export function maskSettingsPublic(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const { auth: _auth, imagineKey, amapKey, ...rest } = raw;
  const out = {
    ...rest,
    imagineKeySet: Boolean(imagineKey && String(imagineKey).trim()),
    amapKeySet: Boolean(amapKey && String(amapKey).trim()),
  };
  if (Array.isArray(rest.models)) {
    out.models = rest.models.map((m) => {
      if (!m || typeof m !== 'object') return m;
      const { apiKey, ...mRest } = m;
      return { ...mRest, apiKeySet: Boolean(apiKey && String(apiKey).trim()) };
    });
  }
  if (rest.mailWatch && typeof rest.mailWatch === 'object') {
    const { authCode, ...mwRest } = rest.mailWatch;
    out.mailWatch = { ...mwRest, authCodeSet: Boolean(authCode && String(authCode).trim()) };
  }
  if (rest.xxt && typeof rest.xxt === 'object') {
    const { cookie, ...xRest } = rest.xxt;
    out.xxt = { ...xRest, cookieSet: Boolean(cookie && String(cookie).trim()) };
  }
  return out;
}

/** 保存模型列表时按 id 保留已存密钥，防止前端脱敏态编辑其他字段把密钥洗空 */
export function preserveModelApiKeys(incomingModels, existingModels) {
  const prevById = new Map();
  for (const m of Array.isArray(existingModels) ? existingModels : []) {
    if (m && m.id && m.apiKey) prevById.set(m.id, m.apiKey);
  }
  return (Array.isArray(incomingModels) ? incomingModels : []).map((m) => {
    if (!m || typeof m !== 'object') return m;
    const copy = { ...m };
    const clear = copy.clearApiKey === true;
    delete copy.clearApiKey;
    delete copy.apiKeySet;
    if (clear) {
      copy.apiKey = '';
    } else if (!(typeof copy.apiKey === 'string' && copy.apiKey.trim())) {
      const kept = prevById.get(copy.id);
      if (kept) copy.apiKey = kept;
    }
    return copy;
  });
}

/** 按来源分桶的防爆破限流器（连错 maxFails 次锁 lockMs） */
export function createRateLimiter({ maxFails = 5, lockMs = 5 * 60 * 1000, maxEntries = 500 } = {}) {
  const map = new Map();
  const prune = (nowMs) => {
    if (map.size <= maxEntries) return;
    for (const [k, v] of map) {
      if (v.lockedUntil < nowMs && v.count === 0) map.delete(k);
    }
  };
  return {
    isLocked(key, nowMs = Date.now()) {
      const rec = map.get(key);
      return Boolean(rec && rec.lockedUntil > nowMs);
    },
    recordFail(key, nowMs = Date.now()) {
      const rec = map.get(key) || { count: 0, lockedUntil: 0 };
      rec.count += 1;
      let justLocked = false;
      if (rec.count >= maxFails) {
        rec.lockedUntil = nowMs + lockMs;
        rec.count = 0;
        justLocked = true;
      }
      map.set(key, rec);
      prune(nowMs);
      return { justLocked, rec };
    },
    clear(key) {
      map.delete(key);
    },
  };
}

export const newRecoveryCode = () =>
  'RECOVER-' + crypto.randomBytes(4).toString('hex').toUpperCase() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();

/** v1.74 两级权限存储初始化：完好时零落盘开销 */
export function ensureAuth(store) {
  if (!store || !store.db) return { devices: {}, tokens: [] };
  let a = store.db.settings.auth;
  if (!a || typeof a !== 'object') a = store.db.settings.auth = {};
  const ok =
    a.devices &&
    typeof a.devices === 'object' &&
    Array.isArray(a.tokens) &&
    /^\d{4,8}$/.test(String(a.guestCode || '')) &&
    /^RECOVER-/.test(String(a.recovery || ''));
  if (ok) return a;
  if (!a.devices || typeof a.devices !== 'object') a.devices = {};
  if (!Array.isArray(a.tokens)) a.tokens = [];
  if (!/^\d{4,8}$/.test(String(a.guestCode || ''))) a.guestCode = String(crypto.randomInt(100000, 999999));
  if (!/^RECOVER-/.test(String(a.recovery || ''))) a.recovery = newRecoveryCode();
  store.save();
  return a;
}

/** 访客白名单：只允许访问本人聊天与基础身份 */
export function guestAllowed(req) {
  const p = req.path;
  const m = req.method;
  if (m === 'GET' && (p === '/api/all' || p === '/api/auth/me')) return true;
  if (m === 'GET' && /^\/api\/chatMessages(\/[A-Za-z0-9-]+)?$/.test(p)) return true;
  if (m === 'POST' && (p === '/api/chatMessages' || p === '/api/chat-once')) return true;
  if ((m === 'PATCH' || m === 'DELETE') && /^\/api\/chatMessages\/[A-Za-z0-9-]+$/.test(p)) return true;
  return false;
}
