/**
 * 工作台 × QQ 官方机器人 连接程序
 *
 * 走腾讯官方的 QQ 机器人开放平台（bot.q.qq.com）：
 *   - 出站 WebSocket 连官方网关，收 @机器人 的消息（或单聊消息）
 *   - 通过官方 REST 接口回复
 * 机器人只回答"你自己问它"的内容（今日简报、任务、作业），
 * 读不到你的私人聊天——官方也不给这个能力。
 *
 * 配置：同目录 config.json（从 config.example.json 复制填写），
 * 或者用环境变量 QQ_BOT_APPID / QQ_BOT_TOKEN。
 * 校验配置：node bridge.mjs --check
 *
 * 说明：协议按官方文档实现（网关 op 1/2/10/11 + 消息事件），
 * 第一次真机连接需要拿真实 AppID/Token 一起联调。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* ---------------- 配置 ---------------- */

export function loadConfig(dir = __dirname) {
  let fileCfg = {};
  const file = path.join(dir, 'config.json');
  if (fs.existsSync(file)) {
    try {
      fileCfg = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new Error(`config.json 不是合法的 JSON：${file}`);
    }
  }
  const cfg = {
    appId: process.env.QQ_BOT_APPID || fileCfg.appId || '',
    secret: process.env.QQ_BOT_SECRET || fileCfg.secret || '',
    token: process.env.QQ_BOT_TOKEN || fileCfg.token || '',
    sandbox: fileCfg.sandbox === true,
    workbench: fileCfg.workbench || 'http://127.0.0.1:8787',
    intents: typeof fileCfg.intents === 'number' ? fileCfg.intents : undefined,
  };
  const problems = validateConfig(cfg);
  return { cfg, problems };
}

export function validateConfig(cfg) {
  const problems = [];
  if (!cfg.appId || !/^\d{5,12}$/.test(String(cfg.appId))) {
    problems.push('appId 缺失或格式不对（应该是申请机器人时拿到的数字 AppID）');
  }
  if (!cfg.secret && !cfg.token) {
    problems.push('secret（AppSecret，推荐）和 token 至少要填一个（在机器人后台「开发设置」里）');
  } else if (cfg.secret && String(cfg.secret).length < 10) {
    problems.push('secret 太短，检查一下是否复制完整');
  } else if (!cfg.secret && String(cfg.token).length < 10) {
    problems.push('token 太短，检查一下是否复制完整');
  }
  return problems;
}

/* ---------------- 机器人问答逻辑（纯函数，方便测试） ---------------- */

export const HELP_TEXT = [
  '你好呀，我是工作台的小助手 🌸 可以这样问我：',
  '· 今天 / 日报 → 今天要做什么（任务 + 作业截止）',
  '· 明天 → 明天截止的作业',
  '· 作业 / 学习 → 还没做完的学习任务',
  '· 任务 / 待办 → 今天还没完成的任务',
].join('\n');

const pad = (n) => String(n).padStart(2, '0');
const ds = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDay = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return ds(d);
};

function kindLabel(s) {
  return `${s.title}${s.course ? `（${s.course}）` : ''}${s.due ? ` · 截止 ${s.due.slice(5).replace('-', '/')}` : ''}`;
}

/** 把用户发来的话变成回复文本；data 来自工作台本机接口 */
export function answerFor(text, data) {
  const t = String(text || '')
    .replace(/<@!?\d+>/g, '') // 去掉 @机器人 的标记
    .trim();

  if (!t) return HELP_TEXT;

  const withDue = (arr) =>
    arr
      .filter((s) => !s.done)
      .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
  const tomorrow = addDay(1);

  if (/^(今天|日报|今日|简报)/.test(t)) {
    return data.briefing || '（今天的简报还没生成出来）';
  }
  if (/^(明天|明日)/.test(t)) {
    const items = withDue(data.studyItems || []).filter((s) => s.due === tomorrow);
    if (!items.length) return '明天没有截止的作业，轻松一点 🌸';
    return ['📚 明天截止：', ...items.map((s) => `· ${s.title}${s.course ? `（${s.course}）` : ''}`)].join('\n');
  }
  if (/^(作业|学习)/.test(t)) {
    const items = withDue(data.studyItems || []);
    if (!items.length) return '学习任务都清完啦 🎉';
    return [`📚 还有 ${items.length} 条学习任务：`, ...items.slice(0, 15).map((s) => `· ${kindLabel(s)}`)].join('\n');
  }
  if (/^(任务|待办)/.test(t)) {
    const t0 = ds(new Date());
    const items = (data.tasks || []).filter((x) => x.date === t0 && !x.done);
    if (!items.length) return '今天没有待办任务，享受一天吧 🌸';
    return [`📋 今天的任务（${items.length} 条）：`, ...items.slice(0, 15).map((x) => `· ${x.title}`)].join('\n');
  }
  return HELP_TEXT;
}

const MAX_LEN = 900;
export function clip(text) {
  return text.length <= MAX_LEN ? text : `${text.slice(0, MAX_LEN - 20)}\n…（太长啦，去工作台看完整版）`;
}

/* ---------------- 官方网关客户端 ---------------- */

export const INTENTS = {
  GROUP_AT_MESSAGE_CREATE: 1 << 25, // 群里 @机器人
  C2C_MESSAGE_CREATE: 1 << 26, // 单聊
  PUBLIC_GUILD_MESSAGES: 1 << 30, // 频道里 @机器人
  DIRECT_MESSAGE: 1 << 12, // 频道私信
};

export function apiBase(cfg) {
  return cfg.sandbox ? 'https://sandbox.api.sgroup.qq.com' : 'https://api.sgroup.qq.com';
}

/** 鉴权头：新版 AppID+Secret 换 access_token（QQBot xxx）；旧版直接用 Token（Bot appid.token） */
let cachedToken = { value: '', exp: 0 };
export async function authValue(cfg) {
  if (cfg.secret) {
    if (cachedToken.value && Date.now() < cachedToken.exp) return `QQBot ${cachedToken.value}`;
    const res = await fetch('https://bots.qq.com/app/getAppAccessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appId: String(cfg.appId), clientSecret: cfg.secret }),
    });
    if (!res.ok) throw new Error(`取 access_token 失败 HTTP ${res.status}：${(await res.text()).slice(0, 150)}`);
    const j = await res.json();
    if (!j.access_token) throw new Error(`取 access_token 失败：${JSON.stringify(j).slice(0, 150)}`);
    cachedToken = {
      value: j.access_token,
      exp: Date.now() + (Number(j.expires_in || 7200) - 60) * 1000,
    };
    return `QQBot ${cachedToken.value}`;
  }
  return `Bot ${cfg.appId}.${cfg.token}`;
}

/** 从网关事件里取出（会话类型、会话 id、消息文本、消息 id） */
export function parseEvent(type, d) {
  if (type === 'GROUP_AT_MESSAGE_CREATE') {
    return { kind: 'group', target: d.group_openid, text: d.content, msgId: d.id };
  }
  if (type === 'C2C_MESSAGE_CREATE') {
    return { kind: 'c2c', target: d.author?.user_openid, text: d.content, msgId: d.id };
  }
  if (type === 'AT_MESSAGE_CREATE') {
    return { kind: 'channel', target: d.channel_id, text: d.content, msgId: d.id };
  }
  if (type === 'DIRECT_MESSAGE_CREATE') {
    return { kind: 'dms', target: d.guild_id, text: d.content, msgId: d.id };
  }
  return null;
}

export function replyPath(e, msgSeq) {
  if (e.kind === 'group') return `/v2/groups/${e.target}/messages`;
  if (e.kind === 'c2c') return `/v2/users/${e.target}/messages`;
  if (e.kind === 'channel') return `/channels/${e.target}/messages`;
  return `/dms/${e.target}/messages`;
}

/** 工作台本机数据 + 简报（供回答用） */
export async function loadWorkbench(cfg) {
  const base = cfg.workbench.replace(/\/$/, '');
  const [all, briefing] = await Promise.all([
    fetch(`${base}/api/all`).then((r) => r.json()),
    fetch(`${base}/api/briefing`).then((r) => r.json()),
  ]);
  return { ...all.data, briefing: briefing.text };
}

async function sendReply(cfg, e, content, msgSeq) {
  const res = await fetch(apiBase(cfg) + replyPath(e, msgSeq), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: await authValue(cfg) },
    body: JSON.stringify({ content, msg_type: 0, msg_id: e.msgId, msg_seq: msgSeq }),
  });
  if (!res.ok) {
    console.error(`[机器人] 回复失败 HTTP ${res.status}：${(await res.text()).slice(0, 200)}`);
    return false;
  }
  log(`已回复（${content.split('\n')[0].slice(0, 40)}…）`);
  return true;
}

function log(msg) {
  console.log(`[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${msg}`);
}

export async function run() {
  const { cfg, problems } = loadConfig();
  if (problems.length) {
    console.error('配置还不完整：');
    for (const p of problems) console.error(`  - ${p}`);
    console.error('把 config.example.json 复制成 config.json 填好 AppID 和 Token，再启动。');
    process.exit(1);
  }

  // 先确认工作台在跑
  try {
    await loadWorkbench(cfg);
    log(`工作台连接正常：${cfg.workbench}`);
  } catch {
    console.error(`连不上工作台（${cfg.workbench}）——先把「启动工作台.bat」打开再启动我。`);
    process.exit(1);
  }

  const intents =
    cfg.intents ??
    (INTENTS.GROUP_AT_MESSAGE_CREATE | INTENTS.C2C_MESSAGE_CREATE | INTENTS.PUBLIC_GUILD_MESSAGES | INTENTS.DIRECT_MESSAGE);

  const auth = await authValue(cfg);
  const gwRes = await fetch(`${apiBase(cfg)}/gateway`, { headers: { Authorization: auth } });
  if (!gwRes.ok) {
    console.error(`拿不到网关地址 HTTP ${gwRes.status}：${(await gwRes.text()).slice(0, 200)}`);
    console.error('检查 AppID/Secret 是否正确、机器人是否已在后台「发布/上线」。');
    process.exit(1);
  }
  const { url } = await gwRes.json();
  log(`连上官方网关：${url.slice(0, 60)}…（按 Ctrl+C 退出）`);

  let seq = null;
  let hbTimer = null;
  const ws = new WebSocket(url);
  let msgSeq = 0;

  ws.addEventListener('open', () => log('WebSocket 已连接，等待消息'));
  ws.addEventListener('message', async (ev) => {
    let pkt;
    try {
      pkt = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
    } catch {
      return;
    }
    if (pkt.s != null) seq = pkt.s;

    if (pkt.op === 10) {
      // HELLO：开始心跳
      const iv = pkt.d?.heartbeat_interval || 30000;
      hbTimer = setInterval(() => ws.send(JSON.stringify({ op: 1, d: seq })), iv);
      ws.send(
        JSON.stringify({
          op: 2,
          d: { token: auth, intents, shard: [0, 1], properties: {} },
        }),
      );
      return;
    }
    if (pkt.op === 0 && pkt.t === 'READY') {
      log('机器人已就绪 ✓ 在 QQ 里 @我 试试「今天」');
      return;
    }
    if (pkt.op === 0 && pkt.t) {
      const e = parseEvent(pkt.t, pkt.d || {});
      if (!e || !e.target) return;
      log(`收到消息（${e.kind}）：${String(e.text || '').trim().slice(0, 40)}`);
      try {
        const data = await loadWorkbench(cfg);
        const reply = clip(answerFor(e.text, data));
        msgSeq += 1;
        await sendReply(cfg, e, reply, msgSeq);
      } catch (err) {
        console.error('[机器人] 处理消息出错：', err?.message || err);
      }
    }
  });
  ws.addEventListener('close', () => {
    if (hbTimer) clearInterval(hbTimer);
    log('连接断开了（可能是网络波动或 Token 失效）。稍后自动重连…');
    setTimeout(() => run().catch(() => process.exit(1)), 5000);
  });
  ws.addEventListener('error', () => {});
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (process.argv.includes('--check')) {
    const { cfg, problems } = loadConfig();
    if (problems.length) {
      console.log('配置检查不通过：');
      for (const p of problems) console.log(`  - ${p}`);
    } else {
      const shown = cfg.secret ? `secret=***${String(cfg.secret).slice(-4)}` : `token=***${String(cfg.token).slice(-4)}`;
      console.log(`配置没问题 ✓ AppID=${cfg.appId} ${shown}`);
    }
    try {
      await loadWorkbench(cfg);
      console.log(`工作台连接正常 ✓ ${cfg.workbench}`);
    } catch {
      console.log('工作台连不上（先把「启动工作台.bat」打开）');
    }
    process.exit(problems.length ? 1 : 0);
  } else {
    run().catch((e) => {
      console.error('启动失败：', e?.message || e);
      process.exit(1);
    });
  }
}
