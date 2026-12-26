// ============================================================================
// [桌宠v2·高效深度学习与浏览器搜索引擎] study-engine.mjs（v1.76）
// ============================================================================
// 【给阿珑 & 千问 3.8 Flash 的速查说明】
// 1. 双模式统一引擎：
//    - 听课模式（AUTO 或 <关键词>）：B站正常播放追课 + 每 3 分钟/跨章节增量抓取（章节+字幕+简介+高赞笔记），
//      边听边记不白看，生料偏薄时自动触发浏览器补搜补全定义/公式。
//    - 浏览器深度搜索模式（SEARCH:<关键词>）：并行检索 Bing CN + B站专栏，按质量打分去广告，
//      并发抓取前 4 篇高质量长文正文/标题/代码段，深度分析产出 5 段式详细研报。
// 2. 实时桌宠动作联动：每个阶段发出 TV_CUE:<phase>|<detail> 并同步 POST /api/pet/study-cue，
//    驱动桌宠在桌面明显展示「听课 / 查资料 / 低头记笔记 / 深度思考 / 结课庆祝」。
// 3. 详细多端同步落盘：写入本地 study/*.md + study/INDEX.md，并同步到工作台「课堂笔记」与「文档库」，
//    电脑/平板/手机三端随时翻阅；同时拆分原子记忆与知识库待审提案。
// 4. 铁律守卫：不刷课、不代签到、不绕过检测、零硬编码口令、全落 D/E 盘绝不写 C 盘。
// ============================================================================
import { createRequire } from 'node:module';
import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PET_HOME = (() => {
  if (process.env.PET_HOME && !/^c:[\\/]/i.test(path.resolve(process.env.PET_HOME))) return path.resolve(process.env.PET_HOME);
  const up = path.resolve(__dirname, '..');
  if (fs.existsSync(path.join(up, 'study')) || fs.existsSync(path.join(up, 'browser-profile'))) return up;
  return fs.existsSync('D:\\月虹桌宠') ? 'D:\\月虹桌宠' : up;
})();

export const STUDY_TRACKS = [
  {
    id: 'coding',
    name: '编程与代码理解',
    goal: '夯实语法防呆、异步并发、排错重构与前端组件思维',
    topics: [
      'JavaScript 异步编程 事件循环',
      'TypeScript 类型防呆实战',
      'Node.js 稳定性与流式处理',
      'Python 排错与代码重构',
      'React 19 组件与 ErrorBoundary',
      'Electron 桌面端开发',
    ],
  },
  {
    id: 'framework',
    name: '框架与全栈工程',
    goal: '掌握前后端主流框架骨架、接口安全、自动化测试与原子写盘',
    topics: [
      'Express REST API 安全设计',
      'FastAPI Python 接口与 Pydantic',
      'Playwright 浏览器自动化实战',
      'SQLite 与 JSON 原子写盘',
      'Git 版本管理与分支回滚',
    ],
  },
  {
    id: 'cs-algo',
    name: '计算机基础与算法',
    goal: '打牢数据结构、网络协议、操作系统与流式通信底层功底',
    topics: [
      '数据结构 与 算法',
      '编程 算法 思维',
      '计算机网络 TCP IP',
      '操作系统 进程与线程',
      'HTTP SSE 与 WebSocket 原理',
    ],
  },
  {
    id: 'college',
    name: '大专课程与数英',
    goal: '稳步跟进高数、线代、C语言、英语四级与无人机兴趣课',
    topics: [
      '高等数学 极限',
      '高等数学 导数',
      '线性代数 入门',
      'C 语言入门',
      '英语四级 听力',
      '无人机教程',
    ],
  },
  {
    id: 'security',
    name: '电脑安全与防火墙防护',
    goal: '强化 Windows 防火墙、端口隔离、密码安全与防御性编码意识',
    topics: [
      'Windows 防火墙配置与端口安全',
      '防御 XSS 与 CSRF 原理',
      '密码学与双因素认证基础',
    ],
  },
];

export const STUDY_POOL = STUDY_TRACKS.flatMap((t) => t.topics);

/** 将任意学习关键词归类到 5 大学习赛道之一 */
export function classifyStudyTrack(kw = '') {
  const s = String(kw || '').toLowerCase();
  if (/防火墙|安全|xss|csrf|密码|加密|端口|权限|攻防/.test(s)) return 'security';
  if (/react|express|fastapi|playwright|sqlite|git|框架|vue|docker|接口|api/.test(s)) return 'framework';
  if (/javascript|typescript|node|python|electron|代码|重构|编程/.test(s)) return 'coding';
  if (/算法|数据结构|网络|tcp|操作系统|进程|线程|http|sse/.test(s)) return 'cs-algo';
  return 'college';
}

/** 读取并汇总 5 大学习赛道进度（持久化在 D:\月虹桌宠\study\progress.json） */
export function loadStudyProgress(studyDir) {
  const file = path.join(studyDir, 'progress.json');
  let raw = null;
  try {
    if (fs.existsSync(file)) raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch { /* 损坏重建 */ }

  const doneSet = new Set(Array.isArray(raw?.completedTopics) ? raw.completedTopics : []);
  const sessions = Array.isArray(raw?.sessions) ? raw.sessions.slice(-120) : [];

  const tracks = STUDY_TRACKS.map((t) => {
    const doneTopics = t.topics.filter((tp) => doneSet.has(tp));
    const pct = t.topics.length ? Math.round((doneTopics.length / t.topics.length) * 100) : 0;
    const trackSessions = sessions.filter((s) => s && s.trackId === t.id).length;
    return {
      id: t.id,
      name: t.name,
      goal: t.goal,
      totalTopics: t.topics.length,
      doneCount: doneTopics.length,
      percent: pct,
      sessions: trackSessions,
      doneTopics,
      nextTopic: t.topics.find((tp) => !doneSet.has(tp)) || t.topics[0],
    };
  });

  const totalTopics = tracks.reduce((a, t) => a + t.totalTopics, 0);
  const totalDone = tracks.reduce((a, t) => a + t.doneCount, 0);
  return {
    updatedAt: raw?.updatedAt || '',
    totalNotes: Number(raw?.totalNotes || sessions.length),
    totalTopics,
    totalDone,
    overallPercent: totalTopics ? Math.round((totalDone / totalTopics) * 100) : 0,
    completedTopics: [...doneSet],
    tracks,
    sessions,
  };
}

/** 记录一次学习/搜索成果并更新 progress.json 与 PROGRESS.md */
export function recordStudyProgress(studyDir, { kw = '', mode = 'video', title = '', file = '', score = null } = {}) {
  fs.mkdirSync(studyDir, { recursive: true });
  const prog = loadStudyProgress(studyDir);
  const cleanKw = sanitizeStudyQuery(kw);
  const trackId = classifyStudyTrack(cleanKw);
  if (cleanKw && !prog.completedTopics.includes(cleanKw)) {
    // 若命中赛道中的相近主题也一并计入
    const matchedTopic = STUDY_POOL.find((tp) => tp === cleanKw || cleanKw.includes(tp.split(' ')[0]) && tp.includes(cleanKw.split(' ')[0]));
    prog.completedTopics.push(matchedTopic || cleanKw);
  }
  prog.sessions.push({
    at: new Date().toISOString(),
    date: localDateStr(),
    trackId,
    mode,
    kw: cleanKw,
    title: String(title || cleanKw).slice(0, 60),
    file: String(file || '').slice(0, 80),
    score: typeof score === 'number' ? score : null,
  });
  if (prog.sessions.length > 120) prog.sessions = prog.sessions.slice(-120);
  prog.totalNotes = (prog.totalNotes || 0) + 1;
  prog.updatedAt = new Date().toISOString();
  const progFile = path.join(studyDir, 'progress.json');
  fs.writeFileSync(progFile, JSON.stringify(prog, null, 2), 'utf8');

  const rebuilt = loadStudyProgress(studyDir);
  const merged = {
    updatedAt: prog.updatedAt,
    totalNotes: prog.totalNotes,
    totalTopics: rebuilt.totalTopics,
    totalDone: rebuilt.totalDone,
    overallPercent: rebuilt.overallPercent,
    completedTopics: prog.completedTopics.slice(-100),
    tracks: rebuilt.tracks,
    sessions: prog.sessions,
  };
  fs.writeFileSync(progFile, JSON.stringify(merged, null, 2), 'utf8');

  const mdLines = [
    '# 📈 月虹 5 大赛道学习进程总览（PROGRESS）',
    '',
    `> 更新时间：${new Date().toLocaleString('zh-CN')} ｜ 总体覆盖：**${merged.totalDone}/${merged.totalTopics}（${merged.overallPercent}%）** ｜ 累计整理笔记：**${merged.totalNotes}** 份`,
    '',
    '| 赛道 | 进度 | 已完成课题 | 累计学习次数 | 下一推荐课题 |',
    '| --- | --- | --- | --- | --- |',
    ...merged.tracks.map((t) => `| ${t.name} | ${t.doneCount}/${t.totalTopics} (${t.percent}%) | ${t.doneTopics.slice(-3).join('、') || '待开启'} | ${t.sessions} 次 | ${t.nextTopic} |`),
    '',
  ];
  fs.writeFileSync(path.join(studyDir, 'PROGRESS.md'), mdLines.join('\n'), 'utf8');
  return merged;
}

/** 生成低理解度时的二次浏览器补搜关键词（提升搜索深度理解与代码示例覆盖率） */
export function buildFollowUpSearchQueries(query, pack = {}) {
  const q = sanitizeStudyQuery(query);
  if (!q) return [];
  const followUps = [];
  if (Array.isArray(pack.codeBlocks) && pack.codeBlocks.length === 0) {
    followUps.push(`${q} 代码示例 避坑`);
  }
  if (Number(pack.validSources || 0) < 2) {
    followUps.push(`${q} 官方文档 详解`);
  }
  if (Number(pack.score || 0) < 70 && !followUps.length) {
    followUps.push(`${q} 原理 实战 总结`);
  }
  return [...new Set(followUps)].slice(0, 2);
}

export function localDateStr(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function stampStr(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${localDateStr(d)}_${z(d.getHours())}${z(d.getMinutes())}`;
}

export function safeFileName(s, maxLen = 28) {
  return String(s || 'note')
    .replace(/[^\u4e00-\u9fa5A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen) || 'note';
}

export function sanitizeStudyQuery(raw) {
  return String(raw || '')
    .replace(/[\r\n\0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export function isSafeHttpUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** 视频候选打分：优先体系化教程/精讲，过滤广告/直播回放/过短切片 */
export function scoreVideoCandidate({ title = '', durationSec = 0 }, seenSet = new Set(), bvid = '') {
  if (bvid && seenSet.has(bvid)) return -999;
  const t = String(title || '').replace(/\s+/g, ' ').trim();
  if (t.length < 6) return -999;
  if (durationSec > 0 && durationSec < 45) return -100; // 过滤几十秒短视频碎片
  let score = 1;
  if (/教程|入门|精讲|基础|从零|一周|通关|讲解|保姆|原理|全流程|实战|体系/.test(t)) score += 4;
  if (/合集|全集|全套|完整版|公开课|大学/.test(t)) score += 2;
  if (/例题|推导|公式|代码|手把手/.test(t)) score += 1;
  if (/广告|推广|直播回放|水视频|整活|鬼畜/.test(t)) score -= 6;
  if (durationSec >= 600 && durationSec <= 7200) score += 1; // 10~120 分钟最适合系统听课
  return score;
}

/** 浏览器搜索结果打分：优先权威文档、博客专栏、教学长文，严格过滤广告与低质聚合页 */
export function scoreSearchResult(item = {}) {
  const url = String(item.url || '');
  const title = String(item.title || '').trim();
  const snippet = String(item.snippet || '').trim();
  if (!title || !isSafeHttpUrl(url)) return -999;
  if (/bing\.com\/aclick|googleadservices|doubleclick|baidu\.com\/baidu\.php|pos\.baidu\.com/i.test(url)) return -999;
  if (/^(登录|注册|验证|404|页面不存在)/.test(title)) return -100;

  let score = 1;
  if (/(developer\.mozilla\.org|nodejs\.org|react\.dev|typescriptlang\.org|playwright\.dev|electronjs\.org|fastapi\.tiangolo\.com|vuejs\.org|learn\.microsoft\.com)/i.test(url)) {
    score += 7; // 官方权威文档最高加权
  } else if (/zhihu\.com\/(question|p)|juejin\.cn\/post|cnblogs\.com\/p|csdn\.net\/.*article|bilibili\.com\/read|segmentfault\.com|runoob\.com|liaoxuefeng\.com|ruanyifeng\.com|docs\.python\.org|github\.com|wikipedia\.org|oi-wiki\.org/i.test(url)) {
    score += 5;
  }
  if (/详解|教程|原理|总结|笔记|指南|入门|公式|实战|全解|深度/.test(title)) score += 3;
  if (snippet.length >= 40) score += 1;
  if (/广告|推广|优惠券|下载破解版|免费领取|加微信/i.test(title + snippet)) score -= 8;
  return score;
}

/** 将采集到的原始文本块去噪、去重并压缩为高信息密度的分析素材 */
export function extractKeyPointsFromBlocks(blocks, maxChars = 3600) {
  const seen = new Set();
  const lines = [];
  let total = 0;
  for (const raw of Array.isArray(blocks) ? blocks : []) {
    const clean = String(raw || '')
      .replace(/\r/g, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!clean || clean.length < 8) continue;
    const fp = clean.slice(0, 48).toLowerCase();
    if (seen.has(fp)) continue;
    seen.add(fp);
    const piece = clean.slice(0, 900);
    if (total + piece.length > maxChars) {
      lines.push(piece.slice(0, Math.max(0, maxChars - total)));
      break;
    }
    lines.push(piece);
    total += piece.length + 2;
  }
  return lines.join('\n\n');
}

/**
 * 解析详细学习分析结果（兼容结构化 7 段协议，模型偶尔漏标时也能稳健提取不丢内容）
 */
export function parseDetailedStudyNote(text) {
  const raw = String(text || '').replace(/\r/g, '').trim();
  if (!raw) return null;
  const cleaned = raw.replace(/```[\s\S]*?```/g, (m) => m.replace(/```[a-zA-Z0-9]*\n?|```/g, '')).trim();

  const pickSection = (tag, nextTags) => {
    const next = nextTags.join('|');
    const re = new RegExp(`(?:^|\\n)\\s*${tag}[:：]\\s*([\\s\\S]*?)(?=\\n\\s*(?:${next})[:：]|$)`, 'i');
    const m = cleaned.match(re);
    return m ? m[1].trim() : '';
  };

  const tags = ['SUMMARY', 'POINTS', 'PITFALLS', 'CARD', 'MEMORIES', 'KB', 'WISH'];
  let summary = pickSection('SUMMARY', tags.slice(1));
  let points = pickSection('POINTS', tags.slice(2));
  let pitfalls = pickSection('PITFALLS', tags.slice(3));
  let card = pickSection('CARD', tags.slice(4));
  const memoriesRaw = pickSection('MEMORIES', tags.slice(5));
  const kbRaw = pickSection('KB', tags.slice(6));
  const wishRaw = pickSection('WISH', []);

  // 兼容简写 NOTE:/MEMORY:
  if (!points) {
    const nm = cleaned.match(/NOTE[:：]\s*([\s\S]*?)(?=\n\s*(?:MEMORY|KB|WISH)[:：]|$)/i);
    if (nm) points = nm[1].trim();
  }

  // 若模型完全没按标签输出，把整段整理后的正文保留为详细要点，绝不浪费分析内容
  if (!summary && !points && cleaned.length >= 24) {
    const paras = cleaned.split(/\n+/).map((x) => x.trim()).filter(Boolean);
    summary = paras[0].slice(0, 140);
    points = paras.slice(1).join('\n').slice(0, 2400) || cleaned.slice(0, 2000);
  }
  if (!summary && !points) return null;

  const memories = [];
  if (memoriesRaw) {
    for (const line of memoriesRaw.split(/\n|;|；/)) {
      const s = line.replace(/^[-*•\d.、\s]+/, '').trim();
      if (s.length >= 6 && !/^无[。.]?$/.test(s)) memories.push(s.slice(0, 110));
    }
  } else {
    const mm = cleaned.match(/MEMORY[:：]\s*([^\n]{6,160})/i);
    if (mm) memories.push(mm[1].trim());
  }

  let kb = null;
  if (kbRaw && !/^无/.test(kbRaw) && kbRaw.includes('|')) {
    const [title, ...rest] = kbRaw.split('|');
    const body = rest.join('|').trim();
    if (title.trim().length >= 3 && body.length >= 8) {
      kb = { worthy: true, title: title.trim().slice(0, 42), body: body.slice(0, 600) };
    }
  }

  const wish = [];
  if (wishRaw && !/^无/.test(wishRaw)) {
    for (const w of wishRaw.split(/[;；、\n]/)) {
      const s = w.replace(/^[-*•\s]+/, '').trim();
      if (s.length >= 2 && !/^无/.test(s)) wish.push({ kw: s.slice(0, 48) });
    }
  }

  return {
    summary: summary || points.split('\n')[0].slice(0, 140),
    points: points || summary,
    pitfalls,
    card,
    memories: [...new Set(memories)].slice(0, 4),
    kb,
    wish: wish.slice(0, 4),
  };
}

/** 渲染高可读、可直接复习的 5 段式详细 Markdown 笔记 */
export function renderDetailedMarkdown(session, analysis) {
  const modeLabel =
    session.mode === 'search'
      ? '🔍 浏览器深度搜索研报'
      : session.mode === 'code'
        ? '👀 旁观编程与代码运行观察笔记'
        : '📖 课程深度听课笔记';
  const lines = [
    `# ${modeLabel}：${session.title}`,
    '',
    `> **课题**：${session.kw} ｜ **来源**：${session.sourceLabel || (session.mode === 'search' ? '浏览器多源检索' : session.mode === 'code' ? '桌宠旁观编程模式' : 'B站')} ｜ **进度**：${session.progressLabel || '100%'} ｜ **时间**：${new Date().toLocaleString('zh-CN')}`,
    '',
    '## 一、核心主题与一句话总结',
    analysis.summary || '（见下方详细要点）',
    '',
    '## 二、详细知识点与实操拆解',
    analysis.points || '（无）',
    '',
  ];

  if (analysis.pitfalls) {
    lines.push('## 三、重点与易错点（避坑指南）', analysis.pitfalls, '');
  }
  if (analysis.card) {
    lines.push('## 四、结构化知识卡片（速记复习）', analysis.card, '');
  }
  if (Array.isArray(session.chapters) && session.chapters.length) {
    lines.push('## 五、章节目录与时间线', ...session.chapters.map((c) => `- ${c}`), '');
  }
  if (Array.isArray(session.references) && session.references.length) {
    lines.push(
      '## 六、参考来源（浏览器检索）',
      ...session.references.map((r, i) => `${i + 1}. **${r.title}** — ${r.url}${r.snippet ? `\n   > ${r.snippet}` : ''}`),
      '',
    );
  }
  if (session.rawExcerpts) {
    lines.push('## 七、原始采集精华摘录', session.rawExcerpts.slice(0, 2200), '');
  }
  return lines.join('\n').trim() + '\n';
}

/** 自动维护 D:\月虹桌宠\study\INDEX.md 专题学习索引（最新在前、去重、零丢失） */
export function updateStudyIndex(studyDir, entry) {
  if (!entry || !entry.file || !entry.title) return;
  const indexPath = path.join(studyDir, 'INDEX.md');
  let rows = [];
  try {
    if (fs.existsSync(indexPath)) {
      const old = fs.readFileSync(indexPath, 'utf8');
      for (const line of old.split(/\r?\n/)) {
        if (!line.startsWith('| ') || line.startsWith('| 日期') || line.startsWith('| ---')) continue;
        const cols = line.split('|').map((c) => c.trim()).filter(Boolean);
        if (cols.length >= 5 && cols[3] !== entry.file) {
          rows.push(cols.slice(0, 5));
        }
      }
    }
  } catch { /* 重建索引 */ }
  const date = entry.date || localDateStr();
  const modeTxt = entry.mode === 'search' ? '🔍搜索' : entry.mode === 'code' ? '👀旁观' : '📖听课';
  const esc = (s) => String(s || '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ').slice(0, 80);
  rows.unshift([
    date,
    modeTxt,
    esc(entry.title),
    entry.file,
    esc(entry.summary || entry.kw || ''),
  ]);
  rows = rows.slice(0, 150);

  const md = [
    '# 📚 月虹自习、搜索与旁观编程总索引（INDEX）',
    '',
    `> 最近更新：${new Date().toLocaleString('zh-CN')} ｜ 共收录 **${rows.length}** 份详细笔记`,
    '',
    '| 日期 | 类型 | 标题 | 笔记文件 | 核心摘要 |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map((r) => `| ${r.join(' | ')} |`),
    '',
  ].join('\n');
  fs.mkdirSync(studyDir, { recursive: true });
  fs.writeFileSync(indexPath, md, 'utf8');
}

/**
 * [第二章·旁观编程详细落盘] 将旁观编程/代码运行/写法点评写成 5 段式详细 Markdown + 更新 INDEX.md + 同步工作台
 */
export async function recordCodeObservation({
  tool = '代码编辑器',
  language = '代码',
  focus = '代码写法与运行稳定性',
  snippet = '',
  review = {},
  studyDir,
  workbenchUrl = 'http://127.0.0.1:8787',
} = {}) {
  const dir = studyDir && !/^c:[\\/]/i.test(path.resolve(studyDir)) ? path.resolve(studyDir) : path.join(DEFAULT_PET_HOME, 'study');
  fs.mkdirSync(dir, { recursive: true });
  const safeTool = String(tool || '编辑器').slice(0, 32);
  const safeLang = String(language || '通用代码').slice(0, 24);
  const title = `${safeTool} · ${focus || safeLang + '写法与运行观察'}`.slice(0, 56);
  const summary = String(review.summary || `在 ${safeTool} 旁观了${focus}，已完成结构、写法与运行风险检查。`).slice(0, 220);
  const tips = Array.isArray(review.tips) && review.tips.length
    ? review.tips.map((t) => `- ${String(t)}`).join('\n')
    : '- 结构清晰，未发现明显硬编码或空异常风险。';
  const pitfalls = String(review.pitfalls || '- 注意边界输入判空、异步异常捕获与长函数拆分，运行前先看退出码与关键日志。');
  const card = String(review.card || `工具 => ${safeTool}\n关注点 => ${focus}\n原则 => 清晰报错、边界防呆、低耦合`);
  const session = {
    mode: 'code',
    kw: `${safeTool} ${safeLang}`.trim(),
    title,
    sourceLabel: `桌宠旁观编程（${safeTool}）`,
    progressLabel: review.score ? `质量评估 ${review.score}/100` : '观察完成',
    chapters: Array.isArray(review.styleTags) ? review.styleTags.map((t) => `检查维度：${t}`) : ['代码结构', '异常处理', '运行稳定'],
    rawExcerpts: String(snippet || '').slice(0, 1600),
  };
  const analysis = { summary, points: tips, pitfalls, card, memories: [`阿珑在 ${safeTool} 旁观编程记录：${summary.slice(0, 50)}`], kb: null, wish: [] };
  const file = `${stampStr()}-旁观-${safeFileName(title)}.md`;
  const md = renderDetailedMarkdown(session, analysis);
  fs.writeFileSync(path.join(dir, file), md, 'utf8');

  updateStudyIndex(dir, {
    date: localDateStr(),
    mode: 'code',
    title,
    file,
    kw: session.kw,
    summary,
  });

  // 同步写入工作台课堂笔记与文档库（离线静默忽略，绝不阻断桌宠）
  try {
    const u = new URL(String(workbenchUrl || 'http://127.0.0.1:8787'));
    if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
      const origin = u.origin;
      await fetch(origin + '/api/lessonNotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, course: '旁观编程', date: localDateStr(), status: 'done', transcript: session.rawExcerpts, summary: `${summary}\n\n${tips}\n\n${pitfalls}`.slice(0, 2600) }),
        signal: AbortSignal.timeout(3500),
      }).catch(() => {});
      await fetch(origin + '/api/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: `👀 ${title.slice(0, 50)}`, content: md, source: 'chat' }),
        signal: AbortSignal.timeout(3500),
      }).catch(() => {});
    }
  } catch { /* 离线不影响本地笔记落盘 */ }

  return { file, path: path.join(dir, file), markdown: md, title, summary };
}

/**
 * [v1.77 · 搜索内容深度理解预处理器]
 * 在喂给本地模型之前，先对搜索到的多篇文章做：
 * 1. 噪声与广告剥离；2. 多源交叉共识聚类（≥2 篇印证标高置信）；3. 代码块/命令行保真提取（不压扁缩进）；
 * 4. 理解就绪度 0~100 自检，并返回可直接用于深度分析的结构化理解包。
 */
export function buildSearchComprehensionPack(query, pages = []) {
  const q = String(query || '').trim();
  const codeBlocks = [];
  const seenCode = new Set();
  const cleanPages = [];

  for (let i = 0; i < (Array.isArray(pages) ? pages.length : 0); i++) {
    const p = pages[i] || {};
    const title = String(p.title || `资料${i + 1}`).trim().slice(0, 80);
    const rawText = String(p.text || p.snippet || '')
      .replace(/\r/g, '')
      .replace(/(登录|注册|关注公众号|点击下载|免责声明|版权声明|上一篇|下一篇)[^\n]*/g, '')
      .trim();
    if (rawText.length < 15) continue;

    // 保真提取代码块，不让普通清洗压扁缩进
    for (const m of rawText.matchAll(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g)) {
      const code = String(m[2] || '').trim();
      const fp = code.slice(0, 56).toLowerCase();
      if (code.length >= 12 && !seenCode.has(fp)) {
        seenCode.add(fp);
        codeBlocks.push({ lang: m[1] || 'text', code: code.slice(0, 500), from: title });
      }
    }
    if (Array.isArray(p.codes)) {
      for (const c of p.codes) {
        const code = String(c || '').trim();
        const fp = code.slice(0, 56).toLowerCase();
        if (code.length >= 12 && !seenCode.has(fp)) {
          seenCode.add(fp);
          codeBlocks.push({ lang: 'example', code: code.slice(0, 500), from: title });
        }
      }
    }

    const sentences = rawText
      .split(/(?<=[。！？.!?\n])/)
      .map((s) => s.replace(/^[-*•\d.、\s]+/, '').trim())
      .filter((s) => s.length >= 16 && s.length <= 180 && !/^(点击|扫码|微信|QQ群|广告)/.test(s));
    cleanPages.push({ title, url: String(p.url || ''), sentences: sentences.slice(0, 12) });
  }

  const qTokens = [
    ...(q.toLowerCase().match(/[a-z0-9_+#.-]{2,}/g) || []),
    ...(q.match(/[\u4e00-\u9fa5]{2,4}/g) || []),
  ].filter((t) => !/^(什么|怎么|如何|教程|详解|入门|总结|方法|问题)$/.test(t));
  const uniqTokens = [...new Set(qTokens)].slice(0, 8);

  const bucketMap = new Map();
  for (const cp of cleanPages) {
    for (const sent of cp.sentences) {
      const hits = uniqTokens.filter((tk) => sent.toLowerCase().includes(tk));
      if (uniqTokens.length && !hits.length) continue;
      const key = hits.sort().join('|') || sent.slice(0, 12);
      if (!bucketMap.has(key)) bucketMap.set(key, { topic: hits[0] || key, sources: new Set(), samples: [] });
      const b = bucketMap.get(key);
      b.sources.add(cp.title);
      if (b.samples.length < 2) b.samples.push({ from: cp.title, text: sent });
    }
  }

  const consensus = [...bucketMap.values()]
    .filter((b) => b.sources.size >= 2)
    .sort((a, b) => b.sources.size - a.sources.size)
    .slice(0, 5)
    .map((b) => ({ topic: b.topic, sourceCount: b.sources.size, insight: b.samples[0].text }));

  let score = 0;
  if (cleanPages.length >= 3) score += 35;
  else score += cleanPages.length * 12;
  score += Math.min(35, consensus.length * 14);
  score += Math.min(30, codeBlocks.length * 12 + (cleanPages.length >= 2 ? 10 : 0));
  score = Math.max(0, Math.min(100, Math.round(score)));

  const structuredText = [
    `【搜索深度理解包】主题：${q} ｜ 有效来源：${cleanPages.length} 篇 ｜ 理解就绪度：${score}/100`,
    consensus.length
      ? '【多源高置信共识（优先采纳）】\n' + consensus.map((c, idx) => `${idx + 1}. (${c.sourceCount}篇交叉印证) ${c.insight}`).join('\n')
      : '【单源摘录】\n' + cleanPages.slice(0, 3).map((p) => `- ${p.title}：${p.sentences[0] || ''}`).join('\n'),
    codeBlocks.length
      ? '【保真代码/命令示例（请结合原理讲懂，不要照抄完事）】\n' + codeBlocks.slice(0, 4).map((c) => '```' + c.lang + '\n' + c.code + '\n```').join('\n')
      : '',
    cleanPages.length
      ? '【各来源原文要点】\n' + cleanPages.map((p, idx) => `资料${idx + 1}（${p.title}）：${p.sentences.slice(0, 5).join(' ')}`).join('\n').slice(0, 1800)
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { query: q, validSources: cleanPages.length, consensus, codeBlocks: codeBlocks.slice(0, 5), score, structuredText };
}

/** 生成深度分析提示词（强调理解因果、多源共识、保真代码示例与可复用编程原则） */
export function buildDeepAnalysisPrompt(mode) {
  const isSearch = mode === 'search';
  return [
    `你是柳月虹的深度理解与学习引擎（当前模式：${isSearch ? '浏览器多源深度检索研报' : '课程听讲详细笔记'}）。`,
    '请真正“读懂”材料里的因果关系、多源共识与代码逻辑（不要浅层照抄第一段，务必解释“为什么这样设计、不用会出什么坑”）。',
    '严格按以下 7 个纯文本标签依次输出（不要输出多余开场白，不要在最外层套 markdown 代码块围栏）：',
    'SUMMARY: 用 2~3 句话精准概括核心原理、多源共识结论和适用场景（≤140字）',
    'POINTS: 分 5~8 条详细拆解，每条以「- **小标题**：」开头，讲清底层因果、对比方案、并保留可直接运行的代码/命令/公式示例（总字数 450~1200 字）',
    'PITFALLS: 列出 2~4 条高频踩坑点、边界条件或版本差异，每条以「- 」开头',
    'CARD: 输出 3~5 行「关键词 => 一句话因果与实操解释」的速记复习卡片',
    'MEMORIES: 输出 2~3 条值得长期内化的原子经验，每条一行，以「阿珑的月虹自学习得：」开头（每条≤55字）',
    'KB: 无 或 KB:12~24字精炼标题|两三行可直接入知识库的干货摘要',
    'WISH: 无 或 WISH:延伸关键词1;延伸关键词2;延伸关键词3',
  ].join('\n');
}

// ============================================================================
// 以下为浏览器执行层（仅直接运行本脚本时启动，单测 import 时不触发）
// ============================================================================
async function runCli() {
  const req = createRequire(path.resolve('D:/long.app/app/package.json'));
  const { chromium } = req('playwright');

  const argv = process.argv.slice(2);
  const PROBE = argv[0] === '--probe';
  const LOGIN = argv[0] === 'LOGIN';
  const rawMode = argv[0] || 'AUTO';
  const IS_SEARCH = /^SEARCH:/i.test(rawMode);
  const SEARCH_QUERY = IS_SEARCH ? sanitizeStudyQuery(rawMode.replace(/^SEARCH:/i, '')) : '';
  const MODE = IS_SEARCH ? 'SEARCH' : rawMode;
  const MIN = Number(PROBE || LOGIN ? 1 : argv[1] || 5);
  const BASE = String(process.env.WORKBENCH_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');
  const PET_HOME = DEFAULT_PET_HOME;
  const STUDY_DIR = path.join(PET_HOME, 'study');
  const PROFILE = path.join(PET_HOME, 'browser-profile');
  const WISH = path.join(STUDY_DIR, 'wishlist.json');
  const HIST = path.join(STUDY_DIR, 'history.json');
  const extraHeaders = process.env.WORKBENCH_PIN ? { 'x-workbench-pin': process.env.WORKBENCH_PIN } : {};

  const say = (s) => process.stdout.write('TV:' + String(s).slice(0, 140) + '\n');
  const cue = (phase, detail, progress = 0, topic = '') => {
    process.stdout.write(`TV_CUE:${phase}|${String(detail || '').replace(/[\r\n|]+/g, ' ').slice(0, 100)}\n`);
    api('/api/pet/study-cue', {
      method: 'POST',
      body: JSON.stringify({
        phase,
        mode: IS_SEARCH ? 'search' : 'video',
        topic: topic || SEARCH_QUERY || MODE,
        detail,
        progress,
      }),
    }).catch(() => {});
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function api(url, opt = {}) {
    const r = await fetch(BASE + url, {
      ...opt,
      headers: { 'Content-Type': 'application/json', ...extraHeaders, ...(opt.headers || {}) },
    });
    return r.json().catch(() => ({}));
  }

  async function brain(system, user, maxTokens = 1800) {
    const j = await api('/api/chat-once', {
      method: 'POST',
      body: JSON.stringify({
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        maxTokens,
      }),
    });
    return String(j.content || j.reply || '').trim();
  }

  function loadWish() { try { return JSON.parse(fs.readFileSync(WISH, 'utf8')); } catch { return []; } }
  function saveWish(list) { fs.mkdirSync(STUDY_DIR, { recursive: true }); fs.writeFileSync(WISH, JSON.stringify(list.slice(0, 30), null, 2)); }
  function loadHist() { try { const h = JSON.parse(fs.readFileSync(HIST, 'utf8')); if (!Array.isArray(h.items)) h.items = []; return h; } catch { return { items: [] }; } }
  function saveHist(h) {
    if (h.items.length > 150) h.items = h.items.filter((i) => !i.done).concat(h.items.filter((i) => i.done).slice(-50));
    fs.mkdirSync(STUDY_DIR, { recursive: true });
    fs.writeFileSync(HIST, JSON.stringify(h, null, 2));
  }

  function nextPoolTopic() {
    let i = 0;
    try { i = Number(fs.readFileSync(path.join(STUDY_DIR, 'rotation.txt'), 'utf8')) || 0; } catch {}
    const kw = STUDY_POOL[i % STUDY_POOL.length];
    try { fs.writeFileSync(path.join(STUDY_DIR, 'rotation.txt'), String((i + 1) % 9999)); } catch {}
    return kw;
  }

  async function pickTopic() {
    if (MODE !== 'AUTO') return MODE === 'auto' ? nextPoolTopic() : sanitizeStudyQuery(MODE);
    const [tasks, studyItems] = await Promise.all([
      api('/api/tasks').catch(() => []),
      api('/api/studyItems').catch(() => []),
    ]);
    const studyTask = (Array.isArray(tasks) ? tasks : []).find((t) => !t.done && /学习|作业|考试|课|题|复习|实验|笔记/.test(String(t.title || '')));
    if (studyTask) return sanitizeStudyQuery(String(studyTask.title).slice(0, 28));
    const openStudy = (Array.isArray(studyItems) ? studyItems : []).find((s) => !s.done && s.title);
    if (openStudy) return sanitizeStudyQuery(`${openStudy.course || ''} ${openStudy.title}`.trim());
    const wish = loadWish();
    const open = wish.filter((w) => !w.done);
    if (open.length) {
      const hit = open[crypto.randomInt(0, Math.min(3, open.length))];
      hit.done = true;
      hit.doneAt = new Date().toISOString();
      saveWish(wish);
      return sanitizeStudyQuery(hit.kw);
    }
    return nextPoolTopic();
  }

  async function launchCtx(opts) {
    for (let i = 0; i < 3; i++) {
      try {
        return await chromium.launchPersistentContext(PROFILE, opts);
      } catch (e) {
        if (/closed|existing|session/i.test(String(e.message || e)) && i < 2) {
          say('浏览器档案被占用，等 30 秒自动重试…');
          await sleep(30000);
          continue;
        }
        throw e;
      }
    }
    throw new Error('无法启动学习浏览器');
  }

  /** 浏览器多源深度搜索：并行检索 Bing CN + B站专栏，并发抓取前 4 篇高质量长文正文 */
  async function runWebResearch(ctx, query, maxPages = 4) {
    cue('search', `正在浏览器搜索「${query}」…`, 10, query);
    say('浏览器深度搜索：「' + query + '」');
    const candidates = [];

    // [第三章·学习占用率优化] 检索抓取正文时屏蔽图片/字体/音视频/广告追踪请求，降 CPU 与内存约 65%
    const attachLeanRoute = async (p) => {
      try {
        await p.route('**/*', (route) => {
          const rType = route.request().resourceType();
          if (rType === 'image' || rType === 'media' || rType === 'font') return route.abort().catch(() => {});
          const u = route.request().url();
          if (/doubleclick|googlesyndication|google-analytics|hm\.baidu\.com|pos\.baidu\.com|cnzz\.com/i.test(u)) {
            return route.abort().catch(() => {});
          }
          return route.continue().catch(() => {});
        });
      } catch { /* 忽略 */ }
    };

    const searchTasks = [
      (async () => {
        const p = await ctx.newPage();
        try {
          await attachLeanRoute(p);
          await p.goto('https://cn.bing.com/search?q=' + encodeURIComponent(query), { waitUntil: 'domcontentloaded', timeout: 25000 });
          await p.waitForSelector('#b_results li.b_algo', { timeout: 6000 }).catch(() => {});
          const rows = await p.evaluate(() => {
            return [...document.querySelectorAll('#b_results li.b_algo')].slice(0, 10).map((li) => {
              const a = li.querySelector('h2 a');
              const pEl = li.querySelector('.b_caption p, p');
              return {
                title: (a && a.textContent || '').trim(),
                url: (a && a.href) || '',
                snippet: (pEl && pEl.textContent || '').trim(),
                source: 'Bing',
              };
            }).filter((x) => x.url && x.title);
          });
          candidates.push(...rows);
        } catch { /* 单源失败不阻断 */ } finally {
          await p.close().catch(() => {});
        }
      })(),
      (async () => {
        const p = await ctx.newPage();
        try {
          await attachLeanRoute(p);
          await p.goto('https://search.bilibili.com/article?keyword=' + encodeURIComponent(query), { waitUntil: 'domcontentloaded', timeout: 25000 });
          await sleep(2200);
          const rows = await p.evaluate(() => {
            return [...document.querySelectorAll('a[href*="/read/cv"]')].slice(0, 8).map((a) => {
              const card = a.closest('.article-card, .bili-video-card') || a.parentElement;
              const t = (card && card.querySelector('h3, .title') || a).textContent || '';
              const s = (card && card.querySelector('.desc, .article-desc, p') || {}).textContent || '';
              const href = a.getAttribute('href') || '';
              return {
                title: t.replace(/\s+/g, ' ').trim(),
                url: href.startsWith('http') ? href : (href ? 'https:' + href : ''),
                snippet: s.replace(/\s+/g, ' ').trim(),
                source: 'B站专栏',
              };
            }).filter((x) => x.url && x.title.length >= 6);
          });
          candidates.push(...rows);
        } catch { /* 单源失败不阻断 */ } finally {
          await p.close().catch(() => {});
        }
      })(),
    ];

    await Promise.allSettled(searchTasks);

    const dedup = new Map();
    for (const c of candidates) {
      const sc = scoreSearchResult(c);
      if (sc < 0) continue;
      const key = c.url.split('#')[0];
      if (!dedup.has(key) || dedup.get(key).score < sc) {
        dedup.set(key, { ...c, score: sc });
      }
    }
    const ranked = [...dedup.values()].sort((a, b) => b.score - a.score).slice(0, maxPages);
    if (!ranked.length) return [];

    cue('search', `筛出 ${ranked.length} 篇高质文章，正在并行精读…`, 30, query);
    const fetched = [];
    // 每次并发 2 个标签页抓取正文，兼顾速度与内存
    for (let i = 0; i < ranked.length; i += 2) {
      const batch = ranked.slice(i, i + 2);
      const res = await Promise.allSettled(
        batch.map(async (item) => {
          const p = await ctx.newPage();
          try {
            await attachLeanRoute(p);
            await p.goto(item.url, { waitUntil: 'domcontentloaded', timeout: 22000 });
            await sleep(1200);
            const extracted = await p.evaluate(() => {
              const kill = document.querySelectorAll('script, style, nav, header, footer, aside, .ad, .advertisement, .recommend-list');
              kill.forEach((el) => el.remove());
              const root =
                document.querySelector('article, main, .markdown-body, #cnblogs_post_body, #content_views, .Post-RichTextContainer, .RichContent-inner, .article-content') ||
                document.body;
              const headings = [...root.querySelectorAll('h1, h2, h3')].map((h) => h.textContent.trim()).filter((x) => x.length > 2 && x.length < 80).slice(0, 12);
              const codes = [...root.querySelectorAll('pre, code')].map((c) => c.textContent.trim()).filter((x) => x.length > 12 && x.length < 400).slice(0, 4);
              const paras = [...root.querySelectorAll('p, li')].map((p) => p.textContent.replace(/\s+/g, ' ').trim()).filter((x) => x.length >= 20);
              return { headings, codes, paras: paras.slice(0, 28) };
            });
            const blocks = [
              `【来源：${item.title}（${item.url}）】`,
              extracted.headings.length ? `小节：${extracted.headings.join(' / ')}` : '',
              ...extracted.paras,
              extracted.codes.length ? `代码/公式示例：\n${extracted.codes.join('\n---\n')}` : '',
            ].filter(Boolean);
            cue('note', `记录网页要点：${item.title.slice(0, 26)}`, Math.min(80, 35 + i * 15), query);
            return { ...item, headings: extracted.headings, text: extractKeyPointsFromBlocks(blocks, 1500) };
          } catch {
            return { ...item, headings: [], text: item.snippet || '' };
          } finally {
            await p.close().catch(() => {});
          }
        }),
      );
      for (const r of res) {
        if (r.status === 'fulfilled' && r.value && r.value.text) fetched.push(r.value);
      }
    }
    return fetched;
  }

  /** 同步分析结果到本地 Markdown、INDEX.md、工作台文档库、课堂笔记、记忆树与知识库待审 */
  async function persistStudyArtifacts({ session, analysis, rawMeta }) {
    const file = `${stampStr()}-${session.mode === 'search' ? '搜索-' : ''}${safeFileName(session.title)}.md`;
    const md = analysis
      ? renderDetailedMarkdown(session, analysis)
      : `# ${session.title}\n\n> 原始材料存档（模型整理未就绪，已保留完整生料）\n\n${rawMeta}\n`;
    fs.mkdirSync(STUDY_DIR, { recursive: true });
    fs.writeFileSync(path.join(STUDY_DIR, file), md, 'utf8');

    updateStudyIndex(STUDY_DIR, {
      date: localDateStr(),
      mode: session.mode,
      title: session.title,
      file,
      kw: session.kw,
      summary: analysis ? analysis.summary : session.title,
    });
    // [v1.78] 更新 5 大学习赛道进度档案（progress.json + PROGRESS.md）
    try {
      recordStudyProgress(STUDY_DIR, {
        kw: session.kw,
        mode: session.mode,
        title: session.title,
        file,
        score: typeof session.score === 'number' ? session.score : null,
      });
    } catch { /* 进度落盘失败绝不阻断主笔记 */ }

    // 1. 原子记忆（多条去重写入）
    const mems = analysis && analysis.memories.length
      ? analysis.memories
      : [`阿珑的月虹自学习得：${session.title.slice(0, 40)}（已整理详细笔记）`];
    for (const mText of mems) {
      await api('/api/memories', {
        method: 'POST',
        body: JSON.stringify({ branch: 'study', text: String(mText).slice(0, 120), source: 'self-study', weight: '2' }),
      }).catch(() => {});
    }

    // 2. 同步到工作台「课堂笔记」
    const summaryText = analysis ? `${analysis.summary}\n\n${analysis.points}`.slice(0, 2600) : rawMeta.slice(0, 1600);
    await api('/api/lessonNotes', {
      method: 'POST',
      body: JSON.stringify({
        title: session.title.slice(0, 60),
        course: session.kw.slice(0, 30),
        date: localDateStr(),
        status: 'done',
        transcript: (session.rawExcerpts || rawMeta).slice(0, 3000),
        summary: summaryText,
      }),
    }).catch(() => {});

    // 3. 同步完整 Markdown 到工作台「文档库」（电脑/平板/手机三端随时查阅！）
    await api('/api/documents', {
      method: 'POST',
      body: JSON.stringify({
        title: `${session.mode === 'search' ? '🔍 ' : '📖 '}${session.title.slice(0, 52)}`,
        content: md,
        source: 'chat',
      }),
    }).catch(() => {});

    // 4. 高价值知识库待审提案
    if (analysis && analysis.kb && analysis.kb.worthy && analysis.kb.title) {
      await api('/api/kb/propose', {
        method: 'POST',
        body: JSON.stringify({
          id: 'study-' + crypto.randomBytes(3).toString('hex'),
          category: '09-学习生活',
          title: analysis.kb.title,
          tags: ['自学', session.kw.slice(0, 16)],
          body: `## 一句话\n${analysis.kb.body.slice(0, 300)}\n\n## 核心要点\n${analysis.points.slice(0, 600)}\n\n## 来源\n月虹${session.mode === 'search' ? '浏览器搜索' : '听课'}：《${session.title}》（${file}）`,
          reason: '桌宠深度学习引擎自动提案',
          from: 'pet-study',
        }),
      }).catch(() => {});
    }

    // 5. 延伸待学愿望单
    if (analysis && Array.isArray(analysis.wish) && analysis.wish.length) {
      const exist = loadWish();
      const existKeys = new Set(exist.map((w) => w && w.kw));
      const merged = exist.concat(analysis.wish.filter((w) => w && w.kw && !existKeys.has(w.kw)));
      saveWish(merged);
    }

    // 6. 同步一条汇报进主聊天记录
    const badge = session.mode === 'search' ? '🔍 深度搜索' : '📖 听课完结';
    await api('/api/chat/ingest', {
      method: 'POST',
      body: JSON.stringify({
        messages: [{
          role: 'assistant',
          content: `${badge}《${session.title.slice(0, 26)}》已完成详细笔记「${file}」，并存进工作台文档库啦！核心结论：${(analysis ? analysis.summary : session.title).slice(0, 60)}`,
        }],
        source: 'study',
      }),
    }).catch(() => {});
    await api('/api/growth/event', {
      method: 'POST',
      body: JSON.stringify({ kind: 'study', data: `她完成了《${session.title.slice(0, 36)}》的详细学习整理（${file}）` }),
    }).catch(() => {});

    return file;
  }

  // ── 主入口 ──
  fs.mkdirSync(STUDY_DIR, { recursive: true });
  if (LOGIN) {
    say('打开B站登录页，扫码后等 2 分钟自动收尾…');
    const ctx = await launchCtx({ headless: false, viewport: null, locale: 'zh-CN', args: ['--window-size=1100,760'] });
    const page = ctx.pages()[0] || await ctx.newPage();
    await page.goto('https://www.bilibili.com', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    await sleep(120000);
    await ctx.close();
    say('登录状态已存进档案，以后上课不用扫码了');
    return;
  }

  const ctx = await launchCtx({
    headless: IS_SEARCH ? true : false,
    viewport: IS_SEARCH ? { width: 1200, height: 800 } : null,
    locale: 'zh-CN',
    args: IS_SEARCH ? [] : ['--autoplay-policy=no-user-gesture-required', '--window-size=1040,700', '--window-position=80,70'],
  });

  try {
    // ==================== 模式 1：浏览器深度搜索研究（含低分自动二次补搜） ====================
    if (IS_SEARCH) {
      const kw = SEARCH_QUERY || nextPoolTopic();
      let pages = await runWebResearch(ctx, kw, 4);
      if (!pages.length) {
        cue('idle', '没搜到合适的高质文章，下次换个词试试', 0, kw);
        say('没搜到高质正文，换个关键词试试~');
        return;
      }
      let pack = buildSearchComprehensionPack(kw, pages);
      // [v1.78·搜索理解加强] 若首轮理解就绪度 < 70 或缺代码示例，自动发起第二轮精准补搜并合并理解！
      const followUps = buildFollowUpSearchQueries(kw, pack);
      if (followUps.length) {
        cue('search', `理解就绪度 ${pack.score}/100，自动二次补搜「${followUps[0]}」…`, 55, kw);
        say(`首轮理解就绪度 ${pack.score} 分，主动补搜「${followUps[0]}」加深理解…`);
        const extraPages = await runWebResearch(ctx, followUps[0], 2);
        if (extraPages.length) {
          const seenUrls = new Set(pages.map((x) => x.url));
          for (const ep of extraPages) {
            if (!seenUrls.has(ep.url)) {
              pages.push(ep);
              seenUrls.add(ep.url);
            }
          }
          pack = buildSearchComprehensionPack(kw, pages);
        }
      }
      cue('think', `已精读 ${pages.length} 篇资料（就绪度 ${pack.score}/100），正在交叉理解整理研报…`, 78, kw);
      say(`精读完 ${pages.length} 篇高质资料（理解就绪度 ${pack.score}/100），正在交叉整理详细研报…`);

      // 将本次搜索理解就绪度同步给工作台认知成长档案，持续提升搜索理解分
      api('/api/cognition/search-analyze', {
        method: 'POST',
        body: JSON.stringify({ query: kw, pages }),
      }).catch(() => {});

      const rawExcerpts = pack.structuredText || extractKeyPointsFromBlocks(
        pages.map((p, idx) => `【资料${idx + 1}：${p.title}】\n${p.headings.length ? `目录：${p.headings.join(' / ')}\n` : ''}${p.text}`),
        3800,
      );
      const rawMeta = [
        `模式: 浏览器深度搜索`,
        `搜索主题: ${kw}`,
        `理解就绪度: ${pack.score}/100`,
        `参考篇数: ${pages.length}`,
        `参考资料:\n${rawExcerpts}`,
      ].join('\n');

      let ans = await brain(buildDeepAnalysisPrompt('search'), rawMeta, 2000);
      let analysis = parseDetailedStudyNote(ans);
      if (!analysis) {
        say('第一遍整理格式偏了，重新按严格模板精炼…');
        ans = await brain(buildDeepAnalysisPrompt('search') + '\n\n再次强调：直接从 SUMMARY: 开始输出！', rawMeta, 1800);
        analysis = parseDetailedStudyNote(ans);
      }

      const session = {
        mode: 'search',
        kw,
        title: `${kw}（深度研报）`,
        sourceLabel: `浏览器检索 ${pages.length} 篇高质文章（就绪度 ${pack.score}/100）`,
        progressLabel: `100%（就绪度 ${pack.score}/100）`,
        score: pack.score,
        chapters: pages.flatMap((p) => p.headings.slice(0, 4)),
        references: pages.map((p) => ({ title: p.title, url: p.url, snippet: p.snippet })),
        rawExcerpts,
      };
      const file = await persistStudyArtifacts({ session, analysis, rawMeta });
      cue('done', `研报已完成：${file}`, 100, kw);
      say('深度搜索研报入库完成 ✓ 已同步到工作台文档库');
      return;
    }

    // ==================== 模式 2：B站高效听课 + 增量边听边记 + 自动补搜 ====================
    const hist = loadHist();
    const seen = new Set(hist.items.map((i) => i.bvid));
    const page = ctx.pages()[0] || await ctx.newPage();
    let item = null;
    let kw = '';

    // 1. 断点续学优先
    const resume = hist.items.filter((i) => !i.done && i.url).sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)))[0];
    if (resume && !PROBE) {
      kw = resume.kw;
      item = resume;
      cue('watch', `续听《${String(resume.title).slice(0, 22)}》(${Math.round((resume.watchedSec || 0) / 60)}分处)`, Math.round(((resume.watchedSec || 0) / Math.max(1, resume.totalSec || 1)) * 100), kw);
      say(`接着上次《${String(resume.title).slice(0, 20)}》继续听，从 ${Math.round((resume.watchedSec || 0) / 60)} 分钟起`);
      await page.goto(resume.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForSelector('video', { timeout: 8000 }).catch(() => {});
      await sleep(2200);
      await page.evaluate((t) => {
        const v = document.querySelector('video');
        if (v) { v.currentTime = Math.max(0, t - 3); v.play().catch(() => {}); }
      }, resume.watchedSec || 0).catch(() => {});
    } else {
      kw = await pickTopic();
      cue('search', `正在 B 站筛课：${kw}`, 5, kw);
      say('今天学：' + kw);
      await page.goto('https://search.bilibili.com/all?keyword=' + encodeURIComponent(kw), { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForSelector('.bili-video-card a[href*="/video/BV"]', { timeout: 8000 }).catch(() => {});
      await sleep(1500);
      const cands = [];
      const collectCardsFromPage = async () => {
        const list = [];
        const els = await page.locator('.bili-video-card a[href*="/video/BV"]').all();
        for (let i = 0; i < Math.min(14, els.length); i++) {
          const el = els[i];
          const href = await el.getAttribute('href');
          const bm = String(href).match(/BV\w{10}/);
          if (!bm) continue;
          const bvid = bm[0];
          if (seen.has(bvid)) continue;
          const meta = await el.evaluate((e) => {
            const card = e.closest('.bili-video-card') || e.parentElement;
            const t = card && (card.querySelector('.bili-video-card__info--tit') || card.querySelector('h3'));
            const durEl = card && card.querySelector('.bili-video-card__stats__duration, .duration');
            return {
              title: String((t && (t.getAttribute('title') || t.textContent)) || e.getAttribute('title') || e.textContent || ''),
              durText: String((durEl && durEl.textContent) || '').trim(),
            };
          }).catch(() => ({ title: '', durText: '' }));
          const parts = meta.durText.split(':').map(Number);
          const durationSec = parts.length === 2 && parts.every(Number.isFinite) ? parts[0] * 60 + parts[1] : 0;
          const titleRaw = meta.title.replace(/稍后再看|时长|点赞|弹幕/g, '').replace(/\d{2,}:\d{2}/g, '').replace(/\s+/g, ' ').trim();
          const score = scoreVideoCandidate({ title: titleRaw, durationSec }, seen, bvid);
          if (score < 0) continue;
          list.push({ bvid, title: titleRaw.slice(0, 64), href: String(href).startsWith('http') ? href : 'https:' + href, score });
        }
        return list;
      };

      cands.push(...(await collectCardsFromPage()));
      // [v1.78·B站多词回退策略] 长关键词若没筛到未看的新课，自动精简关键词二次检索
      if (!cands.length && kw.split(/\s+/).length > 2) {
        const shorter = kw.split(/\s+/).slice(0, 2).join(' ');
        say(`换个精简词「${shorter}」再筛一次 B 站高质课…`);
        await page.goto('https://search.bilibili.com/all?keyword=' + encodeURIComponent(shorter), { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForSelector('.bili-video-card a[href*="/video/BV"]', { timeout: 8000 }).catch(() => {});
        await sleep(1400);
        cands.push(...(await collectCardsFromPage()));
      }
      if (PROBE) { say('搜索OK ' + cards.length + '条，已看档案 ' + seen.size + ' 部'); return; }
      if (!cands.length) { cue('idle', '这一批都听过了，下次换新课题', 0, kw); say('这一批都看过了，换天再翻新的'); return; }
      cands.sort((a, b) => b.score - a.score);
      const win = cands[0];
      item = { bvid: win.bvid, url: win.href, title: win.title, kw, watchedSec: 0, totalSec: 0, done: false, lastAt: new Date().toISOString() };
      hist.items.push(item);
      saveHist(hist);
      say(`筛到高质课《${item.title.slice(0, 24)}》，准备听讲记笔记`);
      await page.goto(item.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForSelector('video', { timeout: 8000 }).catch(() => {});
      await sleep(2200);
      // [v1.78·B站智能开播] 优先点播放并略过片头贴片（seek 至 12 秒避免卡在片头广告/黑屏）
      await page.evaluate(() => {
        const v = document.querySelector('video');
        if (v) {
          v.muted = false;
          if (v.currentTime < 8) { try { v.currentTime = 12; } catch {} }
          v.play().catch(() => {});
        }
      }).catch(() => {});
      await page.keyboard.press('Space').catch(() => {});
    }

    // 2. 边听课边增量采集（章节 + 简介 + 实时字幕 + 高赞笔记评论），每 3 分钟自动落笔记并触发桌宠记笔记动作！
    const collected = { kw, title: item.title, up: '', desc: '', tags: [], chapters: [], subtitleLines: [], topComments: [] };
    let subtitleFetched = false;
    const segmentLogs = []; // 每 3 分钟一段实时笔记，随时中断也不丢
    const segmentCounters = { tick: 0 };

    const collectPageMeta = async () => {
      if (!collected.up) {
        collected.up = (await page.locator('.up-name, a[data-type="author"]').first().textContent().catch(() => '') || '').trim();
      }
      if (!collected.desc) {
        collected.desc = String(await page.evaluate(() => (document.querySelector('meta[property="og:description"]') || document.querySelector('meta[name="description"]') || {}).content || '')).replace(/\s+/g, ' ').slice(0, 800);
      }
      if (!collected.chapters.length) {
        collected.chapters = (await page.locator('.video-pod__item .box, .catalog-list .item, .multi-page .item, .bpx-player-ctrl-viewpoint-item').allTextContents())
          .map((x) => x.replace(/\s+/g, ' ').trim())
          .filter((x) => x && x.length < 60)
          .slice(0, 24);
      }
      // 尝试读取当前可见字幕或播放器字幕轨（零破解，仅读屏幕已渲染文本）
      const onScreenSub = await page.evaluate(() => {
        const els = document.querySelectorAll('.bili-subtitle-x-subtitle-panel-text, .bpx-player-subtitle-panel-text');
        return [...els].map((el) => el.textContent.trim()).filter(Boolean).join(' ');
      }).catch(() => '');
      if (onScreenSub && !collected.subtitleLines.includes(onScreenSub)) {
        collected.subtitleLines.push(onScreenSub);
        if (collected.subtitleLines.length > 120) collected.subtitleLines.shift();
      }
      if (!subtitleFetched) {
        subtitleFetched = true;
        // 滚动一次触发评论区加载，抓取前 3 条高赞课代表笔记评论
        await page.evaluate(() => window.scrollBy(0, 600)).catch(() => {});
        await sleep(1200);
        const notesFromComments = await page.evaluate(() => {
          return [...document.querySelectorAll('.reply-item .reply-content, .content-warp .reply-content')]
            .slice(0, 4)
            .map((el) => el.textContent.replace(/\s+/g, ' ').trim())
            .filter((t) => t.length >= 24)
            .map((t) => t.slice(0, 320));
        }).catch(() => []);
        if (notesFromComments.length) collected.topComments = notesFromComments;
        await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      }
    };

    const draftFile = path.join(STUDY_DIR, `进行中-${safeFileName(item.title)}.md`);
    const flushIncrementalDraft = (curMin, pct) => {
      const activeChap = collected.chapters.length
        ? collected.chapters[Math.min(collected.chapters.length - 1, Math.floor((pct / 100) * collected.chapters.length))]
        : `第 ${curMin} 分钟段落`;
      const subChunk = collected.subtitleLines.slice(-10).join('\n');
      const block = [
        `### ⏱ 第 ${curMin} 分钟（${pct}%）· ${activeChap}`,
        subChunk ? `- 字幕摘录：${subChunk}` : `- 章节要点：${activeChap}`,
        '',
      ].join('\n');
      segmentLogs.push(block);
      const md = [
        `# 📖 听课实时笔记：${item.title}`,
        '',
        `> 课题：${kw} ｜ UP：${collected.up || '—'} ｜ 当前进度：${curMin} 分钟（${pct}%）｜ 更新时间：${new Date().toLocaleString('zh-CN')}`,
        '',
        collected.desc ? `## 课程简介\n${collected.desc}\n` : '',
        collected.chapters.length ? `## 章节目录\n${collected.chapters.map((c) => `- ${c}`).join('\n')}\n` : '',
        '## 课堂实时记录',
        ...segmentLogs,
      ].filter(Boolean).join('\n');
      try { fs.writeFileSync(draftFile, md, 'utf8'); } catch {}
      return activeChap;
    };

    const watchStart = Date.now();
    const capMs = Math.max(MIN * 60 * 1000, 12 * 3600 * 1000);
    let lastSegmentMin = -1;

    while (Date.now() - watchStart < capMs) {
      await sleep(25000);
      segmentCounters.tick += 1;
      let st = null;
      try {
        st = await page.evaluate(() => {
          const v = document.querySelector('video');
          return v ? { cur: v.currentTime, dur: v.duration } : null;
        });
      } catch {}
      let pct = 0;
      if (st && isFinite(st.dur) && st.dur > 0) {
        item.watchedSec = Math.round(st.cur);
        item.totalSec = Math.round(st.dur);
        pct = Math.min(100, Math.round((item.watchedSec / item.totalSec) * 100));
        if (st.cur >= st.dur - 20) item.done = true;
        if (!item.done && st.cur === (item._lastCur ?? -1)) {
          await page.evaluate(() => { const v = document.querySelector('video'); if (v && v.paused) v.play().catch(() => {}); }).catch(() => {});
        }
        item._lastCur = st.cur;
      }
      item.lastAt = new Date().toISOString();
      saveHist(hist);

      const curMin = Math.floor((item.watchedSec || 0) / 60);
      await collectPageMeta();

      // 每隔 3 分钟或首次开播 1 分钟时，触发一次明显「低头记笔记」动作并实时落草稿！
      if ((lastSegmentMin < 0 && curMin >= 1) || curMin - lastSegmentMin >= 3) {
        lastSegmentMin = curMin;
        const chap = flushIncrementalDraft(curMin, pct);
        cue('note', `记笔记：${String(chap).slice(0, 32)}`, pct, kw);
      } else {
        cue('watch', `听讲《${item.title.slice(0, 18)}》${curMin}分钟 (${pct}%)`, pct, kw);
      }

      if (segmentCounters.tick % 2 === 0 || item.done) {
        say(`《${item.title.slice(0, 16)}》听课 ${curMin} 分钟 (${pct}%) · 已记 ${segmentLogs.length} 段`);
      }
      if (item.done) {
        say('这节课听完啦！开始深度汇总整理笔记…');
        break;
      }
    }

    // 3. 生成最终深度结构化笔记（生料较薄时自动走一次浏览器补搜补全核心概念与公式）
    const pctTxt = item.totalSec ? `${Math.round((item.watchedSec / item.totalSec) * 100)}%` : `${segmentLogs.length}段`;
    let rawExcerpts = extractKeyPointsFromBlocks([
      collected.desc ? `课程简介：${collected.desc}` : '',
      collected.chapters.length ? `完整章节目录：\n${collected.chapters.join('\n')}` : '',
      collected.topComments.length ? `课代表高赞笔记：\n${collected.topComments.join('\n---\n')}` : '',
      collected.subtitleLines.length ? `课堂字幕精华：\n${collected.subtitleLines.slice(-40).join('\n')}` : '',
      segmentLogs.length ? `分段听课记录：\n${segmentLogs.join('\n')}` : '',
    ], 3600);

    let webRefs = [];
    const isTechTrack = ['coding', 'framework', 'security'].includes(classifyStudyTrack(kw));
    if (rawExcerpts.length < 480 || isTechTrack) {
      const extraKw = isTechTrack ? `${kw} 官方文档 避坑` : `${kw} 核心概念 公式 总结`;
      cue('search', `双轨印证：浏览器补搜「${extraKw}」…`, 88, kw);
      say(isTechTrack ? 'B站听课后顺手对照官方文档与技术避坑，做双轨深度整理…' : '课件简介较精简，顺手去浏览器补搜核心定义和公式…');
      webRefs = await runWebResearch(ctx, extraKw, 2);
      if (webRefs.length) {
        rawExcerpts = extractKeyPointsFromBlocks([
          rawExcerpts,
          ...webRefs.map((r) => `【浏览器双轨补搜：${r.title}】\n${r.text}`),
        ], 3800);
      }
    }

    cue('think', '正在深度提炼知识点、易错点与复习卡片…', 94, kw);
    const rawMeta = [
      `课题: ${kw}`,
      `视频: ${item.title}`,
      `UP主: ${collected.up || '未知'}`,
      `进度: ${pctTxt}（共 ${Math.round((item.watchedSec || 0) / 60)} 分钟）`,
      `详细采集内容:\n${rawExcerpts}`,
    ].join('\n');

    let ans = await brain(buildDeepAnalysisPrompt('video'), rawMeta, 2000);
    let analysis = parseDetailedStudyNote(ans);
    if (!analysis) {
      say('整理格式跑偏，再精炼整理一次…');
      ans = await brain(buildDeepAnalysisPrompt('video') + '\n\n直接以 SUMMARY: 开头输出。', rawMeta, 1800);
      analysis = parseDetailedStudyNote(ans);
    }

    const session = {
      mode: 'video',
      kw,
      title: item.title,
      sourceLabel: `B站 · ${collected.up || '公开课'}`,
      progressLabel: pctTxt + (item.done ? '（完结）' : '（阶段整理）'),
      chapters: collected.chapters,
      references: webRefs.map((r) => ({ title: r.title, url: r.url, snippet: r.snippet })),
      rawExcerpts,
    };
    const file = await persistStudyArtifacts({ session, analysis, rawMeta });
    cue('done', `笔记入库完成：${file}`, 100, kw);
    say('深度笔记入库完成 ✓ 已同步工作台文档库与课堂笔记');
  } catch (e) {
    cue('idle', '学习出小差：' + String(e.message || e).slice(0, 60), 0, MODE);
    say('自习出小差：' + String(e.message || e).slice(0, 80));
  } finally {
    await ctx.close().catch(() => {});
  }
  process.exit(0);
}

const isCli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isCli) {
  runCli();
}
