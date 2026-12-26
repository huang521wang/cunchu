import { useCallback, useEffect, useState } from 'react';
import { pFetch, PIN_KEY } from '../lib/api';

/** 留证截图地址：手机走局域网要口令，img 带不了头，用服务端认的 ?k= 参数 */
const proofSrc = (id: string) => {
  const pin = typeof localStorage !== 'undefined' ? localStorage.getItem(PIN_KEY) : '';
  return `/api/xxt/proof/${id}` + (pin ? `?k=${encodeURIComponent(pin)}` : '');
};

/**
 * 学习通桥（新通道版）：Cookie 直连只读同步 → 按勾选课程同步 → 作业自动草稿
 * → 读题干/重做 → 「帮我提交」按两下才真交（红线：停在确认之后、附件拍照类不代交）。
 * 备用邮箱桥保留在下面配置区（校园 163 已停用，QQ 邮箱可用）。
 */

interface XxtCfg {
  enabled: boolean;
  host: string;
  user: string;
  authCodeSet: boolean;
  lastUid: number;
  lastError: string;
  lastPollAt: number;
}
interface Notice {
  id: string;
  kind: string;
  course: string;
  title: string;
  due: string;
  at: number;
}
/** GET /api/xxt/homeworks 摘要 */
interface Hw {
  id: string;
  title: string;
  course: string;
  due: string;
  status: string;
  needUpload: boolean;
  hasDraft: boolean;
  readAt: number;
  draftLen: number;
  requirementLen: number;
  hasProof: boolean;
  submitHint: string;
  submittedAt: number;
  updatedAt: number;
}
/** GET /api/xxt/homeworks/:id 全文 */
interface HwDetail extends Hw {
  requirement?: string;
  draft?: string;
  note?: string;
  proof?: string;
  extId?: string;
}
interface Course {
  name?: string;
  courseid?: string;
  clazzid?: string;
  stats: { total: number; pending: number; submitted: number };
}

const KIND_ICON: Record<string, string> = { homework: '📕', exam: '📝', checkin: '⏰', grade: '🎯', other: '🔔' };
const STATUS_CHIP: Record<string, { label: string; cls: string }> = {
  new: { label: '制作中…', cls: 'chip-blue' },
  drafted: { label: '草稿好了', cls: 'chip-mint' },
  confirmed: { label: '已确认', cls: 'chip-pink' },
  failed: { label: '没做成', cls: 'chip-gray' },
  reading: { label: '读题中…', cls: 'chip-blue' },
  read_failed: { label: '读题失败', cls: 'chip-gray' },
  submitting: { label: '提交中…', cls: 'chip-blue' },
  submitted: { label: '已提交 ✓', cls: 'chip-mint' },
  submit_failed: { label: '提交没成', cls: 'chip-gray' },
};

interface DirectStatus {
  status: string;
  connected: boolean;
  lastSyncAt: number;
  syncMsg: string;
  seen: number;
  loginBusy: boolean;
  syncing: boolean;
}

interface DiagnoseReport {
  ok: boolean;
  overall: 'healthy' | 'need_login' | 'degraded' | 'disconnected';
  verdict: string;
  checks: Array<{ id: string; label: string; status: 'ok' | 'warn' | 'error'; detail: string }>;
  checkedAt?: number;
}

const courseKey = (c: Course) => (c.courseid ? String(c.courseid) + (c.clazzid ? ':' + c.clazzid : '') : String(c.name || ''));

export default function XxtCard() {
  const [cfg, setCfg] = useState<XxtCfg | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [hwList, setHwList] = useState<Hw[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [coursesAt, setCoursesAt] = useState(0);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [detail, setDetail] = useState<Record<string, HwDetail>>({});
  const [user, setUser] = useState('');
  const [authCode, setAuthCode] = useState('');
  const [host, setHost] = useState('imap.qq.com');
  const [customHost, setCustomHost] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [redoNote, setRedoNote] = useState<Record<string, string>>({});
  const [simMail, setSimMail] = useState('');
  const [direct, setDirect] = useState<DirectStatus | null>(null);
  const [diag, setDiag] = useState<DiagnoseReport | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const j = await (await pFetch('/api/mailwatch')).json();
      setCfg(j.config);
      setNotices(j.notices || []);
      setUser((u) => u || j.config.user || '');
      setHost((h) => h || j.config.host || 'imap.qq.com');
    } catch {
      /* 服务没起就静默 */
    }
    try {
      const j = await (await pFetch('/api/xxt/homeworks')).json();
      setHwList(j.homeworks || []);
    } catch {
      /* ignore */
    }
    try {
      const j = await (await pFetch('/api/xxt/courses')).json();
      setCourses(j.courses || []);
      setCoursesAt(j.coursesAt || 0);
    } catch {
      /* ignore */
    }
    try {
      setDirect(await (await pFetch('/api/xxt/status')).json());
    } catch {
      /* ignore */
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

  /** 展开一行时按需拉全文（题干/草稿/留证） */
  const openHw = async (id: string) => {
    const willOpen = openRow !== id;
    setOpenRow(willOpen ? id : null);
    if (willOpen && !detail[id]) {
      try {
        const j = await (await pFetch(`/api/xxt/homeworks/${id}`)).json();
        if (j.homework) setDetail((d) => ({ ...d, [id]: j.homework }));
      } catch {
        /* 拉不到就只展摘要 */
      }
    }
  };

  const save = async (patch: Record<string, unknown>, pollNow = false) => {
    setBusy(true);
    try {
      const r = await pFetch('/api/mailwatch', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...patch, ...(pollNow ? { pollNow: true } : {}) }),
      });
      const j = await r.json();
      if (pollNow && j.test && j.test.ok) setToast(`已连上邮箱${j.test.count ? `，这轮 ${j.test.count} 条学习通通知` : '，一切正常 ✓'}`);
      else if (pollNow && j.test && !j.test.ok) setToast(`邮箱连接失败：${j.test.error || '看下授权码/网络'}`);
      else if (pollNow) setToast('要填好授权码并打开开关，才能测试连接');
      else setToast('已保存 ✓');
      await load();
    } catch {
      setToast('保存失败：工作台服务没在跑？');
    } finally {
      setBusy(false);
    }
  };

  const refreshOne = async (id: string) => {
    try {
      const j = await (await pFetch(`/api/xxt/homeworks/${id}`)).json();
      if (j.homework) setDetail((d) => ({ ...d, [id]: j.homework }));
    } catch {
      /* ignore */
    }
  };

  const confirmHw = async (h: Hw) => {
    try {
      const j = await (
        await pFetch('/api/xxt/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: h.id }) })
      ).json();
      if (j.ok) {
        setToast('已确认，草稿全文也推送到 QQ 了 ✓');
        await refreshOne(h.id);
        await load();
      } else setToast(j.error || '确认失败');
    } catch {
      setToast('确认失败');
    }
  };

  const redoHw = async (h: Hw) => {
    try {
      await pFetch('/api/xxt/redo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: h.id, note: (redoNote[h.id] || '').trim() }),
      });
      setToast('🔁 已开始按新方向重做，稍等…');
      setTimeout(() => void refreshOne(h.id), 6000);
    } catch {
      setToast('重做启动失败');
    }
  };

  const copyDraft = async (h: HwDetail) => {
    const text = h.draft || '';
    try {
      await navigator.clipboard.writeText(text);
      setToast('全文已复制，去粘贴提交吧 ✓');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      setToast('全文已复制 ✓');
    }
  };

  /* ---- 读题干：钻进作业详情页把老师要求读全，读完自动按全文重做草稿 ---- */
  const [confirmSubmitId, setConfirmSubmitId] = useState<string | null>(null);
  const readHw = async (h: Hw) => {
    setBusy(true);
    try {
      const r = await pFetch('/api/xxt/homework/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: h.id }) });
      const j = await r.json();
      setToast(j.ok ? '🔍 去读题了，读完自动重做草稿，稍等…' : j.error || '读题启动失败');
      setTimeout(() => void refreshOne(h.id), 15000);
    } catch {
      setToast('读题启动失败');
    } finally {
      setBusy(false);
    }
  };

  /* ---- 提交：两次点击确认（第一下变红「真交？」，第二下才真的往学习通交） ---- */
  const submitHw = async (h: Hw) => {
    if (confirmSubmitId !== h.id) {
      setConfirmSubmitId(h.id);
      setToast('再点一次「真交」就替你提交到学习通');
      return;
    }
    setConfirmSubmitId(null);
    setBusy(true);
    try {
      const r = await pFetch('/api/xxt/homework/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: h.id }) });
      const j = await r.json();
      setToast(j.ok ? '🚀 正在提交，几分钟后看状态（交完有截图留证）' : j.error || '提交启动失败');
      setTimeout(() => void refreshOne(h.id), 20000);
    } catch {
      setToast('提交启动失败');
    } finally {
      setBusy(false);
    }
  };

  /* ---- 直连学习通：登录一次，按勾选课程只读同步 ---- */
  const doConnect = async () => {
    setBusy(true);
    try {
      const r = await pFetch('/api/xxt/connect', { method: 'POST' });
      const j = await r.json();
      setToast(j.ok ? '🖥 ' + j.message : j.error || '打开登录窗口失败');
      setTimeout(load, 3000);
    } catch {
      setToast('连不上工作台服务');
    } finally {
      setBusy(false);
    }
  };

  const pickedKeys = courses.map(courseKey).filter((k) => picked[k]);

  const doDirectSync = async () => {
    setBusy(true);
    try {
      const body = pickedKeys.length && pickedKeys.length < courses.length ? { courseids: pickedKeys } : {};
      const r = await pFetch('/api/xxt/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      setToast(j.ok ? `✓ 同步完成：${j.courses} 门课，新通知 ${j.newCount ?? 0} 条` : j.error || j.syncMsg || '同步失败');
      setTimeout(load, 1200);
    } catch {
      setToast('同步请求失败');
    } finally {
      setBusy(false);
    }
  };

  /* ---- v1.78 快速只读连接体检：3 秒内查清 Cookie / 1882 课表门户 / 作业空间是否全通 ---- */
  const doDiagnose = async () => {
    if (diagBusy) return;
    setDiagBusy(true);
    try {
      const r = await pFetch('/api/xxt/diagnose');
      const j = (await r.json()) as DiagnoseReport;
      setDiag(j);
      setToast(j.verdict || '体检完成');
      await load();
    } catch {
      setToast('连接体检失败：工作台服务没在跑？');
    } finally {
      setDiagBusy(false);
    }
  };

  const doDisconnect = async () => {
    try {
      await pFetch('/api/xxt/disconnect', { method: 'POST' });
      setDiag(null);
      setToast('已退出学习通连接 ✓（已入库的作业记录保留）');
      await load();
    } catch {
      setToast('退出失败');
    }
  };

  const selectAllCourses = (on: boolean) => {
    const next: Record<string, boolean> = {};
    for (const c of courses) next[courseKey(c)] = on;
    setPicked(next);
  };

  const DIRECT_LABEL: Record<string, { t: string; cls: string }> = {
    off: { t: '直连：未连接', cls: 'chip-gray' },
    ready: { t: '直连：已连接', cls: 'chip-mint' },
    synced: { t: '直连：已同步', cls: 'chip-mint' },
    need_login: { t: '直连：登录过期，点重连', cls: 'chip-pink' },
    error: { t: '直连：异常', cls: 'chip-gray' },
  };

  const fmtTime = (t: number) => new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  const simulate = async () => {
    if (!simMail.trim()) return;
    setBusy(true);
    try {
      const j = await (
        await pFetch('/api/mailwatch/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: simMail, subject: simMail.split('\n')[0].slice(0, 80) }),
        })
      ).json();
      setToast(j.added ? '✓ 认出来了！已进通知列表（真实邮件同样处理）' : '这封没认出是学习通通知——发我原文我调规则');
      setSimMail('');
      await load();
    } catch {
      setToast('自测失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" data-testid="xxt-card">
      <div className="card-head">
        <span className="card-title">🎓 学习通桥（做作业草稿 · 盯通知）</span>
        {direct && direct.status !== 'off' ? (
          <span className={`chip ${DIRECT_LABEL[direct.status]?.cls || 'chip-gray'}`} data-testid="xxt-direct-state">
            {DIRECT_LABEL[direct.status]?.t || direct.status}
          </span>
        ) : (
          cfg && (
            <span className={`chip ${cfg.enabled ? 'chip-mint' : 'chip-gray'}`} data-testid="xxt-state">
              {cfg.enabled ? '邮箱监听中' : '未连接'}
            </span>
          )
        )}
      </div>

      {/* ⓪ 直连学习通：登录一次，之后只读自动同步（推荐） */}
      <div data-testid="xxt-direct-box" style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || direct?.loginBusy} data-testid="xxt-connect-btn" onClick={() => void doConnect()}>
            {direct?.loginBusy ? '⏳ 等你在浏览器里登录…' : direct?.connected ? '🔄 重连（刷新登录态）' : '🔗 连接学习通（只读）'}
          </button>
          {direct?.connected && (
            <button
              type="button"
              className="btn btn-blue btn-sm"
              disabled={busy || direct?.syncing}
              data-testid="xxt-sync-btn"
              onClick={() => void doDirectSync()}
            >
              {direct?.syncing ? '⏳ 同步中…' : pickedKeys.length && pickedKeys.length < courses.length ? `↻ 按勾选同步（${pickedKeys.length} 门）` : '立即同步一次'}
            </button>
          )}
          {direct?.connected && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy || diagBusy}
              data-testid="xxt-diagnose-btn"
              onClick={() => void doDiagnose()}
            >
              {diagBusy ? '⏳ 体检中…' : '🩺 连接体检'}
            </button>
          )}
          {direct?.connected && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} data-testid="xxt-drop-btn" onClick={() => void doDisconnect()}>
              退出连接
            </button>
          )}
        </div>
        {diag && (
          <div
            data-testid="xxt-diagnose-panel"
            style={{
              marginTop: 8,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'var(--pink-mist)',
              fontSize: 12,
              display: 'grid',
              gap: 4,
            }}
          >
            <div style={{ fontWeight: 700 }}>{diag.verdict}</div>
            {diag.checks.map((ck) => (
              <div key={ck.id} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span className={`chip ${ck.status === 'ok' ? 'chip-mint' : ck.status === 'warn' ? 'chip-pink' : 'chip-gray'}`}>
                  {ck.label}
                </span>
                <span className="row-sub">{ck.detail}</span>
              </div>
            ))}
          </div>
        )}
        <div className="row-sub" style={{ marginTop: 4 }}>
          登录后每 30 分钟自动"看"一遍你的课程/作业/考试通知（只读：不提交、不代签、不刷课；提交永远停在你按两下确认之后）。密码只在你自己弹出的浏览器里输，工作台不留存。
          {direct?.syncMsg ? ` · ${direct.syncMsg}` : ''}
          {direct?.lastSyncAt ? ` · 上次同步 ${fmtTime(direct.lastSyncAt)}` : ''}
        </div>
      </div>

      {/* ① 选课勾选：同步只管勾选的课（全勾=全同步） */}
      {courses.length > 0 && (
        <div className="list" style={{ marginBottom: 10 }} data-testid="xxt-courses-box">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }} className="row-sub">
            <span data-testid="xxt-courses-label">📚 选课（勾了的才同步{coursesAt ? ` · 目录更新 ${fmtTime(coursesAt)}` : ''}）</span>
            <button type="button" className="btn btn-ghost btn-sm" data-testid="xxt-course-all" onClick={() => selectAllCourses(true)}>
              全选
            </button>
            <button type="button" className="btn btn-ghost btn-sm" data-testid="xxt-course-none" onClick={() => selectAllCourses(false)}>
              清空
            </button>
          </div>
          {courses.map((c) => {
            const k = courseKey(c);
            return (
              <label className="list-row" key={k} data-testid={`xxt-course-${k}`}>
                <input
                  type="checkbox"
                  className="checkbox"
                  data-testid={`xxt-course-cb-${k}`}
                  checked={!!picked[k]}
                  onChange={(e) => setPicked({ ...picked, [k]: e.target.checked })}
                />
                <span className="text grow">《{c.name || k}》</span>
                <span className="row-sub" data-testid={`xxt-course-stats-${k}`}>
                  {c.stats.total ? `作业 ${c.stats.pending} 待办/${c.stats.total}` : '没抓到作业'}
                  {c.stats.submitted ? ` · 已交 ${c.stats.submitted}` : ''}
                </span>
              </label>
            );
          })}
        </div>
      )}

      {/* ② 通知列表（考试/签到等动态） */}
      {notices.length > 0 && (
        <div className="list" style={{ marginBottom: 10 }} data-testid="xxt-notices">
          {notices.slice(0, 8).map((n) => (
            <div className="list-row" key={n.id} data-testid={`xxt-notice-${n.id}`}>
              <span>{KIND_ICON[n.kind] || '🔔'}</span>
              <span className="text grow">
                {n.course ? `《${n.course}》` : ''}
                {n.title}
                {n.due ? <span className="row-sub"> · 截止 {n.due}</span> : null}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* ③ 作业清单（全量倒序；一行=一份作业，展开看题干/草稿/留证） */}
      <div className="stack" style={{ gap: 8, marginBottom: 10 }}>
        {hwList.length === 0 && <div className="row-sub" data-testid="xxt-hw-empty">还没有作业记录——连上学习通同步一次，作业会自动进来并做草稿。</div>}
        {hwList.map((h) => {
          const chip = STATUS_CHIP[h.status] || STATUS_CHIP.new;
          const open = openRow === h.id;
          const d = detail[h.id];
          return (
            <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }} key={h.id} data-testid={`xxt-hw-${h.id}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="text grow">
                  {h.course ? `《${h.course}》` : ''}
                  {h.title}
                  {h.due ? <span className="row-sub"> · 截止 {h.due}</span> : null}
                </span>
                {!h.readAt && h.status !== 'reading' && <span className="chip chip-gray" data-testid={`xxt-hw-unread-${h.id}`}>题干只有一句话</span>}
                <span className={`chip ${chip.cls}`} data-testid={`xxt-hw-status-${h.id}`}>
                  {chip.label}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-ghost btn-sm" data-testid={`xxt-hw-view-${h.id}`} onClick={() => void openHw(h.id)}>
                  {open ? '收起' : d ? '看详情' : h.hasDraft ? '看草稿' : '展开'}
                </button>
                {h.status !== 'submitted' && h.status !== 'submitting' && (
                  <button
                    type="button"
                    className={`btn btn-sm ${confirmSubmitId === h.id ? 'btn-primary' : 'btn-ghost'}`}
                    data-testid={`xxt-hw-submit-${h.id}`}
                    disabled={!h.hasDraft || h.needUpload || busy}
                    title={h.needUpload ? '这道题要上传文件，得自己动手' : '把草稿填进学习通并交掉（要按两下）'}
                    onClick={() => void submitHw(h)}
                  >
                    {confirmSubmitId === h.id ? '⚠️ 真交？再点一下' : '🚀 帮我提交'}
                  </button>
                )}
              </div>
              {h.submitHint && <div className="row-sub" data-testid={`xxt-hw-hint-${h.id}`}>💡 {h.submitHint}</div>}
              {open && (
                <div className="stack" style={{ gap: 8 }} data-testid={`xxt-hw-detail-${h.id}`}>
                  {!d && <div className="row-sub">正在取全文…</div>}
                  {d && (
                    <>
                      <div>
                        <div className="row-sub" data-testid={`xxt-hw-req-label-${h.id}`}>
                          📖 老师要求{d.readAt ? `（${fmtTime(d.readAt)} 读到原文）` : '（同步抓到的一句话）'}
                        </div>
                        <div className="think" style={{ whiteSpace: 'pre-wrap' }}>{d.requirement || '（题干没抓到内容，点「读题目」去详情页看老师原文）'}</div>
                      </div>
                      {d.draft && (
                        <div>
                          <div className="row-sub">✍️ 草稿全文</div>
                          <div className="think" style={{ whiteSpace: 'pre-wrap' }} data-testid={`xxt-hw-draft-${h.id}`}>
                            {d.draft}
                          </div>
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-blue btn-sm" data-testid={`xxt-hw-copy-${h.id}`} disabled={!d.draft} onClick={() => void copyDraft(d)}>
                          📋 复制全文
                        </button>
                        <button type="button" className="btn btn-primary btn-sm" data-testid={`xxt-hw-confirm-${h.id}`} disabled={!d.draft || h.status === 'confirmed'} onClick={() => void confirmHw(h)}>
                          {h.status === 'confirmed' ? '已确认 ✓' : '✓ 确认这版'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          data-testid={`xxt-hw-read-${h.id}`}
                          disabled={h.status === 'reading' || h.status === 'submitting'}
                          onClick={() => void readHw(h)}
                        >
                          {h.status === 'reading' ? '🔍 读题中…' : '🔍 读题目'}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" data-testid={`xxt-hw-redo-${h.id}`} onClick={() => void redoHw(h)}>
                          🔁 重做
                        </button>
                        <input
                          className="input"
                          style={{ flex: 1, minWidth: 140 }}
                          placeholder="重做方向（如：少点字、别写例子）"
                          value={redoNote[h.id] || ''}
                          onChange={(e) => setRedoNote({ ...redoNote, [h.id]: e.target.value })}
                        />
                      </div>
                      {h.status === 'submitted' && (
                        <div className="row-sub" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span>📸 交完的留证截图{d.submittedAt || h.submittedAt ? ` · ${fmtTime(d.submittedAt || h.submittedAt)}` : ''}</span>
                          {h.hasProof && <img className="xxt-proof" data-testid={`xxt-hw-proof-${h.id}`} src={proofSrc(h.id)} alt="提交留证截图" style={{ maxWidth: 260, borderRadius: 10 }} />}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ④ 备用邮箱桥（校园 163 被网易封第三方，已停用；QQ 邮箱可用） */}
      <div style={{ marginBottom: 8 }} data-testid="xxt-mail-legacy">
        <div className="row-sub" style={{ marginBottom: 4 }}>📧 备用：邮箱通知桥（直连之外的第二条腿；校园 163 已停用，QQ 邮箱可用）</div>
        <div className="input-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <select className="input" style={{ maxWidth: 130 }} value={host} onChange={(e) => setHost(e.target.value)} data-testid="xxt-host">
            <option value="imap.qq.com">QQ 邮箱</option>
            <option value="imap.163.com">163 邮箱（已被封，停用）</option>
            <option value="imap.126.com">126 邮箱</option>
            <option value="custom">其他/学校邮箱</option>
          </select>
          {host === 'custom' && (
            <input
              className="input"
              style={{ maxWidth: 190 }}
              placeholder="IMAP 服务器（问邮箱客服要）"
              value={customHost}
              onChange={(e) => setCustomHost(e.target.value)}
              data-testid="xxt-customhost"
            />
          )}
          <input className="input" style={{ flex: 1, minWidth: 160 }} placeholder="绑定学习通的邮箱（如 123@qq.com）" value={user} onChange={(e) => setUser(e.target.value)} data-testid="xxt-user" />
          <input
            className="input"
            style={{ flex: 1, minWidth: 150 }}
            placeholder={cfg?.authCodeSet ? '授权码已存（输入新的可替换）' : '邮箱 IMAP 授权码（不是登录密码）'}
            type="password"
            value={authCode}
            onChange={(e) => setAuthCode(e.target.value)}
            data-testid="xxt-authcode"
          />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-blue btn-sm" disabled={busy} data-testid="xxt-save" onClick={() => void save({ user, host: host === 'custom' ? customHost.trim() : host, ...(authCode.trim() ? { authCode: authCode.trim() } : {}) })}>
            保存配置
          </button>
          <button
            type="button"
            className={`btn btn-sm ${cfg?.enabled ? 'btn-ghost' : 'btn-primary'}`}
            disabled={busy}
            data-testid="xxt-toggle"
            onClick={() => void save({ enabled: !cfg?.enabled })}
          >
            {cfg?.enabled ? '关闭监听' : '开启监听'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} data-testid="xxt-test" onClick={() => void save({ user, host: host === 'custom' ? customHost.trim() : host, ...(authCode.trim() ? { authCode: authCode.trim() } : {}) }, true)}>
            📶 测试收信一次
          </button>
        </div>
        {cfg?.lastError && (
          <div className="text-danger row-sub" style={{ marginTop: 6 }} data-testid="xxt-error">
            上次连接问题：{cfg.lastError}
          </div>
        )}
        {cfg?.lastPollAt ? <div className="row-sub" style={{ marginTop: 4 }}>上次收信：{new Date(cfg.lastPollAt).toLocaleTimeString('zh-CN')}</div> : null}

        {/* 自测解析（不开邮箱也能试） */}
        <details style={{ marginTop: 10 }} data-testid="xxt-sim">
          <summary className="row-sub" data-testid="xxt-sim-toggle">🧪 自测：粘一条学习通通知邮件，看能不能被认出</summary>
          <textarea className="input" rows={3} style={{ marginTop: 6 }} placeholder="粘贴学习通发你的通知邮件原文…" value={simMail} onChange={(e) => setSimMail(e.target.value)} data-testid="xxt-sim-input" />
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} disabled={busy || !simMail.trim()} data-testid="xxt-sim-run" onClick={() => void simulate()}>
            试解析
          </button>
        </details>
      </div>

      {toast && (
        <div className="p-toast" data-testid="xxt-toast">
          {toast}
        </div>
      )}
    </div>
  );
}
