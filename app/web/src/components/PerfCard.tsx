import { useCallback, useEffect, useRef, useState } from 'react';
import { pFetch } from '../lib/api';

/**
 * [v1.78 · 电脑性能发挥与工作台防呆稳定守护卡] PerfCard.tsx
 * 严格遵守零风险、绝不动任何游戏文件、不改系统核心、不写 C 盘的原则。
 */
interface PerfCheck {
  id: string;
  title: string;
  status: 'ok' | 'warn' | 'info';
  badge: string;
  detail: string;
}

interface DiskInfo {
  drive: string;
  totalGB: number;
  freeGB: number;
  freePct: number;
}

interface PerfReport {
  ok: boolean;
  gamingQuietMode: boolean;
  lowMemoryGuard: boolean;
  workbench: { rssMB: number; heapUsedMB: number; uptimeSec: number };
  cpu: { model: string; cores: number; loadPct: number };
  memory: { totalGB: number; usedGB: number; freeGB: number; usedPct: number; level: 'ok' | 'warn' };
  gpu: null | { name: string; vramTotalMB: number; vramUsedMB: number; tempC: number; utilPct: number; powerW: number };
  powerPlan: string;
  disks: DiskInfo[];
  checks: PerfCheck[];
  recommendations: string[];
}

export default function PerfCard() {
  const [report, setReport] = useState<PerfReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [trimBusy, setTrimBusy] = useState(false);
  const [quietBusy, setQuietBusy] = useState(false);
  const lockRef = useRef(false);
  const quietLockRef = useRef(false);
  const [tip, setTip] = useState('');
  const [showTips, setShowTips] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    try {
      const r = await pFetch(`/api/perf/status${refresh ? '?refresh=1' : ''}`);
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.ok) setReport(j as PerfReport);
    } catch {
      /* 离线忽略 */
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const toggleQuiet = async (next: boolean) => {
    if (quietLockRef.current) return;
    quietLockRef.current = true;
    setQuietBusy(true);
    setTip('');
    const prevVal = Boolean(report?.gamingQuietMode);
    setReport((prev) => (prev ? { ...prev, gamingQuietMode: next } : prev));
    try {
      const r = await pFetch('/api/perf/gaming-quiet', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error((j && j.error) || '切换失败');
      setReport((prev) => (prev ? { ...prev, gamingQuietMode: Boolean(j.gamingQuietMode) } : prev));
      setTip(String(j.note || '已更新模式'));
    } catch (e) {
      setReport((prev) => (prev ? { ...prev, gamingQuietMode: prevVal } : prev));
      setTip(`⚠️ ${e instanceof Error ? e.message : '切换失败'}`);
    } finally {
      quietLockRef.current = false;
      setQuietBusy(false);
    }
  };

  const runTrim = async () => {
    if (trimBusy) return;
    setTrimBusy(true);
    setTip('');
    try {
      const r = await pFetch('/api/perf/trim', { method: 'POST' });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error((j && j.error) || '清理失败');
      setTip(`🧹 已修剪 ${j.trimmedCaches} 处工作台缓存、清理 ${j.removedFiles} 项过期 D 盘临时文件（当前工作台占用 ${j.memory?.rssMB ?? '—'} MB）`);
      await load(true);
    } catch (e) {
      setTip(`⚠️ ${e instanceof Error ? e.message : '清理失败'}`);
    } finally {
      setTrimBusy(false);
    }
  };

  return (
    <div className="card" data-testid="perf-card">
      <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
        <span className="card-title">⚡ 电脑性能与防呆稳定守护</span>
        <div className="grow" />
        {report && (
          <span
            className={`chip ${report.memory.level === 'warn' ? 'chip-pink' : 'chip-mint'}`}
            data-testid="perf-ram-badge"
          >
            内存剩 {report.memory.freeGB}/{report.memory.totalGB} GB · 工作台 {report.workbench.rssMB} MB
          </span>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          data-testid="perf-refresh-btn"
          disabled={busy}
          onClick={() => void load(true)}
        >
          {busy ? '检测中…' : '刷新体检'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          data-testid="perf-trim-btn"
          disabled={trimBusy}
          onClick={() => void runTrim()}
        >
          {trimBusy ? '清理中…' : '🧹 释放工作台缓存'}
        </button>
      </div>

      <div className="row-sub">
        纯只读性能体检 + 低内存防 OOM 熔断 + 崩溃自愈守护。<b>绝不改动或删除你的任何游戏目录、存档与系统核心设置。</b>
      </div>

      {/* 一键开启：游戏免打扰极速模式 */}
      <div
        style={{
          marginTop: 10,
          padding: '8px 10px',
          borderRadius: 10,
          background: 'var(--pink-mist)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>
          <input
            type="checkbox"
            data-testid="perf-gaming-quiet-toggle"
            checked={Boolean(report?.gamingQuietMode)}
            disabled={!report}
            onChange={(e) => void toggleQuiet(e.target.checked)}
          />
          🎮 游戏免打扰极速模式（玩大型游戏前一键开启）
        </label>
        <span className="row-sub" style={{ fontSize: 12 }}>
          自动暂停后台 AI 自修与桌宠学习浏览器、停用桌面漫步，把 CPU / 内存 / RTX 4050 显存 100% 让给游戏
        </span>
      </div>

      {tip && (
        <div className="row-sub" style={{ marginTop: 8, color: 'var(--pink-deep)', fontWeight: 600 }} data-testid="perf-tip">
          {tip}
        </div>
      )}

      {report && (
        <div style={{ marginTop: 10 }}>
          {/* 硬件速览条 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }} data-testid="perf-hw-chips">
            <span className="chip chip-blue">CPU {report.cpu.cores} 线程 · {report.cpu.loadPct}%</span>
            <span className="chip chip-gray">电源：{report.powerPlan}</span>
            {report.gpu && (
              <span className="chip chip-mint">
                GPU {report.gpu.tempC}°C · 显存 {(report.gpu.vramUsedMB / 1024).toFixed(1)}/{(report.gpu.vramTotalMB / 1024).toFixed(1)}G
              </span>
            )}
            {report.disks.map((d) => (
              <span key={d.drive} className={`chip ${d.freePct < 20 && d.totalGB >= 60 ? 'chip-pink' : 'chip-gray'}`}>
                {d.drive}: 剩 {d.freeGB}GB ({d.freePct}%)
              </span>
            ))}
          </div>

          <div className="list" data-testid="perf-checks">
            {report.checks.map((c) => (
              <div
                className="list-row"
                key={c.id}
                data-testid={`perf-check-${c.id}`}
                style={{ alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}
              >
                <span className={`chip ${c.status === 'ok' ? 'chip-mint' : c.status === 'warn' ? 'chip-pink' : 'chip-gray'}`}>
                  {c.badge}
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{c.title}</div>
                  <div className="row-sub" style={{ marginTop: 2 }}>{c.detail}</div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              data-testid="perf-tips-toggle"
              onClick={() => setShowTips((v) => !v)}
            >
              {showTips ? '收起零风险调优建议' : `💡 查看零风险性能调优建议 (${report.recommendations.length})`}
            </button>
            {showTips && (
              <ul
                style={{ margin: '6px 0 0 18px', padding: 0, fontSize: 12.5, lineHeight: 1.65 }}
                data-testid="perf-tips-list"
              >
                {report.recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
