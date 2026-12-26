import { useCallback, useEffect, useState } from 'react';
import { pFetch } from '../lib/api';

/**
 * ============================================================================
 * [v1.77 · 理解力 × 搜索精读 × 编程能力教学培养面板] CognitionCard.tsx
 * ============================================================================
 * 展示柳月虹当前的编程等级、6 维理解力成长条、12 阶实战课程表、搜索理解均分与稳定性指标；
 * 支持阿珑一键「上一节编程实战课」「粘贴代码教她读懂」及开关「后台空闲自动培养」。
 * ============================================================================
 */

interface LessonItem {
  id: string;
  level: number;
  domain: string;
  title: string;
  goal: string;
  done: boolean;
  bestScore: number;
}

interface FrameworkBlueprint {
  id: string;
  name: string;
  stack: string;
  tree: string[];
  skeleton: string;
  checklist: string[];
}

interface CognitionStatus {
  ok: boolean;
  level: number;
  xp: number;
  overallScore: number;
  autoTrain: boolean;
  passedLessons: number;
  totalLessons: number;
  codeReviews: number;
  domains: Record<string, number>;
  searchStats: { total: number; lastScore: number | null; lastQuery: string; avgScore: number | null };
  stability: { totalRequests: number; emptyReplyFallbacks: number; modelFallbacks: number; errors: number; errorRatePct: number };
  curriculum: LessonItem[];
  mistakes: Array<{ id: string; lessonId: string; title: string; feedback: string }>;
}

interface TeachResult {
  lesson: { id: string; level: number; title: string; principle: string; challenge: string };
  studentAnswer: string;
  modelUsed: boolean;
  evaluation: { score: number; passed: boolean; feedback: string; matched: string[]; missed: string[] };
  file: string;
}

interface CodeReviewResult {
  language: string;
  score: number;
  summary: string;
  explanation: string[];
  issues: Array<{ severity: string; title: string; fix: string }>;
  goodHabits: string[];
  aiExplain?: string;
}

const DOMAIN_LABELS: Record<string, string> = {
  syntax: '语法防呆',
  async: '异步并发',
  debug: '排错定位',
  reading: '代码阅读',
  architecture: '架构安全',
  search: '搜索理解',
};

export default function CognitionCard() {
  const [open, setOpen] = useState(false);
  const [subTab, setSubTab] = useState<'train' | 'blueprints'>('train');
  const [status, setStatus] = useState<CognitionStatus | null>(null);
  const [blueprints, setBlueprints] = useState<FrameworkBlueprint[]>([]);
  const [activeBpId, setActiveBpId] = useState<string>('');
  const [teachBusy, setTeachBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [lastTeach, setLastTeach] = useState<TeachResult | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [errInput, setErrInput] = useState('');
  const [reviewRes, setReviewRes] = useState<CodeReviewResult | null>(null);
  const [tip, setTip] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await pFetch('/api/cognition/status');
      if (!r.ok) return;
      const j = (await r.json()) as CognitionStatus;
      if (j && j.ok) setStatus(j);
    } catch {
      /* 离线忽略 */
    }
  }, []);

  const loadBlueprints = useCallback(async () => {
    try {
      const r = await pFetch('/api/cognition/blueprints');
      if (!r.ok) return;
      const j = await r.json().catch(() => null);
      if (j && j.ok && Array.isArray(j.blueprints)) {
        setBlueprints(j.blueprints as FrameworkBlueprint[]);
        setActiveBpId((prev) => prev || j.blueprints[0]?.id || '');
      }
    } catch {
      /* 离线忽略 */
    }
  }, []);

  useEffect(() => {
    void load();
    void loadBlueprints();
  }, [load, loadBlueprints]);

  const runTeach = async (lessonId = '') => {
    if (teachBusy) return;
    setTeachBusy(true);
    setTip('');
    try {
      const r = await pFetch('/api/cognition/teach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lessonId ? { lessonId } : {}),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error((j && j.error) || `教学失败（${r.status}）`);
      setLastTeach(j as TeachResult);
      if (j.summary) setStatus(j.summary);
      setOpen(true);
      setTip(`🎓 已完成 Lv${j.lesson.level}《${j.lesson.title}》，考核 ${j.evaluation.score} 分！`);
    } catch (e) {
      setTip(`⚠️ ${(e as Error).message}`);
    } finally {
      setTeachBusy(false);
    }
  };

  const runCodeReview = async () => {
    if (reviewBusy || (!codeInput.trim() && !errInput.trim())) return;
    setReviewBusy(true);
    setTip('');
    try {
      const r = await pFetch('/api/cognition/review-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codeInput, runOutput: errInput }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error((j && j.error) || `分析失败（${r.status}）`);
      setReviewRes(j as CodeReviewResult);
      if (j.summary && typeof j.summary === 'object' && 'level' in j.summary) {
        setStatus(j.summary as CognitionStatus);
      }
      setTip(`🔍 代码理解完成（${j.score}/100）`);
    } catch (e) {
      setTip(`⚠️ ${(e as Error).message}`);
    } finally {
      setReviewBusy(false);
    }
  };

  const toggleAuto = async (next: boolean) => {
    try {
      const r = await pFetch('/api/cognition/auto-train', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoTrain: next }),
      });
      if (r.ok) {
        setStatus((prev) => (prev ? { ...prev, autoTrain: next } : prev));
        setTip(next ? '🔄 已开启空闲自动培养（每 30 分钟进修 1 课）' : '⏸ 已暂停后台自动培养');
      }
    } catch {
      /* 忽略 */
    }
  };

  return (
    <div
      className="card"
      data-testid="cognition-card"
      style={{ marginTop: 12, minWidth: 0, overflow: 'hidden' }}
    >
      <div
        className="card-head"
        style={{ flexWrap: 'wrap', gap: 8, cursor: 'pointer' }}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="card-title" data-testid="cognition-title">
          🧠 柳月虹 · 编程与理解力培养
        </span>
        <span className="chip" data-testid="cognition-level" style={{ fontSize: 11.5 }}>
          Lv{status?.level ?? 1} · 综合 {status?.overallScore ?? 60} 分 · {status?.passedLessons ?? 0}/{status?.totalLessons ?? 12} 课
        </span>
        <div
          style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="cognition-teach-btn"
            disabled={teachBusy}
            onClick={() => void runTeach('')}
          >
            {teachBusy ? '上课中…' : '🎓 上一节编程课'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="cognition-expand-btn"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? '收起训练台' : '展开课程与代码教学'}
          </button>
        </div>
      </div>

      {tip && (
        <div className="row-sub" data-testid="cognition-tip" style={{ padding: '4px 12px', color: 'var(--pink-deep)', fontWeight: 600 }}>
          {tip}
        </div>
      )}

      {open && (
        <div style={{ padding: '8px 12px 12px', display: 'grid', gap: 10, minWidth: 0 }}>
          {/* 子页签：编程特训台 vs 框架蓝图库 */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${subTab === 'train' ? 'btn-primary' : 'btn-ghost'}`}
              data-testid="cognition-subtab-train"
              onClick={() => setSubTab('train')}
            >
              🎓 编程特训与代码教学
            </button>
            <button
              type="button"
              className={`btn btn-sm ${subTab === 'blueprints' ? 'btn-primary' : 'btn-ghost'}`}
              data-testid="cognition-subtab-blueprints"
              onClick={() => {
                setSubTab('blueprints');
                if (!blueprints.length) void loadBlueprints();
              }}
            >
              🧩 框架代码蓝图库 ({blueprints.length})
            </button>
          </div>

          {subTab === 'blueprints' && (
            <div style={{ display: 'grid', gap: 8, minWidth: 0 }} data-testid="cognition-blueprints-panel">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {blueprints.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    className={`btn btn-sm ${activeBpId === bp.id ? 'btn-primary' : 'btn-ghost'}`}
                    data-testid={`cognition-bp-${bp.id}`}
                    onClick={() => setActiveBpId(bp.id)}
                  >
                    {bp.name}
                  </button>
                ))}
              </div>
              {(() => {
                const cur = blueprints.find((x) => x.id === activeBpId) || blueprints[0];
                if (!cur) return <div className="row-sub">框架蓝图加载中…</div>;
                return (
                  <div style={{ display: 'grid', gap: 8, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <b style={{ fontSize: 13 }}>{cur.name}</b>
                      <span className="chip chip-blue" style={{ fontSize: 11 }}>{cur.stack}</span>
                      <div style={{ marginLeft: 'auto' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          data-testid="cognition-bp-copy"
                          onClick={() => {
                            navigator.clipboard?.writeText(cur.skeleton).catch(() => {});
                            setTip(`📋 已复制「${cur.name}」框架骨架代码`);
                          }}
                        >
                          📋 复制骨架代码
                        </button>
                      </div>
                    </div>
                    <div style={{ background: 'var(--pink-mist)', borderRadius: 10, padding: '8px 10px', fontSize: 12 }}>
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>📁 推荐目录结构</div>
                      <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 11.5, fontFamily: 'monospace' }}>
                        {cur.tree.join('\n')}
                      </pre>
                    </div>
                    <div style={{ background: '#1e1e2e', color: '#e2e8f0', borderRadius: 10, padding: '8px 10px', overflowX: 'auto' }}>
                      <div style={{ fontSize: 11.5, opacity: 0.8, marginBottom: 4 }}>✨ 起步骨架代码（对话写代码时也会自动匹配并引用）</div>
                      <pre style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, fontFamily: 'monospace' }}>{cur.skeleton}</pre>
                    </div>
                    <div style={{ fontSize: 12 }}>
                      <b>🛡️ 稳定与防呆检查清单：</b>
                      {cur.checklist.map((ck, idx) => (
                        <div key={idx} className="row-sub">• {ck}</div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {subTab === 'train' && (
            <>
          {/* 6 维理解力与稳定性概览 */}
          {status && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
              {Object.entries(DOMAIN_LABELS).map(([k, label]) => {
                const v = Number(status.domains?.[k] ?? 55);
                return (
                  <div key={k} style={{ background: 'var(--pink-mist)', borderRadius: 10, padding: '6px 8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                      <span>{label}</span>
                      <b>{v}</b>
                    </div>
                    <div style={{ height: 5, background: 'rgba(0,0,0,.08)', borderRadius: 4, marginTop: 4, overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, v)}%`, height: '100%', background: 'var(--grad)' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 搜索理解力 + 运行稳定性 + 自动培养开关 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 12 }}>
            <span>
              🔍 搜索精读：<b>{status?.searchStats.total ?? 0}</b> 次（均分 {status?.searchStats.avgScore ?? '—'}）
            </span>
            <span>
              👀 代码审查：<b>{status?.codeReviews ?? 0}</b> 次
            </span>
            <span>
              🛡️ 空回兜底：<b>{status?.stability.emptyReplyFallbacks ?? 0}</b> 次 · 异常率 <b>{status?.stability.errorRatePct ?? 0}%</b>
            </span>
            <label style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                data-testid="cognition-auto-toggle"
                checked={status?.autoTrain !== false}
                onChange={(e) => void toggleAuto(e.target.checked)}
              />
              空闲自动进修编程课
            </label>
          </div>

          {/* 最近一次编程实战课考核结果 */}
          {lastTeach && (
            <div
              data-testid="cognition-teach-result"
              style={{
                background: 'var(--blue-soft)',
                borderRadius: 12,
                padding: '8px 10px',
                fontSize: 12,
                display: 'grid',
                gap: 4,
              }}
            >
              <div style={{ fontWeight: 700 }}>
                🎓 Lv{lastTeach.lesson.level} {lastTeach.lesson.title} · {lastTeach.evaluation.score}分（
                {lastTeach.evaluation.passed ? '✅ 通过' : '📝 待复盘'} · {lastTeach.modelUsed ? '本机模型实答' : '离线范例'}）
              </div>
              <div>
                <b>核心原则：</b>
                {lastTeach.lesson.principle}
              </div>
              <div>
                <b>考核题：</b>
                {lastTeach.lesson.challenge}
              </div>
              <div>
                <b>她的作答：</b>
                {lastTeach.studentAnswer.slice(0, 220)}
              </div>
              <div style={{ color: 'var(--pink-deep)', fontWeight: 600 }}>{lastTeach.evaluation.feedback}</div>
            </div>
          )}

          {/* 粘贴代码/报错教她读懂 */}
          <div style={{ display: 'grid', gap: 6, background: 'var(--pink-mist)', borderRadius: 12, padding: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700 }}>🔍 手把手教她读懂代码 / 排错</div>
            <textarea
              className="input"
              rows={3}
              data-testid="cognition-code-input"
              placeholder="贴入任意代码片段（JS/TS/Python/Node/CSS/SQL），她会拆解结构、找边界隐患并给出稳健改法…"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              style={{ width: '100%', resize: 'vertical', fontSize: 12 }}
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                className="input grow"
                data-testid="cognition-err-input"
                placeholder="可选：贴入运行报错日志（如 TypeError / EBUSY）"
                value={errInput}
                onChange={(e) => setErrInput(e.target.value)}
                style={{ fontSize: 12 }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="cognition-review-btn"
                disabled={reviewBusy || (!codeInput.trim() && !errInput.trim())}
                onClick={() => void runCodeReview()}
              >
                {reviewBusy ? '分析中…' : '教她读懂'}
              </button>
            </div>
            {reviewRes && (
              <div data-testid="cognition-review-result" style={{ fontSize: 12, display: 'grid', gap: 3, paddingTop: 4 }}>
                <div style={{ fontWeight: 700 }}>
                  {reviewRes.language} · 理解评分 {reviewRes.score}/100
                </div>
                {reviewRes.explanation.map((line, i) => (
                  <div key={i}>• {line}</div>
                ))}
                {reviewRes.issues.map((iss, i) => (
                  <div key={i} style={{ color: iss.severity === 'high' ? 'var(--danger)' : 'var(--text)' }}>
                    ⚠️ [{iss.severity}] {iss.title}：{iss.fix}
                  </div>
                ))}
                {reviewRes.aiExplain && (
                  <div style={{ background: '#fff', borderRadius: 8, padding: '6px 8px', marginTop: 2 }}>
                    💡 深度讲解：{reviewRes.aiExplain}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 12 阶编程培养课表 */}
          {status && status.curriculum.length > 0 && (
            <div style={{ display: 'grid', gap: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>📚 12 阶编程与代码理解实战课表（点任意一课即可开讲）</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: 6 }}>
                {status.curriculum.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="btn btn-sm"
                    data-testid={`cognition-lesson-${c.id}`}
                    disabled={teachBusy}
                    onClick={() => void runTeach(c.id)}
                    style={{
                      textAlign: 'left',
                      justifyContent: 'space-between',
                      fontSize: 11.5,
                      padding: '5px 8px',
                      borderColor: c.done ? 'var(--mint-deep)' : undefined,
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.done ? '✅' : '○'} L{c.level} {c.title}
                    </span>
                    {c.bestScore > 0 && <b style={{ marginLeft: 4 }}>{c.bestScore}</b>}
                  </button>
                ))}
              </div>
            </div>
          )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
