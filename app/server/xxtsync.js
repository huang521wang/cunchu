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
export async function syncXxt({ cookie, fetchImpl = fetch, onItem, maxCourses = 20, base = 'https://i.chaoxing.com' }) {
  const call = async (url) =>
    fetchImpl(url, {
      headers: { Cookie: cookie || '', 'User-Agent': UA, Referer: base + '/' },
      redirect: 'manual',
      signal: AbortSignal.timeout(25000),
    });

  let res;
  try {
    res = await call(`${base}/base`);
  } catch (e) {
    return { ok: false, status: 'error', newCount: 0, courses: 0, error: '网络不通：' + ((e && e.message) || e) };
  }
  // 未登录：302 去 passport / 或直接 4xx
  const loc = res.headers.get('location') || '';
  if (res.status >= 300 && res.status < 400) {
    return {
      ok: false,
      status: /passport|login/i.test(loc) ? 'need_login' : 'error',
      newCount: 0,
      courses: 0,
      error: /passport|login/i.test(loc) ? '登录态失效，需要重新扫码/登录' : '首页跳转异常',
    };
  }
  if (!res.ok) {
    return { ok: false, status: res.status === 403 ? 'need_login' : 'error', newCount: 0, courses: 0, error: `HTTP ${res.status}` };
  }
  const homeHtml = await res.text();
  if (/扫码登录|请登录/.test(homeHtml) && !/courseid=/i.test(homeHtml)) {
    return { ok: false, status: 'need_login', newCount: 0, courses: 0, error: '页面要求重新登录' };
  }

  const courses = parseCourseList(homeHtml).slice(0, maxCourses);
  let newCount = 0;
  for (const c of courses) {
    await sleep(jitter()); // 低频 + 抖动：不轰炸接口
    for (const [path, kind] of [
      [`https://mooc1.chaoxing.com/mooc2/work/list?courseId=${c.courseid}&classId=${c.clazzid}&cpi=0`, 'homework'],
      [`https://mooc1.chaoxing.com/mooc2/exam-front/paper/list?courseId=${c.courseid}&classId=${c.clazzid}`, 'exam'],
    ]) {
      try {
        const r = await call(path);
        if (!r.ok) continue;
        const items = parseTaskList(await r.text(), kind);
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
