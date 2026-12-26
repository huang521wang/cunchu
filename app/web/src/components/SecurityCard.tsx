import { useCallback, useEffect, useState } from 'react';
import { pFetch } from '../lib/api';

/**
 * [v1.78·电脑安全与防火墙纯防御守护卡]
 * 严格只读巡检：Windows 防火墙三配置文件、Defender 实时防护、关键端口暴露面、工作台安全响应头与防刷盾
 */
interface SecCheck {
  id: string;
  category: string;
  title: string;
  status: 'ok' | 'warn' | 'info';
  badge: string;
  detail: string;
}

interface SecPort {
  port: number;
  label: string;
  addrs: string[];
  level: 'ok' | 'warn';
  badge: string;
  note: string;
}

interface SecReport {
  ok: boolean;
  score: number;
  grade: string;
  checks: SecCheck[];
  ports: SecPort[];
  recommendations: string[];
  shield?: { blockedCount: number; trackedSources: number };
  checkedAt?: string;
}

export default function SecurityCard() {
  const [report, setReport] = useState<SecReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [expanded, setExpanded] = useState(false);

  const runAudit = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      const r = await pFetch('/api/security/audit');
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.ok) throw new Error((j && j.error) || `安全体检失败（${r.status}）`);
      setReport(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '安全体检读取失败');
    } finally {
      setBusy(false);
    }
  }, [busy]);

  useEffect(() => {
    void runAudit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scoreColor = !report ? '#6b7280' : report.score >= 90 ? '#15803d' : report.score >= 75 ? '#b45309' : '#b91c1c';

  return (
    <div className="card" data-testid="security-card">
      <div className="card-head">
        <span className="card-title">🛡️ 电脑安全与防火墙守护</span>
        <div className="grow" />
        {report && (
          <span
            className="chip"
            style={{ background: `${scoreColor}18`, color: scoreColor, fontWeight: 700 }}
            data-testid="security-score-badge"
          >
            {report.score} 分 · {report.grade}
          </span>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          data-testid="security-audit-btn"
          disabled={busy}
          onClick={() => void runAudit()}
        >
          {busy ? '巡检中…' : '重新体检'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          data-testid="security-expand-btn"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? '收起明细' : '看端口与建议'}
        </button>
      </div>

      <div className="row-sub">
        纯防御只读巡检：自动检查 Windows 防火墙三档配置、Defender 实时保护、关键端口监听面，并已启用工作台全站安全响应头与写接口防刷盾。
      </div>

      {err && (
        <div className="text-danger" style={{ marginTop: 8 }} data-testid="security-error">
          ⚠️ {err}
        </div>
      )}

      {report && (
        <div style={{ marginTop: 10 }}>
          <div className="list" data-testid="security-checks">
            {report.checks.map((c) => (
              <div
                className="list-row"
                key={c.id}
                data-testid={`security-check-${c.id}`}
                style={{ alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}
              >
                <span
                  className={`chip ${c.status === 'ok' ? 'chip-mint' : c.status === 'warn' ? 'chip-pink' : 'chip-gray'}`}
                >
                  {c.badge}
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    {c.title} <span className="row-sub">· {c.category}</span>
                  </div>
                  <div className="row-sub" style={{ marginTop: 2 }}>
                    {c.detail}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {expanded && (
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line, #ece7e1)' }} data-testid="security-details">
              {report.ports.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>🔌 关键端口监听态势</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {report.ports.map((p) => (
                      <span
                        key={p.port}
                        className={`chip ${p.level === 'ok' ? 'chip-mint' : 'chip-pink'}`}
                        title={`${p.label} (${p.addrs.join('/')})：${p.note}`}
                      >
                        :{p.port} {p.label} · {p.addrs.join('/')} ({p.badge})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {report.recommendations.length > 0 && (
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>💡 防御性加固建议（人工自主执行，绝不静默改系统）</div>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0, fontSize: 12.5, lineHeight: 1.65 }}>
                    {report.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.shield && (
                <div className="row-sub" style={{ marginTop: 8 }}>
                  工作台防刷盾：已追踪 {report.shield.trackedSources} 个来源 · 累计拦截异常洪峰 {report.shield.blockedCount} 次
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
