import { useEffect, useState } from 'react';
import { useStore } from '../store/StoreContext';
import { api, pFetch } from '../lib/api';
import type { MetaInfo } from '../lib/api';
import { fmtTime, today } from '../lib/date';
import { Modal, Toast } from '../components/common';

const OVERVIEW_LABELS: { key: string; label: string }[] = [
  { key: 'tasks', label: '任务' },
  { key: 'memos', label: '备忘' },
  { key: 'memories', label: '记忆' },
  { key: 'chatMessages', label: '对话消息' },
  { key: 'studyItems', label: '学习任务' },
  { key: 'lessonNotes', label: '录音笔记' },
  { key: 'files', label: '素材文件' },
  { key: 'documents', label: '文档' },
  { key: 'ideas', label: '灵感' },
  { key: 'contentItems', label: '自媒体内容' },
  { key: 'publishStats', label: '发布数据' },
  { key: 'projects', label: '开发项目' },
  { key: 'projectTasks', label: '项目任务' },
  { key: 'devLogs', label: '进展记录' },
  { key: 'clients', label: '客户' },
  { key: 'followUps', label: '跟进事项' },
  { key: 'commLogs', label: '沟通记录' },
  { key: 'timeEntries', label: '工时记录' },
  { key: 'workoutLogs', label: '训练记录' },
  { key: 'weightLogs', label: '体重记录' },
  { key: 'mealDays', label: '饮食记录' },
  { key: 'gameItems', label: '娱乐条目' },
  { key: 'playLogs', label: '时长记录' },
];

const THEMES: { key: 'light' | 'dark' | 'system'; label: string }[] = [
  { key: 'light', label: '浅色（少女风）' },
  { key: 'dark', label: '深色' },
  { key: 'system', label: '跟随系统' },
];

export default function SettingsPage() {
  const { data, settings, updateSettings, reload } = useStore();
  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [pendingImport, setPendingImport] = useState<null | {
    backup: unknown;
    counts: Record<string, number>;
  }>(null);
  const [importError, setImportError] = useState('');
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeText, setWipeText] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [briefing, setBriefing] = useState<string | null>(null);

  const loadBriefing = () => {
    pFetch(`/api/briefing?date=${today()}`)
      .then((r) => r.json())
      .then((b) => setBriefing(b.text as string))
      .catch(() => setBriefing('（简报生成失败，刷新试试）'));
  };

  useEffect(() => {
    loadBriefing();
  }, [data]);

  const refreshMeta = () => {
    api
      .meta()
      .then(setMeta)
      .catch(() => {});
  };

  useEffect(() => {
    refreshMeta();
  }, [data]);

  const kb = meta ? Math.max(1, Math.round(meta.size / 1024)) : 0;

  const doExport = async () => {
    const backup = await api.exportAll();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `工作台备份-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    refreshMeta();
    setToast('✓ 备份文件已导出，记得放到别的地方存一份');
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    try {
      const text = await file.text();
      const backup = JSON.parse(text);
      if (!backup || typeof backup !== 'object' || !backup.data || typeof backup.data !== 'object') {
        throw new Error('not a backup');
      }
      const counts: Record<string, number> = {};
      for (const [k, v] of Object.entries(backup.data as Record<string, unknown>)) {
        if (Array.isArray(v)) counts[k] = v.length;
      }
      setPendingImport({ backup, counts });
    } catch {
      setImportError('这个文件看起来不是工作台的备份文件');
    } finally {
      e.target.value = '';
    }
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    await api.importAll(pendingImport.backup);
    setPendingImport(null);
    await reload();
    refreshMeta();
    setToast('✓ 数据已恢复（恢复前的数据已自动备份在 data 文件夹里）');
  };

  const doWipe = async () => {
    if (wipeText !== '清空') return;
    await api.wipe('清空');
    setWipeOpen(false);
    setWipeText('');
    await reload();
    refreshMeta();
    setToast('已清空全部数据（清空前已自动备份）');
  };

  return (
    <section className="page" data-testid="page-settings">
      <h1 className="page-title">数据与设置</h1>

      <div className="stack">
        <div className="card">
          <div className="card-head">
            <span className="card-title">备份</span>
          </div>
          <div className="input-row" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" data-testid="export-btn" onClick={doExport}>
              导出全部数据
            </button>
            <span className="row-sub">导出一个文件，可以放网盘或别的盘；换电脑时用它恢复</span>
          </div>
          <div className="input-row" style={{ flexWrap: 'wrap', marginTop: 10 }}>
            <input
              type="file"
              accept=".json,application/json"
              data-testid="import-file"
              onChange={onFile}
            />
            <span className="row-sub">从备份恢复（恢复前会自动先备份当前数据）</span>
          </div>
          {importError && (
            <div className="text-danger" style={{ marginTop: 8 }} data-testid="import-error">
              {importError}
            </div>
          )}
          <div className="row-sub" style={{ marginTop: 14 }} data-testid="data-location">
            数据实时保存在：{meta ? meta.dataDir : '读取中…'}
            {meta && ` （${kb} KB · 最近更新 ${meta.updatedAt ? fmtTime(meta.updatedAt) : '—'} · 备份 ${meta.backupCount} 份）`}
          </div>
          <div style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-sm" data-testid="open-folder" onClick={() => api.reveal()}>
              打开数据文件夹
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <span className="card-title">外观</span>
          </div>
          <div className="input-row" style={{ flexWrap: 'wrap' }}>
            {THEMES.map((t) => (
              <label key={t.key} className="radio-line">
                <input
                  type="radio"
                  name="theme"
                  data-testid={`theme-${t.key}`}
                  checked={settings.theme === t.key}
                  onChange={() => updateSettings({ theme: t.key })}
                />
                {t.label}
              </label>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <span className="card-title">数据概览</span>
          </div>
          <div className="overview-grid" data-testid="overview-grid">
            {OVERVIEW_LABELS.map((o) => {
              const n = (data as unknown as Record<string, unknown[]>)[o.key]?.length ?? 0;
              return (
                <div className="overview-item" key={o.key} data-testid={`overview-${o.key}`}>
                  <span className="overview-num">{n}</span>
                  <span className="row-sub">{o.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <span className="card-title">AI 助手</span>
          </div>
          <label className="radio-line" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              data-testid="memory-toggle"
              checked={settings.memoryEnabled !== false}
              onChange={(e) => updateSettings({ memoryEnabled: e.target.checked })}
            />
            让助手使用记忆（对话时带上「记忆树」里的内容）
          </label>
        </div>

        <div className="card">
          <div className="card-head">
            <span className="card-title">📨 提醒简报</span>
            <div className="grow" />
            <button type="button" className="link-more" data-testid="briefing-refresh" onClick={loadBriefing}>
              刷新
            </button>
          </div>
          <div className="row-sub" style={{ lineHeight: 2 }}>
            这就是将来每天定时发给你（QQ 机器人 / 邮箱）的内容——本机生成，只读你自己的数据，不联网外发。
          </div>
          <pre className="briefing-text" data-testid="briefing-preview">
            {briefing ?? '生成中…'}
          </pre>
        </div>

        <div className="card">
          <div className="card-head">
            <span className="card-title text-danger">危险区</span>
          </div>
          <div className="input-row" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-danger"
              data-testid="wipe-btn"
              onClick={() => {
                setWipeText('');
                setWipeOpen(true);
              }}
            >
              清空全部数据
            </button>
            <span className="row-sub">清空前会自动备份一份当前数据</span>
          </div>
        </div>
      </div>

      {/* 恢复预览 */}
      <Modal
        open={pendingImport !== null}
        title="确认从这份备份恢复？"
        onClose={() => setPendingImport(null)}
        testid="import-preview"
      >
        <div className="confirm-text">这份备份里有：</div>
        <div className="preview-chips">
          {pendingImport &&
            OVERVIEW_LABELS.filter((o) => (pendingImport.counts[o.key] ?? 0) > 0).map((o) => (
              <span className="chip chip-blue" key={o.key}>
                {o.label} {pendingImport.counts[o.key]}
              </span>
            ))}
        </div>
        <div className="confirm-text" style={{ marginTop: 10 }}>
          恢复后当前的数据会被替换（替换前会自动备份一份）。
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setPendingImport(null)}>
            取消
          </button>
          <button type="button" className="btn btn-primary" data-testid="import-confirm" onClick={confirmImport}>
            确认恢复
          </button>
        </div>
      </Modal>

      {/* 清空确认 */}
      <Modal open={wipeOpen} title="清空全部数据" onClose={() => setWipeOpen(false)} testid="wipe-modal">
        <div className="confirm-text">
          这个操作会把所有模块的数据清空（清空前会自动备份一份）。想好了的话，在下面输入「清空」两个字：
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <input
            className="input"
            data-testid="wipe-input"
            value={wipeText}
            onChange={(e) => setWipeText(e.target.value)}
            placeholder="清空"
          />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setWipeOpen(false)}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-danger"
            data-testid="wipe-confirm"
            disabled={wipeText !== '清空'}
            onClick={doWipe}
          >
            清空全部数据
          </button>
        </div>
      </Modal>

      {toast && <Toast message={toast} onClose={() => setToast(null)} testid="settings-toast" />}
    </section>
  );
}
