import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePortalLessons, fetchPortalSchedule, fetchPortalNoticeFlag, diagnoseXxtConnection, lessonsOnDay, localDateStr } from '../server/xxtportal.js';

// 真实形状的门户响应（截自 getMyLessons）
function portalJson() {
  return {
    result: 1,
    data: {
      curriculum: { currentWeek: 10, schoolYear: '2026', semester: 1 },
      lessonArray: [
        { wholeDay: '2026-11-05', name: '化学', teacherName: '庞小莉', location: '西4教617基础化学实训室', beginNumber: 1, length: 3, dayOfWeek: 4 },
        { wholeDay: '2026-11-05', name: '摄影测量基础', teacherName: '王强', location: '西4教321', beginNumber: 5, length: 2, dayOfWeek: 4 },
        { wholeDay: '2026-11-03', name: '森林调查技术', beginNumber: 3, length: 2, dayOfWeek: 2, location: '西4教511' },
        { wholeDay: '坏日期忽略', name: '乱码课', beginNumber: 1, length: 1 }, // 防呆：非法整日跳过
        { wholeDay: '2026-11-05', name: '', beginNumber: 9, length: 1 }, // 防呆：无课程名跳过
      ],
    },
  };
}

test('门户课表解析：按天分组、节次排序、脏条目跳过、周次学期提取', () => {
  const s = parsePortalLessons(portalJson());
  assert.equal(s.ok, true);
  assert.equal(s.currentWeek, 10);
  assert.match(s.schoolYear, /2026 第1学期/);
  const day = lessonsOnDay(s, '2026-11-05');
  assert.equal(day.length, 2, '11-05 两节有效课');
  assert.equal(day[0].name, '化学', '按 begin 排序');
  assert.equal(day[1].location, '西4教321');
  assert.deepEqual(lessonsOnDay(s, '2026-11-04'), [], '没课的天返回空数组');
  assert.deepEqual(lessonsOnDay(s, '坏日期忽略'), [], '非法日期的条目解析阶段就被滤掉');
});

test('门户课表拉取：注入假 fetch 走通；登录页 HTML=need_login', async () => {
  const fake = async (url, opts) => ({
    ok: true,
    status: 200,
    url,
    headers: { get: (k) => (k === 'content-type' ? 'application/json' : '') },
    text: async () => JSON.stringify(portalJson()),
  });
  const r = await fetchPortalSchedule({ cookie: 'UID=1', fetchImpl: fake });
  assert.equal(r.ok, true);
  assert.equal(r.schedule.currentWeek, 10);
  assert.ok(r.schedule.updatedAt > 0);

  const loginHtml = async () => ({ ok: true, status: 200, url: 'https://passport2.chaoxing.com/login', headers: { get: () => 'text/html' }, text: async () => '<html>扫码登录</html>' });
  const r2 = await fetchPortalSchedule({ cookie: 'x', fetchImpl: loginHtml });
  assert.equal(r2.status, 'need_login');

  const boom = async () => { throw new Error('网不通'); };
  const r3 = await fetchPortalSchedule({ cookie: 'x', fetchImpl: boom });
  assert.equal(r3.ok, false);
  assert.equal(r3.status, 'error');
});

test('门户公告计数：hasNotice 反映 msg 布尔；失败不抛', async () => {
  const hasOne = async () => ({ ok: true, status: 200, url: '', headers: { get: () => 'application/json' }, json: async () => ({ status: true, msg: true }) });
  assert.equal((await fetchPortalNoticeFlag({ cookie: 'x', fetchImpl: hasOne })).hasNotice, true);
  const none = async () => ({ ok: true, status: 200, url: '', headers: { get: () => 'application/json' }, json: async () => ({ status: true, msg: false }) });
  assert.equal((await fetchPortalNoticeFlag({ cookie: 'x', fetchImpl: none })).hasNotice, false);
  const bad = async () => ({ ok: false, status: 500, headers: { get: () => '' }, json: async () => ({}) });
  assert.equal((await fetchPortalNoticeFlag({ cookie: 'x', fetchImpl: bad })).ok, false);
});

test('localDateStr 出 YYYY-MM-DD', () => {
  assert.match(localDateStr(new Date(2026, 10, 5)), /^2026-11-05$/);
});

test('机构白名单：只认广西生态工程(1882)——别校整份拒收、混入条目逐条丢', () => {
  const foreign = portalJson();
  foreign.data.curriculum.fid = 9999; // 整份是别校的教务
  const r1 = parsePortalLessons(foreign);
  assert.equal(r1.ok, false, '别校机构整份拒收');
  assert.match(r1.error, /只认 1882/);

  const mixed = portalJson();
  mixed.data.lessonArray[0].fid = 9999; // 混进来一条别校的课
  const r2 = parsePortalLessons(mixed);
  assert.equal(r2.ok, true);
  assert.equal(r2.skippedForeign, 1, '别校条目被点名丢弃');
  const thursday = lessonsOnDay(r2, '2026-11-05');
  assert.equal(thursday.length, 1, '周四只剩摄影测量（化学那条是"别校"的）');
  assert.equal(thursday[0].name, '摄影测量基础');
  assert.equal(r2.schoolFid, '1882');
  assert.equal(r2.schoolName, '广西生态工程职业技术学院');
});

test('机构白名单走拉取链路：别校响应 → fetchPortalSchedule 报 foreign_school，不给落库机会', async () => {
  const j = portalJson();
  j.data.curriculum.fid = 9999;
  const fake = async () => ({ ok: true, status: 200, url: 'https://kb.chaoxing.com/pc/curriculum/getMyLessons', headers: { get: () => 'application/json' }, text: async () => JSON.stringify(j) });
  const r = await fetchPortalSchedule({ cookie: 'UID=1', fetchImpl: fake });
  assert.equal(r.ok, false);
  assert.equal(r.status, 'foreign_school');
  assert.equal(r.schedule, undefined, '别校数据绝不进 schedule');
});

test('v1.78 连接容错重试：校园网首包 fetch failed 自动重试一次后恢复正常', async () => {
  let calls = 0;
  const flaky = async (url) => {
    calls += 1;
    if (calls === 1) throw new Error('fetch failed');
    return {
      ok: true,
      status: 200,
      url,
      headers: { get: (k) => (k === 'content-type' ? 'application/json' : '') },
      text: async () => JSON.stringify(portalJson()),
    };
  };
  const r = await fetchPortalSchedule({ cookie: 'UID=1', fetchImpl: flaky, retries: 1 });
  assert.equal(r.ok, true);
  assert.equal(calls, 2, '网络瞬断应自动重试一次');
});

test('v1.78 学习通连接体检 diagnoseXxtConnection：断连 / 双通道健康 / 登录过期三类状态准确判定', async () => {
  const d0 = await diagnoseXxtConnection({ cookie: '' });
  assert.equal(d0.overall, 'disconnected');

  const okFetch = async (url) => {
    if (String(url).includes('kb.chaoxing.com')) {
      return {
        ok: true,
        status: 200,
        url,
        headers: { get: (k) => (k === 'content-type' ? 'application/json' : '') },
        text: async () => JSON.stringify(portalJson()),
      };
    }
    return {
      ok: true,
      status: 200,
      url,
      headers: { get: () => 'text/html' },
      text: async () => '<a href="/course?courseid=123&clazzid=456">测试课</a>',
    };
  };
  const d1 = await diagnoseXxtConnection({ cookie: 'UID=12345; fid=1882', fetchImpl: okFetch });
  assert.equal(d1.ok, true);
  assert.equal(d1.overall, 'healthy');
  assert.equal(d1.checks.length, 3);

  const expiredFetch = async (url) => {
    if (String(url).includes('kb.chaoxing.com')) {
      return {
        ok: true,
        status: 200,
        url: 'https://passport2.chaoxing.com/login',
        headers: { get: () => 'text/html' },
        text: async () => '<html>扫码登录</html>',
      };
    }
    return {
      ok: false,
      status: 302,
      url,
      headers: { get: (k) => (k === 'location' ? 'https://passport2.chaoxing.com/login' : '') },
      text: async () => '',
    };
  };
  const d2 = await diagnoseXxtConnection({ cookie: 'UID=12345; fid=1882', fetchImpl: expiredFetch });
  assert.equal(d2.ok, false);
  assert.equal(d2.overall, 'need_login');
  assert.match(d2.verdict, /过期/);
});
