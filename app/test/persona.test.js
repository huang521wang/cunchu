import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeRng,
  buildPersonaSystem,
  tickPersona,
  scheduleIdle,
  makeThought,
  makeDream,
  mergeTraits,
  computeWakeLine,
  impressionFromStats,
  wakeGreeting,
} from '../server/persona.js';

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();

function basePersona(over = {}) {
  return {
    name: '柳月虹',
    addressAs: '阿珑',
    freedom: 'free',
    traits: [],
    thoughts: [],
    dreams: [],
    lastActiveAt: iso(now - 10 * 60 * 1000),
    energy: 0.6,
    chatsSinceReflect: 0,
    state: 'online',
    nextAt: now - 1000, // 已到"该发呆"的时间，方便测试推进
    ...over,
  };
}

test('人设提示词：名字/称呼/性格/底线都在', () => {
  const s = buildPersonaSystem(basePersona());
  assert.ok(s.includes('柳月虹'));
  assert.ok(s.includes('阿珑'));
  assert.ok(s.includes('不装真人'));
  assert.ok(s.includes('想改必须先问'));
  const withTraits = buildPersonaSystem(basePersona({ traits: [{ text: '喜欢用比喻', weight: 2 }] }));
  assert.ok(withTraits.includes('喜欢用比喻'));
});

test('状态机：在线→发呆→打盹→睡觉（随机窗口内推进）', () => {
  const rng = makeRng(42);
  const p = basePersona({ state: 'online', nextAt: now - 1 });
  const r1 = tickPersona(p, {}, now, false, rng);
  assert.equal(r1.state, 'daze');
  assert.ok(p.state === 'daze');
  assert.ok(p.nextAt > now && p.nextAt <= now + 6 * 60 * 1000, '打盹窗口 1.5~6 分钟内');

  // 推进到 nextAt 之后 → nap
  const r2 = tickPersona(p, {}, p.nextAt + 1, false, rng);
  assert.equal(r2.state, 'nap');
  // 推进 → sleep
  const r3 = tickPersona(p, {}, p.nextAt + 1, false, rng);
  assert.equal(r3.state, 'sleep');
  assert.ok(p.wakeAt > p.sleepStartedAt);
});

test('活跃时永远回到在线', () => {
  const rng = makeRng(7);
  const p = basePersona({ state: 'sleep', nextAt: 0 });
  const r = tickPersona(p, {}, now, true, rng);
  assert.equal(r.state, 'online');
});

test('做梦：睡够 dreamAt 出梦、每觉最多 3 场、醒来有问候', () => {
  const rng = makeRng(1234);
  const p = basePersona({
    state: 'sleep',
    sleepStartedAt: now - 30 * 60 * 1000,
    dreamAt: now - 1,
    dreamCount: 0,
    wakeAt: now + 60 * 60 * 1000,
  });
  const r = tickPersona(p, {}, now, false, rng);
  assert.equal(r.state, 'sleep');
  assert.ok(r.dream, '该做梦了');
  assert.ok(['温馨', '奇怪', '搞笑', '怀旧'].includes(r.dream.type));
  assert.equal(p.dreams.length, 1);
  assert.ok(r.dream.text.startsWith('梦见'));

  // 梦满 3 场后不再生成
  const p2 = basePersona({ state: 'sleep', dreamAt: now - 1, dreamCount: 3, wakeAt: now + 60 * 60 * 1000 });
  const r2 = tickPersona(p2, {}, now, false, rng);
  assert.equal(r2.dream, undefined);

  // 到点自然醒 → 问候里带最近一场梦
  const p3 = basePersona({ state: 'sleep', dreamAt: null, wakeAt: now - 1 });
  p3.dreams = [{ at: iso(now - 1000), text: '梦见云朵排队', type: '奇怪' }];
  const r3 = tickPersona(p3, {}, now, false, rng);
  assert.equal(r3.state, 'online');
  assert.ok(r3.greet.includes('云朵排队'));
});

test('发呆念头：0~3 个、按来源出、2% 哼歌（种子下可复现）', () => {
  const rng = makeRng(99);
  const data = {
    tasks: [
      { title: '写周报', date: iso(now).slice(0, 10), done: false },
      { title: '回邮件', date: iso(now).slice(0, 10), done: false },
      { title: '整理笔记', date: iso(now).slice(0, 10), done: false },
    ],
    studyItems: [],
    memos: [],
    memories: [{ text: '我周末不接工作电话', branch: 'preference' }],
    workoutLogs: [],
    mealDays: [],
  };
  const p = basePersona({ state: 'daze', thoughtAt: now - 1, thoughtCount: 0, nextAt: now + 60 * 60 * 1000 });
  const r = tickPersona(p, data, now, false, rng);
  assert.equal(r.state, 'daze');
  if (r.thought) {
    assert.ok(['data', 'memory', 'model'].includes(r.thought.source));
    assert.equal(p.thoughts.length, 1);
    assert.equal(p.thoughts[0].text, r.thought.text);
  }
  assert.ok(p.thoughtAt > now && p.thoughtAt <= now + 150 * 1000, '下一个念头间隔 40~150 秒');
});

test('性格合并：相似加权、冲突新条、上限 8 条', () => {
  const t = [{ text: '喜欢用比喻', weight: 2, source: 'reflect', updatedAt: iso(now - 5) }];
  const merged = mergeTraits(t, ['喜欢用比喻～', '说话句尾爱带语气词'], 'reflect', iso(now));
  assert.equal(merged.length, 2);
  assert.equal(merged[0].weight, 3, '相似的那条应加权');
  const many = mergeTraits(
    Array.from({ length: 8 }, (_, i) => ({ text: `特点${i}`, weight: 1, source: 'reflect', updatedAt: iso(now - i) })),
    ['新特点'],
    'reflect',
    iso(now),
  );
  assert.equal(many.length, 8, '上限 8 条');
});

test('醒来话术：40 分钟内不说话；做过梦就带梦；隔 8 小时问候', () => {
  const p1 = basePersona({ lastActiveAt: iso(now - 10 * 60 * 1000) });
  assert.equal(computeWakeLine(p1, now), null);
  const p2 = basePersona({ lastActiveAt: iso(now - 60 * 60 * 1000), dreams: [{ at: iso(now - 30 * 60 * 1000), text: '梦见小火车' }] });
  assert.ok(computeWakeLine(p2, now).includes('梦见小火车'));
  const p3 = basePersona({ lastActiveAt: iso(now - 10 * 60 * 60 * 1000), dreams: [] });
  assert.ok(computeWakeLine(p3, now).includes('好久不见'));
});

test('图片印象句：包含像素统计与诚实要求', () => {
  const s = impressionFromStats({ w: 800, h: 600, hue: '粉', warmth: '暖', brightness: '高', vivid: '鲜艳' });
  assert.ok(s.includes('800×600'));
  assert.ok(s.includes('粉'));
  assert.ok(s.includes('暖洋洋'));
  assert.ok(s.includes('还没有真正的眼睛'));
});

test('scheduleIdle：困的时候更早发呆（种子对比）', () => {
  const r1 = makeRng(5);
  const a = scheduleIdle({ energy: 0.9 }, now, r1) - now;
  const r2 = makeRng(5);
  const b = scheduleIdle({ energy: 0.1 }, now, r2) - now;
  assert.ok(b < a, '低能量应该更快进入发呆');
});
