/**
 * 学习通「直连同步」引擎（方案 A）：登录态只读拉取——看自己的课、自己的作业，
 * 只读不写：不提交、不签到、不刷课、不对抗检测；低频 + 随机抖动 + 异常熔断。
 * fetchImpl 可注入：生产用 global fetch（带 Cookie），测试注入假页面。
 */
import { parseDueDate } from './xuexitong.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = () => 900 + Math.floor(Math.random() * 1800);

/** 首页课程卡解析：抓 courseid + clazzid + 课程名（三种常见写法都兜住） */
export function parseCourseList(html) {
  const out = [];
  const seen = new Set();
  const rx = /courseid=(\d+)[^"'\s>]{0,80}?c(?:lass|lazz)id=(\d+)[^"'\s>]*/gi;
  let m;
  while ((m = rx.exec(String(html || ''))) !== null) {
    const key = `${m[1]}:${m[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // 课程名：就近找 title="…" 或 >文字</a>
    const around = String(html).slice(Math.max(0, m.index - 600), m.index + 600);
    const nm =
      around.match(/title="([^"<>]{2,40})"/) ||
      around.match(/alt="([^"<>]{2,40})"/) ||
      around.match(/>([^<>]{2,40})<\/a>/);
    out.push({
      courseid: m[1],
      clazzid: m[2],
      name: (nm ? nm[1] : `课程 ${m[1]}`).replace(/\s+/g, ' ').trim().slice(0, 40),
    });
  }
  return out;
}

/**
 * 作业/考试列表页解析：标题 + 截止时间 + 稳定 id（用于永久去重）。
 * 兼容 mooc2 新旧两种结构：data="6,截止时间" 属性行 / 表格行 coltitle。
 */
export function parseTaskList(html, kind) {
  const rows = [];
  const texts = String(html || '');
  // 结构一：作业卡片（class=... 块里含 coltitle 标题与"定时间/截止时间"）
  const blockRx = /<li[\s\S]*?<\/li>/gi;
  let m;
  while ((m = blockRx.exec(texts)) !== null) {
    const block = m[0];
    const title = block.match(/class="[^"]*(?:coltitle|overHidden2|wordLimit)[^"]*"[^>]*>\s*([^<]{2,80})/i);
    if (!title) continue;
    const due = parseDueDate(block.replace(/<[^>]+>/g, ' ').match(/(截止时间|定时间|截止)[：:]?\s*([\d年月日.\-: ]{4,24})/i)?.[0] || '');
    const idm = block.match(/(?:id|workId|data-id|encId)=["']?([\w-]{3,40})/i);
    rows.push({
      kind,
      title: title[1].replace(/\s+/g, ' ').trim().slice(0, 60),
      due,
      extId: idm ? `${kind}:${idm[1]}` : '',
    });
  }
  return rows;
}

/**
 * 一轮同步：课程列表 → 逐课程拉作业/考试列表 → 新条目交给 onItem。
 * 返回 { ok, status: 'synced'|'need_login'|'error', newCount, courses, error }
 */
export async function syncXxt({ cookie, fetchImpl = fetch, loadPage, onItem, maxCourses = 20, base = 'https://i.chaoxing.com' }) {
  const call = async (url) =>
    fetchImpl(url, {
      headers: { Cookie: cookie || '', 'User-Agent': UA, Referer: base + '/' },
      redirect: 'manual',
      signal: AbortSignal.timeout(25000),
    });
  // 页面加载器：生产环境注入无头浏览器的 loadPage（新版学习通是 JS 渲染，必须真实浏览器）；
  // 未注入时退回普通 fetch（单测、无 playwright 的机器）
  const getPage =
    loadPage ||
    (async (url) => {
      const r = await call(url);
      const loc = (r.headers && r.headers.get('location')) || '';
      if (r.status >= 300 && r.status < 400) return { html: '', finalUrl: loc, status: r.status };
      if (!r.ok) return { html: '', finalUrl: url, status: r.status };
      return { html: await r.text().catch(() => ''), finalUrl: url, status: 200 };
    });

  let home;
  try {
    home = await getPage(`${base}/base?t=${Date.now()}`);
  } catch (e) {
    return { ok: false, status: 'error', newCount: 0, courses: 0, error: '网络不通：' + ((e && e.message) || e) };
  }
  if (/passport|login/i.test(String(home.finalUrl || ''))) {
    return { ok: false, status: 'need_login', newCount: 0, courses: 0, error: '登录态失效，需要重新扫码/登录' };
  }
  if (home.status === 403) {
    return { ok: false, status: 'need_login', newCount: 0, courses: 0, error: 'HTTP 403：登录态可能失效' };
  }
  if (home.status >= 400) {
    return { ok: false, status: 'error', newCount: 0, courses: 0, error: `HTTP ${home.status}` };
  }
  if (/扫码登录|请登录/.test(home.html) && !/courseid=/i.test(home.html)) {
    return { ok: false, status: 'need_login', newCount: 0, courses: 0, error: '页面要求重新登录' };
  }

  const courses = parseCourseList(home.html).slice(0, maxCourses);
  let newCount = 0;
  for (const c of courses) {
    await sleep(jitter()); // 低频 + 抖动：不轰炸接口
    for (const [path, kind] of [
      [`https://mooc1.chaoxing.com/mooc2/work/list?courseId=${c.courseid}&classId=${c.clazzid}&cpi=0`, 'homework'],
      [`https://mooc1.chaoxing.com/mooc2/exam-front/paper/list?courseId=${c.courseid}&classId=${c.clazzid}`, 'exam'],
    ]) {
      try {
        const p = await getPage(path);
        const items = parseTaskList(p.html || '', kind);
        for (const it of items) {
          const added = await onItem({
            kind,
            course: c.name,
            title: it.title,
            due: it.due,
            requirement: `${c.name}·${kind === 'homework' ? '作业' : '考试'}「${it.title}」${it.due ? '，截止 ' + it.due : ''}`,
            extId: it.extId,
          });
          if (added) newCount += 1;
        }
      } catch {
        /* 单页失败不拖垮整轮 */
      }
    }
  }
  return { ok: true, status: 'synced', newCount, courses: courses.length, error: '' };
}
