import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { pFetch } from '../lib/api';

/**
 * 课表面板：读 GET /api/xxt/portal 的官方课表（1882 门户，学校数据原样）。
 * 自动更新：后端每 30 分钟跟同步顺带刷新；这里 60 秒轮询展示 + 「立即刷新」手动补拉。
 * 网格按 8 节 × 周一~周日渲染，课程按 courseNo 分色；今天那列高亮。
 */

interface Slot {
  name: string;
  teacher: string;
  location: string;
  begin: number;
  length: number;
  dayOfWeek: number;
  courseNo: string;
}
interface Sched {
  currentWeek: number;
  schoolYear: string;
  days: Record<string, Slot[]>;
}
interface Portal {
  connected: boolean;
  portalStatus: string;
  portalMsg: string;
  scheduleAt: number;
  schedule: Sched | null;
  today: string;
  todayLessons: Slot[];
  noticeCount: number;
}

const DAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const PERIOD_TIMES: Record<number, string> = { 1: '8:00', 3: '10:00', 5: '14:00', 7: '16:00' };
const MAX_PERIOD = 8;

/** today(YYYY-MM-DD) → 本周 7 天的日期串（周一起） */
function weekDates(todayStr: string): string[] {
  const d = new Date(todayStr + 'T12:00:00');
  const dow = d.getDay(); // 0=周日
  const mon = new Date(d);
  mon.setDate(d.getDate() - ((dow + 6) % 7));
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const x = new Date(mon);
    x.setDate(mon.getDate() + i);
    out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`);
  }
  return out;
}

const colorOf = (courseNo: string) => {
  let h = 0;
  for (const ch of courseNo || '') h = (h * 31 + ch.charCodeAt(0)) % 997;
  return `tt-c${h % 6}`;
};

export default function XxtTimetable() {
  const [p, setP] = useState<Portal | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    try {
      setP(await (await pFetch('/api/xxt/portal')).json());
    } catch {
      /* 服务没起就静默 */
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const doRefresh = async () => {
    setRefreshing(true);
    try {
      const r = await pFetch('/api/xxt/portal/refresh', { method: 'POST' });
      const j = await r.json();
      setToast(j.ok ? '✓ 课表已刷新' : `刷新没成：${j.error || j.portalStatus || '稍后再试'}`);
    } catch {
      setToast('刷新请求失败');
    } finally {
      setRefreshing(false);
      await load();
    }
  };

  const days = p?.schedule ? weekDates(p.today) : [];
  const todayCol = p ? days.indexOf(p.today) : -1;
  const lessonsIn = (dateKey: string): Slot[] => (p?.schedule?.days[dateKey] || []);

  // 列内 8 行渲染：起始节→色块（占 length 行），被覆盖的行不画，没课画占位
  const colRows = (dateKey: string) => {
    const ls = lessonsIn(dateKey);
    const startAt = new Map<number, Slot>();
    const covered = new Set<number>();
    for (const l of ls) {
      const b = Math.min(Math.max(1, l.begin || 1), MAX_PERIOD);
      if (startAt.has(b)) continue;
      startAt.set(b, l);
      for (let k = b; k < Math.min(b + Math.max(1, l.length || 1), MAX_PERIOD + 1); k++) covered.add(k);
    }
    const out: ReactNode[] = [];
    for (let i = 1; i <= MAX_PERIOD; i++) {
      const l = startAt.get(i);
      if (l) {
        const span = Math.min(i + Math.max(1, l.length || 1), MAX_PERIOD + 1) - i;
        out.push(
          <div key={i} className={`tt-block ${colorOf(l.courseNo)}`} data-testid={`xxt-tt-${dateKey}-${i}`} style={{ height: `calc(var(--tt-row) * ${span} + ${(span - 1) * 6}px)` }}>
            <div className="tt-bname">{l.name}</div>
            {l.location ? <div className="tt-bmeta">{l.location}</div> : null}
            {l.teacher ? <div className="tt-bmeta">{l.teacher}</div> : null}
          </div>,
        );
      } else if (covered.has(i)) {
        /* 被上面的色块占了，跳过 */
      } else {
        out.push(<div key={i} className="tt-blank" />);
      }
    }
    return out;
  };

  const info = p?.schedule ? `${p.schedule.schoolYear} · 第${p.schedule.currentWeek}周` : '课表';

  return (
    <div className="card" data-testid="xxt-tt-card">
      <div className="card-head">
        <span className="card-title">📅 本周课表</span>
        {p?.schedule ? <span className="chip chip-mint" data-testid="xxt-tt-info">{info} · {DAY_NAMES[new Date(p.today + 'T12:00:00').getDay()]}</span> : null}
        <span className="grow" />
        <button type="button" className="btn btn-blue btn-sm" disabled={refreshing || !p?.connected} data-testid="xxt-tt-refresh" title={p?.connected ? '去教务门户重新拉一次' : '先连接学习通'} onClick={() => void doRefresh()}>
          {refreshing ? '⏳ 刷新中…' : '🔄 立即刷新'}
        </button>
      </div>

      {!p?.schedule ? (
        <div className="row-sub" data-testid="xxt-tt-empty" style={{ lineHeight: 1.9 }}>
          {p?.connected
            ? `课表还没拉到${p.portalMsg ? `：${p.portalMsg}` : '——点上面「立即刷新」试试；之后每次同步都会自动更新。'}`
            : '连上学习通后自动加载学校教务（1882 门户）官方课表，之后每 30 分钟跟同步自动更新，不用手工维护。'}
        </div>
      ) : (
        <>
          <div className="tt-wrap" data-testid="xxt-tt-grid">
            <div className="tt-grid">
              <div className="tt-hours">
                <div className="tt-head-pad" />
                {Array.from({ length: MAX_PERIOD }, (_, i) => i + 1).map((n) => (
                  <div key={n} className="tt-hour">
                    {n}
                    {PERIOD_TIMES[n] ? <span className="tt-hh">{PERIOD_TIMES[n]}</span> : null}
                  </div>
                ))}
              </div>
              {days.map((dk, i) => (
                <div key={dk} className={`tt-col${i === todayCol ? ' tt-col-today' : ''}`} data-testid={`xxt-tt-day-${i}`}>
                  <div className="tt-col-head">
                    {DAY_NAMES[new Date(dk + 'T12:00:00').getDay()]}
                    <span className="tt-date">{dk.slice(5).replace('-', '/')}</span>
                  </div>
                  <div className="tt-col-body">{colRows(dk)}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="row-sub" style={{ marginTop: 6 }} data-testid="xxt-tt-foot">
            今天：{p.todayLessons.length ? p.todayLessons.map((l) => `第${l.begin}节 ${l.name}${l.location ? `@${l.location}` : ''}`).join('、') : '没课'}
            {p.scheduleAt ? ` · 课表更新 ${new Date(p.scheduleAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}
            {p.portalStatus && p.portalStatus !== 'ok' && p.portalMsg ? ` · ⚠️ 最近一次刷新异常（${p.portalMsg}），可点「立即刷新」重试` : ''}
          </div>
        </>
      )}

      {toast && (
        <div className="p-toast" data-testid="xxt-tt-toast">
          {toast}
        </div>
      )}
    </div>
  );
}
