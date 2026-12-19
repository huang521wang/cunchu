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

/** 拉门户课表：{ cookie, fetchImpl, timeoutMs, schoolFid } → { ok, status, schedule | error } */
export async function fetchPortalSchedule({ cookie, fetchImpl = fetch, timeoutMs = 20000, schoolFid = DEFAULT_SCHOOL_FID }) {
  try {
    const r = await fetchImpl('https://kb.chaoxing.com/pc/curriculum/getMyLessons?curTime=' + Date.now(), {
      headers: { Cookie: cookie || '', 'User-Agent': UA, Referer: 'https://kb.chaoxing.com/res/pc/curriculum/schedule.html' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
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
export async function fetchPortalNoticeFlag({ cookie, fetchImpl = fetch, timeoutMs = 15000 }) {
  try {
    const r = await fetchImpl('https://i.chaoxing.com/base/getNoticeCount', {
      headers: { Cookie: cookie || '', 'User-Agent': UA, Referer: 'https://i.chaoxing.com/base?fid=1882&wfworg=true' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) return { ok: false, hasNotice: false, error: 'HTTP ' + r.status };
    const j = await r.json().catch(() => null);
    if (!j) return { ok: false, hasNotice: false, error: '响应不是 JSON' };
    return { ok: true, hasNotice: !!j.msg };
  } catch (e) {
    return { ok: false, hasNotice: false, error: String((e && e.message) || e).slice(0, 120) };
  }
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
