import { useCallback, useEffect, useState } from 'react';
import { pFetch } from '../lib/api';

/**
 * [v1.78] 知识库审批 + 清晰标注总览卡
 * 严格遵守正式库只读红线：所有 AI 新增/补标只能写入 D:\知识库\_待审区，由阿珑点击「批准」才生效。
 */
interface Pending {
  file: string;
  at?: string;
  from?: string;
  category?: string;
  id?: string;
  title?: string;
  tags?: string[];
  reason?: string;
  body?: string;
}

interface KbEntry {
  id: string;
  file: string;
  category: string;
  categoryLabel: string;
  title: string;
  tags: string[];
  priority: string;
  priorityLabel: string;
  oneLiner: string;
  keyPoints: string[];
  hasTags: boolean;
  hasOneLiner: boolean;
  annotationStatus: 'complete' | 'missing-summary' | 'missing-tags' | 'missing-both';
  updatedAt?: string;
}

interface KbCategory {
  key: string;
  label: string;
  fullName: string;
  desc: string;
  count: number;
}

interface KbAnnotatedResp {
  ok: boolean;
  exists: boolean;
  total: number;
  categories: KbCategory[];
  health: { total: number; complete: number; missingSummary: number; missingTags: number; scorePct: number };
  missingList: Array<{ id: string; title: string; category: string; annotationStatus: string }>;
  entries: KbEntry[];
}

export default function KbCard() {
  const [tab, setTab] = useState<'pending' | 'catalog'>('pending');
  const [items, setItems] = useState<Pending[]>([]);
  const [catalog, setCatalog] = useState<KbAnnotatedResp | null>(null);
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState('');
  const [openBody, setOpenBody] = useState<string | null>(null);
  const [fixBusy, setFixBusy] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    try {
      const j = await (await pFetch('/api/kb/pending')).json();
      setItems(j.items || []);
    } catch {
      /* 服务没起就安静 */
    }
  }, []);

  const loadCatalog = useCallback(async (q = '') => {
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const r = await pFetch(`/api/kb/annotated${qs}`);
      if (!r.ok) return;
      const j = await r.json();
      if (j && j.ok) setCatalog(j);
    } catch {
      /* 安静兜底 */
    }
  }, []);

  useEffect(() => {
    void loadPending();
    void loadCatalog('');
    const t = setInterval(() => {
      void loadPending();
    }, 45000);
    return () => clearInterval(t);
  }, [loadPending, loadCatalog]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  const act = async (url: string, file: string, okMsg: string) => {
    try {
      const r = await pFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file }) });
      const j = await r.json();
      if (j.ok || r.ok) {
        setToast(okMsg);
        await Promise.all([loadPending(), loadCatalog(query)]);
      } else setToast(j.error || '操作失败');
    } catch {
      setToast('操作失败：服务没在跑？');
    }
  };

  const proposeFix = async (entryId: string) => {
    if (fixBusy) return;
    setFixBusy(entryId);
    try {
      const r = await pFetch('/api/kb/propose-annotation-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || '递交提案失败');
      setToast(`✨ 已为「${entryId}」生成补标提案进 _待审区，切换「待审提案」批准即可`);
      await loadPending();
    } catch (e) {
      setToast(`⚠️ ${e instanceof Error ? e.message : '补标提案失败'}`);
    } finally {
      setFixBusy(null);
    }
  };

  const visibleEntries = (catalog?.entries || []).filter((e) => {
    if (catFilter !== 'ALL' && e.category !== catFilter) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      e.title.toLowerCase().includes(q) ||
      e.oneLiner.toLowerCase().includes(q) ||
      e.id.toLowerCase().includes(q) ||
      e.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="card" data-testid="kb-card">
      <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
        <span className="card-title">📚 知识库理解与审批</span>
        <div className="grow" />
        <button
          type="button"
          className={`btn btn-sm ${tab === 'pending' ? 'btn-primary' : 'btn-ghost'}`}
          data-testid="kb-tab-pending"
          onClick={() => setTab('pending')}
        >
          待审提案 ({items.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'catalog' ? 'btn-primary' : 'btn-ghost'}`}
          data-testid="kb-tab-catalog"
          onClick={() => {
            setTab('catalog');
            void loadCatalog(query);
          }}
        >
          🏷️ 清晰标注总览 ({catalog?.total ?? 0})
        </button>
      </div>

      <div className="row-sub">
        正式库 <code>D:\知识库</code> 永远只读；对话时会自动检索匹配规范并运用，所有新增或补全标注均须走「待审提案」由阿珑批准。
      </div>

      {tab === 'pending' && (
        <div style={{ marginTop: 10 }}>
          {items.length === 0 ? (
            <div className="row-sub" data-testid="kb-empty">
              暂无待审申请（聊天里攒的重要记忆或自动补标草稿会放进这里等你确认）
            </div>
          ) : (
            <div className="list">
              {items.map((it) => (
                <div className="list-row" key={it.file} data-testid={`kb-item-${it.file}`}>
                  <span className="text grow">
                    {it.title || it.file}
                    <span className="row-sub">
                      {' '}
                      · {it.category || '?'} · 来自{it.from === 'mcp' ? '外接模型' : it.from === 'kb-annotator' ? '自动补标体检' : '我的整理'}
                      {it.reason ? ` · ${it.reason.slice(0, 48)}` : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    data-testid={`kb-view-${it.file}`}
                    onClick={() => setOpenBody(openBody === it.file ? null : it.file)}
                  >
                    {openBody === it.file ? '收起' : '看内容'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    data-testid={`kb-reject-${it.file}`}
                    onClick={() => void act('/api/kb/reject', it.file, '已驳回（留档在 已驳回/）')}
                  >
                    ✋ 驳回
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    data-testid={`kb-approve-${it.file}`}
                    onClick={() => void act('/api/kb/approve', it.file, '已批准入库 ✓')}
                  >
                    ✓ 批准入库
                  </button>
                </div>
              ))}
              {openBody && (
                <div className="think" style={{ whiteSpace: 'pre-wrap' }} data-testid="kb-body">
                  {items.find((x) => x.file === openBody)?.body || '（空）'}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'catalog' && catalog && (
        <div style={{ marginTop: 10 }} data-testid="kb-catalog-panel">
          {/* 标注健康度 + 检索框 */}
          <div className="input-row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <span className="chip chip-mint" data-testid="kb-health-badge">
              标注清晰度 {catalog.health.scorePct}%（完整 {catalog.health.complete}/{catalog.health.total}）
            </span>
            {catalog.health.missingSummary > 0 && (
              <span className="chip chip-pink" data-testid="kb-missing-summary-badge">
                缺「一句话」摘要：{catalog.health.missingSummary} 条
              </span>
            )}
            {catalog.health.missingTags > 0 && (
              <span className="chip chip-pink">缺标签：{catalog.health.missingTags} 条</span>
            )}
            <div className="grow" />
            <input
              className="input"
              style={{ width: 220 }}
              placeholder="按标题 / 标签 / 编号搜索…"
              data-testid="kb-catalog-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              data-testid="kb-catalog-refresh"
              onClick={() => void loadCatalog(query)}
            >
              刷新标注
            </button>
          </div>

          {/* 9 大分类筛选条 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }} data-testid="kb-cat-chips">
            <button
              type="button"
              className={`btn btn-sm ${catFilter === 'ALL' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setCatFilter('ALL')}
            >
              全部 ({catalog.total})
            </button>
            {catalog.categories.map((c) => (
              <button
                type="button"
                key={c.key}
                className={`btn btn-sm ${catFilter === c.key ? 'btn-primary' : 'btn-ghost'}`}
                title={c.desc}
                onClick={() => setCatFilter(c.key)}
              >
                {c.label} ({c.count})
              </button>
            ))}
          </div>

          {/* 清晰标注条目列表 */}
          <div className="list" style={{ maxHeight: 380, overflowY: 'auto' }}>
            {visibleEntries.map((e) => (
              <div
                className="list-row"
                key={e.id}
                data-testid={`kb-entry-${e.id}`}
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4, padding: '8px 6px' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="chip chip-gray">{e.priorityLabel}</span>
                  <span style={{ fontWeight: 600, fontSize: 13.5 }}>{e.title}</span>
                  <span className="row-sub" style={{ fontSize: 12 }}>
                    <code>{e.id}</code>
                  </span>
                  <div className="grow" />
                  {e.annotationStatus === 'complete' ? (
                    <span className="chip chip-mint">✓ 标注完整</span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      data-testid={`kb-fix-${e.id}`}
                      disabled={fixBusy === e.id}
                      onClick={() => void proposeFix(e.id)}
                    >
                      {fixBusy === e.id ? '递交中…' : '✨ 递补标提案'}
                    </button>
                  )}
                </div>
                <div className="row-sub" style={{ fontSize: 12.5 }}>
                  一句话：{e.oneLiner}
                </div>
                {e.tags.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {e.tags.map((t) => (
                      <span key={t} className="chip chip-blue" style={{ fontSize: 11 }}>
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {visibleEntries.length === 0 && <div className="row-sub">当前筛选下没有匹配的知识库条目</div>}
          </div>
        </div>
      )}

      {toast && (
        <div className="p-toast" data-testid="kb-toast">
          {toast}
        </div>
      )}
    </div>
  );
}
