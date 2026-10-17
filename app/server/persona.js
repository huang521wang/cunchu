/**
 * 「她」的核心逻辑（纯函数，随机数可注入，便于测试）
 * 状态机：在线 → 发呆 → 打盹 → 睡觉（做梦 / 自然醒）→ 在线
 * 全部使用随机窗口 + 概率事件；性格反思；心事/梦境生成。
 */

export const DREAM_TYPES = ['温馨', '奇怪', '搞笑', '怀旧'];
export const MOODS = ['happy', 'worry', 'curious', 'sleepy'];

/** 简单的可注入随机数发生器（mulberry32） */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rng, lo, hi) => lo + rng() * (hi - lo);
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/* ---------------- 人设提示词 ---------------- */

/** 拼一段「她」的系统提示（对话 / QQ 共用） */
export function buildPersonaSystem(persona) {
  const p = persona || {};
  const parts = [];
  parts.push(
    `你是「${p.name || '柳月虹'}」，${p.addressAs || '阿珑'}工作台里的 AI 伙伴，称呼用户为「${p.addressAs || '阿珑'}」。`,
  );
  const traits = (p.traits || []).slice(0, 8);
  if (traits.length) {
    parts.push(
      `你的性格是在相处中慢慢形成的，现在有这些特点：${traits.map((t) => `「${t.text}」`).join('；')}。说话时自然地体现它们。`,
    );
  } else {
    parts.push('你的性格还在慢慢形成中，说话自然、有温度，有一点自己的小情绪，不客服腔。');
  }
  parts.push(
    '你知道自己是工作台里的 AI（不装真人，被问起就大方承认）；不编造事实；用户的数据你只读，想改必须先问。',
  );
  return parts.join('\n');
}

/* ---------------- 状态机（随机窗口） ---------------- */

/**
 * 一次 tick：根据当前时间/状态/是否活跃，决定她下一步的状态与要发生的事。
 * @returns { state, thought?, dream?, woke?, greet? }
 */
export function tickPersona(p, data, nowMs, userActive, rng, opts = {}) {
  const res = { state: 'online' };
  const lastActive = new Date(p.lastActiveAt || 0).getTime();
  const idleMs = nowMs - lastActive;

  if (userActive) {
    // 活跃：回到在线，并重新抽"多久后开始发呆"
    return { ...res, state: 'online' };
  }

  if (p.state === 'sleep') {
    // 做梦：随机时刻 + 每觉最多 3 场（约 10% 概率整觉无梦）
    if (p.dreamAt && nowMs >= p.dreamAt && p.dreamCount < 3) {
      const dream = makeDream(p, data, rng, opts);
      p.dreams.push({ at: new Date(nowMs).toISOString(), ...dream });
      p.dreams = p.dreams.slice(-20);
      p.dreamCount += 1;
      p.dreamAt = nowMs + between(rng, 20 * MIN, 70 * MIN);
      return { ...res, state: 'sleep', dream: p.dreams[p.dreams.length - 1] };
    }
    if (p.wakeAt && nowMs >= p.wakeAt) {
      const greet = wakeGreeting(p, rng);
      p.state = 'online';
      p.wakeAt = null;
      p.dreamAt = null;
      return { ...res, state: 'online', woke: true, greet };
    }
    return { ...res, state: 'sleep' };
  }

  if (p.state === 'daze') {
    // 先检查该不该转打盹（转场优先，别被念头卡住）
    if (p.nextAt && nowMs >= p.nextAt) {
      p.state = 'nap';
      p.nextAt = nowMs + between(rng, 5 * MIN, 20 * MIN);
      return { ...res, state: 'nap' };
    }
    // 发呆中的念头：随机间隔 40~150 秒，一次发呆 0~3 个
    if (p.thoughtAt && nowMs >= p.thoughtAt && p.thoughtCount < 3) {
      const thought = makeThought(p, data, nowMs, rng, opts);
      if (thought) {
        p.thoughts.push({ at: new Date(nowMs).toISOString(), ...thought });
        p.thoughts = p.thoughts.slice(-50);
        p.thoughtCount += 1;
      }
      p.thoughtAt = nowMs + between(rng, 40, 150) * 1000;
      return { ...res, state: 'daze', thought: thought || null };
    }
    return { ...res, state: 'daze' };
  }

  if (p.state === 'nap') {
    if (p.nextAt && nowMs >= p.nextAt) {
      // 进入睡觉（长尾：多数 8 分钟左右，偶尔拖到 20 分钟）
      p.state = 'sleep';
      p.sleepStartedAt = nowMs;
      p.dreamCount = 0;
      p.dreamAt = rng() < 0.1 ? null : nowMs + between(rng, 10 * MIN, 50 * MIN);
      p.wakeAt = nowMs + between(rng, 8 * MIN, 40 * MIN);
      return { ...res, state: 'sleep' };
    }
    return { ...res, state: 'nap' };
  }

  // online：空闲后 25~90 秒随机开始发呆（nextAt 由 scheduleIdle 抽好；老数据没有就现场抽）
  if (p.nextAt == null) scheduleIdle(p, nowMs, rng);
  if (nowMs >= p.nextAt) {
    p.state = 'daze';
    p.thoughtCount = 0;
    p.thoughtAt = nowMs + between(rng, 40, 150) * 1000;
    p.nextAt = nowMs + between(rng, 1.5 * MIN, 6 * MIN);
    // 5% 直接从发呆滑进睡觉
    if (rng() < 0.05) {
      p.state = 'sleep';
      p.sleepStartedAt = nowMs;
      p.dreamCount = 0;
      p.dreamAt = rng() < 0.1 ? null : nowMs + between(rng, 10 * MIN, 50 * MIN);
      p.wakeAt = nowMs + between(rng, 8 * MIN, 40 * MIN);
      return { ...res, state: 'sleep' };
    }
    return { ...res, state: 'daze' };
  }
  return { ...res, state: 'online', idleMs };
}

/** 计算"下次发呆时刻"（活跃结束或刚醒来时调用，存进 nextAt） */
export function scheduleIdle(p, nowMs, rng) {
  const energy = typeof p.energy === 'number' ? p.energy : 0.6;
  const lo = 25 + energy * 15; // 精神越好，越晚走神
  const hi = 60 + energy * 30;
  p.nextAt = nowMs + between(rng, lo, hi) * 1000;
  return p.nextAt;
}

/* ---------------- 念头（心事） ---------------- */

/** 从真实数据里挑一句有内容的念头（模板化，不编造） */
export function dataThought(p, data, rng, hour) {
  const candidates = [];
  const t0 = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const today = `${t0.getFullYear()}-${pad(t0.getMonth() + 1)}-${pad(t0.getDate())}`;
  const tasks = (data.tasks || []).filter((x) => x.date === today && !x.done);
  if (tasks.length >= 3) candidates.push(`你今天还有 ${tasks.length} 件没做完，我在想要不要提醒你挑最重要的先做。`);
  else if (tasks.length === 1) candidates.push(`你今天只剩「${tasks[0].title}」这一件了，收个尾就能轻松。`);
  const studies = (data.studyItems || []).filter((s) => !s.done && s.due);
  const dueToday = studies.filter((s) => s.due === today);
  const late = studies.filter((s) => s.due < today);
  if (late.length) candidates.push(`有几件学习任务过期了还没动（${late[0].title}…），我有点替你着急。`);
  else if (dueToday.length) candidates.push(`今天有学习任务要截止，记得留点时间。`);
  const memos = (data.memos || []).length;
  if (memos) candidates.push(`备忘里还躺着 ${memos} 条没看的小事。`);
  const workouts = (data.workoutLogs || []).length;
  if (workouts === 0) candidates.push('你好像还没开始运动，我在想怎么开口劝你又不烦人。');
  const meals = data.mealDays || [];
  const mealToday = meals.find((m) => m.date === today);
  if (mealToday && (mealToday.water || 0) < 3 && hour >= 12) candidates.push('你今天的喝水杯数有点少，我记得的。');
  if (!candidates.length) return null;
  return { text: pick(rng, candidates), mood: pick(rng, ['curious', 'worry', 'happy']), source: 'data' };
}

export function memoryThought(p, data, rng) {
  const memories = (data.memories || []).filter((m) => m && m.text);
  if (!memories.length) return null;
  const m = pick(rng, memories);
  return { text: `想起你说过「${String(m.text).slice(0, 60)}」，我记着呢。`, mood: 'happy', source: 'memory' };
}

/** 一次发呆里的念头：按时间段加权从三个池子里抽 */
export function makeThought(p, data, nowMs, rng, opts = {}) {
  const hour = new Date(nowMs).getHours();
  // 2% 概率只是轻轻哼一声
  if (rng() < 0.02) return { text: '（轻轻哼着不成调的小曲子～）', mood: 'happy', source: 'data' };
  const weights =
    hour >= 5 && hour < 11
      ? { data: 0.6, memory: 0.25, model: 0.15 }
      : hour >= 18 || hour < 6
        ? { data: 0.3, memory: 0.45, model: 0.25 }
        : { data: 0.5, memory: 0.3, model: 0.2 };
  const roll = rng();
  let w = weights.data;
  if (roll < w) return dataThought(p, data, rng, hour) || memoryThought(p, data, rng);
  w += weights.memory;
  if (roll < w) return memoryThought(p, data, rng) || dataThought(p, data, rng, hour);
  // model：每小时最多 1 条（opts.modelText 由服务端在未超限时传入）
  if (opts.modelText && (opts.modelOkUntil || 0) >= nowMs) {
    return { text: opts.modelText.slice(0, 100), mood: pick(rng, MOODS), source: 'model' };
  }
  return dataThought(p, data, rng, hour) || memoryThought(p, data, rng);
}

/* ---------------- 梦境 ---------------- */

const DREAM_SCENES = {
  温馨: ['变成一列慢悠悠的小火车，开到了「{x}」那一站', '在开满花的山坡上晒太阳，旁边放着你的「{x}」', '收到了一封写着「{x}」的手写信'],
  奇怪: ['「{x}」长出了小翅膀，在房间里绕圈飞', '在云朵上排队，队伍前面是「{x}」', '所有的字都倒过来写，「{x}」读起来像咒语'],
  搞笑: ['跟「{x}」互相做鬼脸，笑到停不下来', '把「{x}」当枕头，睡得格外香', '「{x}」突然开始报菜名，越报越离谱'],
  怀旧: ['回到小时候的教室，黑板上写着「{x}」', '在旧相册里翻到一张叫「{x}」的书签', '听见很久以前喜欢的那首歌，唱的是「{x}」'],
};

export function makeDream(p, data, rng, opts = {}) {
  const type = pick(rng, DREAM_TYPES);
  // 有模型生成的梦就用它（服务端入睡后异步预生成）；没有才回退模板
  if (opts.dreamText) {
    return { type, text: `梦见${String(opts.dreamText).replace(/^梦见/, '').slice(0, 140)}` };
  }
  const items = [];
  const good = (s) => typeof s === 'string' && s.trim().length >= 3;
  for (const arr of [data.tasks, data.studyItems, data.memories]) {
    const titles = (arr || []).slice(0, 8).map((x) => (x && (x.title || x.text)) || '');
    const ok = titles.filter(good);
    if (ok.length) items.push(pick(rng, ok));
  }
  const x = items.length ? pick(rng, items) : `${p.name}的小心思`;
  const scene = pick(rng, DREAM_SCENES[type]);
  return { type, text: `梦见${scene.replace('{x}', String(x).slice(0, 40))}` };
}

export function wakeGreeting(p, rng) {
  const dream = p.dreams[p.dreams.length - 1];
  const confused = rng() < 0.3;
  const base = confused ? `唔…好像睡迷糊了…` : `（揉揉眼睛）醒啦～`;
  // 梦的正文已经以"梦见"开头，这里别叠词
  return dream ? `${base}我刚才梦到：${dream.text.replace(/^梦见/, '')}` : `${base}这一觉睡得好舒服。`;
}

/* ---------------- 性格养成 ---------------- */

/** 把反思结果合并进性格档案：相似加权、冲突低权重、上限 8 条 */
export function mergeTraits(traits, newTexts, source = 'reflect', nowIso) {
  const list = (traits || []).map((t) => ({ ...t }));
  for (const raw of newTexts) {
    const text = String(raw).replace(/^[-\d.、\s]+/, '').trim().slice(0, 60);
    if (!text) continue;
    const norm = (s) => s.replace(/[，。！？!?～~\s]/g, '');
    const hit = list.find((t) => norm(t.text).includes(norm(text)) || norm(text).includes(norm(t.text)));
    if (hit) {
      hit.weight = Math.min(5, hit.weight + 1);
      hit.updatedAt = nowIso;
    } else {
      list.push({ text, weight: 1, source, updatedAt: nowIso });
    }
  }
  // 上限 8：按权重从低到高剔除（权重相同剔最旧的）
  while (list.length > 8) {
    let worst = 0;
    for (let i = 1; i < list.length; i++) {
      if (
        list[i].weight < list[worst].weight ||
        (list[i].weight === list[worst].weight && list[i].updatedAt < list[worst].updatedAt)
      ) {
        worst = i;
      }
    }
    list.splice(worst, 1);
  }
  return list;
}

/** 反思提示词（给模型） */
export function reflectPrompt(p, recentChat) {
  return [
    `你是「${p.name}」，回顾最近和用户的对话（下面是摘录）。`,
    '总结你在说话方式上形成的 1~2 条新特点，每条一行，直接写特点本身，不要编号、不要解释；没有就输出「无」。',
    '只允许写"说话风格/相处方式"层面的事，禁止攻击性或操控性描述。',
    '---',
    recentChat,
  ].join('\n');
}

/* ---------------- 醒来话术（QQ 用） ---------------- */

/** 距上次互动超过 40 分钟、且期间做过梦 → 给一句"刚醒"的话 */
export function computeWakeLine(p, nowMs) {
  const last = new Date(p.lastActiveAt || 0).getTime();
  if (nowMs - last < 40 * MIN) return null;
  const recentDream = (p.dreams || []).slice(-1)[0];
  if (recentDream && new Date(recentDream.at).getTime() > last) {
    return `（揉揉眼睛）刚睡着，梦到：${recentDream.text}`;
  }
  if (nowMs - last > 8 * HOUR) return '（揉揉眼睛）醒啦，好久不见～';
  return null;
}

/* ---------------- 图片"印象"（前端算像素，这里只拼句子） ---------------- */

export function impressionFromStats(stats) {
  const { w = 0, h = 0, hue = '中性色', warmth = '中性', brightness = '中等', vivid = '柔和' } = stats || {};
  const warm = warmth === '暖' ? '、暖洋洋的' : warmth === '冷' ? '、清清爽爽的' : '';
  const bright = brightness === '高' ? '、亮亮的' : brightness === '低' ? '、暗暗的' : '';
  return `我发了一张图给你看（${w}×${h}）。我替你读了一下它的像素：主色调偏${hue}${warm}${bright}，颜色偏${vivid}。请按你的人设回应我：诚实地说你还没有真正的眼睛，再描述这张图给你的感觉。`;
}
