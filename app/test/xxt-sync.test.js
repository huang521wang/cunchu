import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCourseList, parseTaskList, syncXxt } from '../server/xxtsync.js';

/* ---------- 解析器（用代表性页面结构做 fixture） ---------- */

test('解析课程列表：courseid+clazzid 成对提取、去重、带课程名', () => {
  const html = `
    <a href="https://mooc1.chaoxing.com/course-ans/coursevisit?courseid=123&classid=456&uid=7" title="高等数学">进课程</a>
    <a href="/mycourse/coursestudy?courseid=123&clazzid=999">另一班</a>
    <a href="https://mooc2-ans.chaoxing.com/mooc2-ans/course/studycourse?courseId=888&classId=77&uuid=x"><span>毛概</span></a>
    <a href="courseid=abc&clazzid=1">非法数字跳过</a>
  `;
  const cs = parseCourseList(html);
  assert.ok(cs.some((c) => c.courseid === '123' && (c.clazzid === '456' || c.clazzid === '999')));
  assert.ok(cs.some((c) => c.courseid === '888'));
  assert.ok(!cs.some((c) => c.courseid === 'abc'));
});

test('解析作业列表：标题/截止时间/稳定 id；无时间也出条目', () => {
  const html = `
    <li class="bottom"><a href="work/detail?id=7788">
      <p class="coltitle ellipsis2">第三章课后习题</p>
      <span>定时间：2026-10-30 23:59</span>
    </a></li>
    <li><a href="work/detail?id=9911">
      <p class="coltitle">曲线拟合实训</p>
    </a></li>
    <li><span>没有标题块的行跳过</span></li>
  `;
  const rows = parseTaskList(html, 'homework');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, '第三章课后习题');
  assert.equal(rows[0].due, '2026-10-30');
  assert.equal(rows[0].extId, 'homework:7788');
  assert.equal(rows[1].title, '曲线拟合实训');
  assert.equal(rows[1].due, '');
});

/* ---------- 同步引擎（注入假 fetch，验证流程与熔断） ---------- */

function fakeServer(routes) {
  return async (url) => {
    for (const [rx, r] of routes) {
      if (rx.test(String(url))) {
        return {
          ok: r.status >= 200 && r.status < 300 && r.status < 400,
          status: r.status,
          headers: { get: (k) => (k === 'location' ? r.location || '' : '') },
          text: async () => r.body || '',
        };
      }
    }
    return { ok: false, status: 404, headers: { get: () => '' }, text: async () => '' };
  };
}

test('同步引擎：课程→作业列表→onItem 上报（带去重 ID）', async () => {
  const items = [];
  const r = await syncXxt({
    cookie: 'UID=7; fid=x',
    fetchImpl: fakeServer([
      [/i\.chaoxing\.com\/base/, { status: 200, body: '<a href="x?courseid=1&clazzid=2" title="高数">' }],
      [/mooc2\/work\/list/, { status: 200, body: '<li><p class="coltitle">作业A</p><span>截止 10月30日</span><a id="aa1"></a></li>' }],
      [/exam-front\/paper\/list/, { status: 200, body: '<li><p class="coltitle">期中</p></li>' }],
    ]),
    onItem: async (it) => {
      items.push(it);
      return true;
    },
  });
  assert.equal(r.ok, true);
  assert.equal(r.status, 'synced');
  assert.equal(r.courses, 1);
  assert.equal(items.length, 2);
  assert.equal(items[0].course, '高数');
  assert.equal(items[0].due, '2026-10-30');
  assert.ok(items[0].extId);
});

test('同步引擎：302 到 passport = 登录失效熔断（need_login，不再拉课程）', async () => {
  let called = 0;
  const r = await syncXxt({
    cookie: 'stale',
    fetchImpl: async () => {
      called += 1;
      return { ok: false, status: 302, headers: { get: () => 'https://passport2.chaoxing.com/login' }, text: async () => '' };
    },
    onItem: async () => true,
  });
  assert.equal(r.status, 'need_login');
  assert.equal(r.ok, false);
  assert.equal(called, 1, '熔断后不再请求后续页面');
});

test('同步引擎：首页出现登录墙文案也判 need_login', async () => {
  const r = await syncXxt({
    cookie: 'x',
    fetchImpl: fakeServer([[/i\.chaoxing/, { status: 200, body: '请先扫码登录' }]]),
    onItem: async () => true,
  });
  assert.equal(r.status, 'need_login');
});

test('同步引擎：网络异常只 error 不抛', async () => {
  const r = await syncXxt({
    cookie: 'x',
    fetchImpl: async () => {
      throw new Error('网络挂了');
    },
    onItem: async () => true,
  });
  assert.equal(r.ok, false);
  assert.equal(r.status, 'error');
});

test('同步引擎：注入浏览器 loadPage（JS 渲染页面）能拉到课程与作业', async () => {
  const pages = [];
  const items = [];
  const loadPage = async (url) => {
    pages.push(url);
    if (/i\.chaoxing/.test(url)) {
      return {
        html: '<div class="card-list"><a href="https://mooc2-ans.chaoxing.com/mooc2-ans/course/studycourse?courseId=501&classId=601&uid=9" title="形势与政策"></a></div>',
        finalUrl: url,
        status: 200,
      };
    }
    if (/work\/list/.test(url)) {
      return { html: '<li><a id="w9527"><p class="coltitle">第一章讨论帖</p><span>截止时间：11月3日 22:00</span></a></li>', finalUrl: url, status: 200 };
    }
    return { html: '', finalUrl: url, status: 200 };
  };
  const r = await syncXxt({ cookie: 'x', loadPage, onItem: async (it) => { items.push(it); return true; } });
  assert.equal(r.ok, true);
  assert.equal(r.courses, 1);
  assert.equal(items.length, 1);
  assert.equal(items[0].course, '形势与政策');
  assert.equal(items[0].title, '第一章讨论帖');
  assert.equal(items[0].due, '2026-11-03');
  assert.ok(items[0].extId.includes('9527'));
  assert.ok(pages.some((p) => /courseId=501/.test(p)));
});
