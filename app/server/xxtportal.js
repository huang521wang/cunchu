/**
 * 「1882 网络教学平台（学生）」门户通道：学校超星机构门户（fid 可配，默认 1882）。
 * 复用学习通同一套 .chaoxing.com 登录态（cookie），纯 fetch 低频只读：
 *  - 官方课表（kb.chaoxing.com getMyLessons → lessonArray，按天分组）
 *  - 门户公告红点（i.chaoxing.com getNoticeCount）
 * 红线不变：只读、不提交、不签到、不刷课。fetchImpl 可注入（单测假页面）。
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/** 阿珑的铁律：只认广西生态工程职业技术学院（超星机构号 1882），别校内容一律丢 */
export const DEFAULT_SCHOOL_FID = '1882';
const SCHOOL_NAME = { '1882': '广西生态工程职业技术学院' };

/** getMyLessons 响应 → 结构化课表（纯函数）。
 *  机构白名单：curriculum.fid 对不上 → 整份拒收；单条 lesson.fid 混入别校 → 逐条丢（防呆）。坏条目跳过不炸整表。 */
export function parsePortalLessons(json, schoolFid = DEFAULT_SCHOOL_FID) {
  const want = String(schoolFid || DEFAULT_SCHOOL_FID);
  const d = json && json.data;
  const cur = d && d.curriculum;
  const arr = Array.isArray(d && d.lessonArray) ? d.lessonArray : [];
  if (cur && cur.fid != null && String(cur.fid) !== want) {
    return { ok: false, status: 'foreign_school', error: `课表不属于本校机构（fid=${cur.fid}，只认 ${want}）` };
  }
  const days = {};
  let skippedForeign = 0;
  for (const x of arr) {
    if (!x || typeof x.wholeDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x.wholeDay)) continue;
    if (x.fid != null && String(x.fid) !== want) { skippedForeign += 1; continue; }
    const name = String(x.name || x.displayCourseName || '').trim().slice(0, 40);
    if (!name) continue;
    const slot = {
      name,
      teacher: String(x.teacherName || '').slice(0, 20),
      location: String(x.location || x.onlineLocation || '').slice(0, 60),
      begin: Number.isFinite(x.beginNumber) ? x.beginNumber : 0,
      length: Number.isFinite(x.length) ? x.length : 1,
      dayOfWeek: Number.isFinite(x.dayOfWeek) ? x.dayOfWeek : 0,
      courseNo: String(x.courseNo || '').slice(0, 20),
    };
    if (!days[x.wholeDay]) days[x.wholeDay] = [];
    days[x.wholeDay].push(slot);
  }
  for (const k of Object.keys(days)) days[k].sort((a, b) => a.begin - b.begin);
  return {
    ok: true,
    currentWeek: Number.isFinite(cur && cur.currentWeek) ? cur.currentWeek : 0,
    schoolYear: String((cur && cur.schoolYear) || '') + (cur && cur.semester ? ' 第' + cur.semester + '学期' : ''),
    schoolFid: want,
    schoolName: SCHOOL_NAME[want] || '',
    skippedForeign,
    days,
  };
}

function looksLoggedIn(html, url) {
  return /passport|login/i.test(String(url || '')) || /扫码登录|请登录/.test(String(html || ''));
}

/** 校园网/WiFi 瞬断容错重试（仅对网络级错误或 502/503/504 重试 1 次，绝不重试登录失效或机构拦截） */
async function fetchWithRetry(fetchImpl, url, opts, retries = 1, delayMs = 900) {
  let lastErr = null;
  for (let i = 0; i <= retries; i++) {
    try {
      const r = await fetchImpl(url, opts);
      if ([502, 503, 504].includes(r.status) && i < retries) {
        await new Promise((res) => setTimeout(res, delayMs));
        continue;
      }
      return r;
    } catch (e) {
      lastErr = e;
      if (i < retries) await new Promise((res) => setTimeout(res, delayMs));
    }
  }
  throw lastErr || new Error('网络请求失败');
}

/** 拉门户课表：{ cookie, fetchImpl, timeoutMs, schoolFid } → { ok, status, schedule | error } */
export async function fetchPortalSchedule({ cookie, fetchImpl = fetch, timeoutMs = 18000, schoolFid = DEFAULT_SCHOOL_FID, retries = 1 }) {
  try {
    const r = await fetchWithRetry(
      fetchImpl,
      'https://kb.chaoxing.com/pc/curriculum/getMyLessons?curTime=' + Date.now(),
      {
        headers: {
          Cookie: cookie || '',
          'User-Agent': UA,
          Referer: 'https://kb.chaoxing.com/res/pc/curriculum/schedule.html',
          Accept: 'application/json, text/javascript, */*; q=0.01',
          'X-Requested-With': 'XMLHttpRequest',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      },
      retries,
    );
    const ct = String(r.headers && r.headers.get('content-type') ? r.headers.get('content-type') : '');
    const text = await r.text().catch(() => '');
    if (!r.ok) return { ok: false, status: 'error', error: 'HTTP ' + r.status };
    if (/text\/html/i.test(ct) || text.trim().startsWith('<')) {
      return looksLoggedIn(text, r.url)
        ? { ok: false, status: 'need_login', error: '门户登录态失效（跳到了登录页）' }
        : { ok: false, status: 'error', error: '门户返回的不是 JSON' };
    }
    let j = null;
    try {
      j = JSON.parse(text);
    } catch {
      return { ok: false, status: 'error', error: '课表 JSON 解析失败' };
    }
    if (!j || j.result !== 1) return { ok: false, status: j && j.result === 0 ? 'need_login' : 'error', error: '门户 result=' + (j && j.result) };
    const s = parsePortalLessons(j, schoolFid);
    if (!s.ok) return { ok: false, status: 'foreign_school', error: s.error }; // 整份不是本校机构：拒收，不落库
    s.updatedAt = Date.now();
    return { ok: true, status: 'synced', schedule: s };
  } catch (e) {
    return { ok: false, status: 'error', error: String((e && e.message) || e).slice(0, 120) };
  }
}

/** 门户公告红点：只读布尔，接口只回 {status:true}，没有条数就如实给 flag */
export async function fetchPortalNoticeFlag({ cookie, fetchImpl = fetch, timeoutMs = 15000, retries = 1 }) {
  try {
    const r = await fetchWithRetry(
      fetchImpl,
      'https://i.chaoxing.com/base/getNoticeCount',
      {
        headers: {
          Cookie: cookie || '',
          'User-Agent': UA,
          Referer: 'https://i.chaoxing.com/base?fid=1882&wfworg=true',
          'X-Requested-With': 'XMLHttpRequest',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      },
      retries,
    );
    if (!r.ok) return { ok: false, hasNotice: false, error: 'HTTP ' + r.status };
    const j = await r.json().catch(() => null);
    if (!j) return { ok: false, hasNotice: false, error: '响应不是 JSON' };
    return { ok: true, hasNotice: !!j.msg };
  } catch (e) {
    return { ok: false, hasNotice: false, error: String((e && e.message) || e).slice(0, 120) };
  }
}

/**
 * [v1.78 · 学习通连接深度健康诊断]（纯只读、零副作用、可注入 fetchImpl 单测）
 * 快速检测 Cookie 完整性 + 1882 课表门户连通性 + 学习通课程空间连通性，给出清晰中文排查建议。
 */
export async function diagnoseXxtConnection({
  cookie = '',
  schoolFid = DEFAULT_SCHOOL_FID,
  fetchImpl = fetch,
  timeoutMs = 9000,
} = {}) {
  const raw = String(cookie || '').trim();
  const pairs = raw
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.includes('='));
  const names = new Set(pairs.map((kv) => kv.slice(0, kv.indexOf('=')).trim()));
  const hasUid = names.has('UID') || names.has('_uid');
  const hasFid = names.has('fid') || names.has('wfwfid') || names.has('route');

  if (!raw || !hasUid) {
    return {
      ok: false,
      overall: 'disconnected',
      verdict: '尚未建立有效学习通登录态（缺少 UID 凭证），请点击「连接学习通」扫码登录。',
      checks: [
        { id: 'cookie', label: '本地登录凭证', status: 'warn', detail: raw ? `已存 ${pairs.length} 项 Cookie 但缺少 UID` : '未保存 Cookie' },
      ],
      checkedAt: Date.now(),
    };
  }

  const [portal, space] = await Promise.all([
    fetchPortalSchedule({ cookie: raw, fetchImpl, timeoutMs, schoolFid, retries: 1 }),
    (async () => {
      try {
        const r = await fetchWithRetry(
          fetchImpl,
          'https://i.chaoxing.com/base?t=' + Date.now(),
          {
            headers: { Cookie: raw, 'User-Agent': UA, Referer: 'https://i.chaoxing.com/' },
            redirect: 'manual',
            signal: AbortSignal.timeout(timeoutMs),
          },
          1,
        );
        const loc = String((r.headers && r.headers.get('location')) || '');
        if (r.status >= 300 && r.status < 400) {
          if (/passport|login/i.test(loc)) return { ok: false, status: 'need_login', detail: '课程空间跳到了登录页（Cookie 已过期）' };
          return { ok: true, status: 'ok', detail: `课程空间可达（HTTP ${r.status}）` };
        }
        const html = await r.text().catch(() => '');
        if (/passport|login/i.test(String(r.url || '')) || (/扫码登录|请登录/.test(html) && !/courseid=/i.test(html))) {
          return { ok: false, status: 'need_login', detail: '课程空间提示重新登录' };
        }
        if (r.status === 403) return { ok: false, status: 'need_login', detail: '课程空间返回 403（登录态失效）' };
        if (!r.ok) return { ok: false, status: 'error', detail: '课程空间 HTTP ' + r.status };
        const hasCourses = /courseid=/i.test(html);
        return {
          ok: true,
          status: 'ok',
          hasCoursesInHtml: hasCourses,
          detail: hasCourses ? '课程空间已登录且直出课程目录' : '课程空间已连通（动态微前端需无头浏览器加载课程）',
        };
      } catch (e) {
        return { ok: false, status: 'error', detail: '课程空间网络异常：' + String((e && e.message) || e).slice(0, 80) };
      }
    })(),
  ]);

  const checks = [
    {
      id: 'cookie',
      label: '本地登录凭证',
      status: 'ok',
      detail: `包含 UID 等 ${pairs.length} 项凭证${hasFid ? '（含机构路由）' : ''}`,
    },
    {
      id: 'portal',
      label: '1882 课表与公告门户',
      status: portal.ok ? 'ok' : portal.status === 'need_login' ? 'warn' : 'error',
      detail: portal.ok
        ? `连通正常（${portal.schedule?.schoolYear || ''} 第${portal.schedule?.currentWeek ?? '?'}周，${Object.keys(portal.schedule?.days || {}).length} 天有课）`
        : portal.error || '门户连接异常',
    },
    {
      id: 'space',
      label: '学习通课程与作业空间',
      status: space.ok ? 'ok' : space.status === 'need_login' ? 'warn' : 'error',
      detail: space.detail,
    },
  ];

  const needLogin = portal.status === 'need_login' || space.status === 'need_login';
  const allOk = portal.ok && space.ok;
  const overall = allOk ? 'healthy' : needLogin ? 'need_login' : 'degraded';
  const verdict = allOk
    ? '✅ 学习通课表门户与课程空间双通道均连通正常，可直接点击「立即同步一次」。'
    : needLogin
      ? '🔌 学习通登录态已过期，点一下「重连（刷新登录态）」重新扫码即可恢复。'
      : '⚠️ 校园网或学习通接口暂时波动，已自动重试仍未通，建议检查网络或稍后点「连接体检」复查。';

  return {
    ok: allOk,
    overall,
    verdict,
    checks,
    checkedAt: Date.now(),
  };
}

/** 课表里今天（或最近一天）的课：给状态文案与 AI 上下文用。today = 'YYYY-MM-DD' */
export function lessonsOnDay(schedule, today) {
  if (!schedule || !schedule.days) return [];
  return schedule.days[today] || [];
}

/** 'YYYY-MM-DD'（本机时区）——门户的 wholeDay 就是本机日期，对齐比较用 */
export function localDateStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
