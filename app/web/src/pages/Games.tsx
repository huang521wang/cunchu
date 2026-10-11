import { useState } from 'react';
import { useStore } from '../store/StoreContext';
import { fmtMD, monthStr, today } from '../lib/date';
import type { GameItem } from '../types';
import { Confirm, EmptyState, Modal, SlidePanel } from '../components/common';

const CATEGORY_LABEL: Record<GameItem['category'], string> = { game: '游戏', movie: '影视', other: '其他' };
const STATUS_LABEL: Record<GameItem['status'], string> = {
  wish: '想玩/想看',
  playing: '在玩/在看',
  done: '已完成',
  shelved: '搁置',
};
const STATUSES: GameItem['status'][] = ['wish', 'playing', 'done', 'shelved'];
const CATEGORIES: GameItem['category'][] = ['game', 'movie', 'other'];

export default function Games() {
  const { data, create, update, remove } = useStore();
  const t = today();

  const [filter, setFilter] = useState<'all' | GameItem['status']>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState<{ name: string; category: GameItem['category']; status: GameItem['status'] }>(
    { name: '', category: 'game', status: 'wish' },
  );
  const [panelId, setPanelId] = useState<string | null>(null);
  const [panelForm, setPanelForm] = useState({
    name: '',
    category: 'game' as GameItem['category'],
    status: 'wish' as GameItem['status'],
    progressNote: '',
  });
  const [logItemId, setLogItemId] = useState<string | null>(null);
  const [logForm, setLogForm] = useState({ date: today(), hours: '', note: '' });
  const [confirmDel, setConfirmDel] = useState<null | (() => void)>(null);

  const editing = panelId ? data.gameItems.find((g) => g.id === panelId) : undefined;

  const totalHours = (itemId: string) =>
    Math.round(data.playLogs.filter((p) => p.itemId === itemId).reduce((s, p) => s + p.hours, 0) * 100) / 100;

  const monthHours =
    Math.round(data.playLogs.filter((p) => p.date.startsWith(monthStr())).reduce((s, p) => s + p.hours, 0) * 100) /
    100;

  const items = data.gameItems
    .filter((g) => filter === 'all' || g.status === filter)
    .sort((a, b) => {
      const order: Record<GameItem['status'], number> = { playing: 0, wish: 1, done: 2, shelved: 3 };
      return order[a.status] - order[b.status] || a.seq - b.seq;
    });

  const addItem = async () => {
    const name = addForm.name.trim();
    if (!name) return;
    setAddOpen(false);
    setAddForm({ name: '', category: 'game', status: 'wish' });
    const created = await create('gameItems', {
      name,
      category: addForm.category,
      status: addForm.status,
      progressNote: '',
    });
    setPanelId(created?.id ?? null);
    if (created) {
      setPanelForm({
        name,
        category: addForm.category,
        status: addForm.status,
        progressNote: '',
      });
    }
  };

  const openPanel = (g: GameItem) => {
    setPanelId(g.id);
    setPanelForm({ name: g.name, category: g.category, status: g.status, progressNote: g.progressNote ?? '' });
  };

  const savePanel = async () => {
    if (!editing) return;
    const name = panelForm.name.trim();
    await update('gameItems', editing.id, {
      name: name || editing.name,
      category: panelForm.category,
      status: panelForm.status,
      progressNote: panelForm.progressNote,
    });
    setPanelId(null);
  };

  const addPlayLog = async () => {
    if (!logItemId) return;
    const hours = Number(logForm.hours);
    if (!hours || hours <= 0) return;
    const itemId = logItemId;
    const payload = {
      itemId,
      date: logForm.date || t,
      hours: Math.round(hours * 100) / 100,
      note: logForm.note.trim(),
    };
    setLogItemId(null);
    setLogForm({ date: today(), hours: '', note: '' });
    await create('playLogs', payload);
  };

  const logsOf = (itemId: string) =>
    data.playLogs
      .filter((p) => p.itemId === itemId)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.seq ?? 0) - (a.seq ?? 0));

  return (
    <section className="page" data-testid="page-games">
      <div className="page-head">
        <h1 className="page-title">游戏娱乐</h1>
        <div className="tabs" style={{ marginLeft: 8 }}>
          <button
            type="button"
            className={`tab${filter === 'all' ? ' active' : ''}`}
            data-testid="games-filter-all"
            onClick={() => setFilter('all')}
          >
            全部
          </button>
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              className={`tab${filter === s ? ' active' : ''}`}
              data-testid={`games-filter-${s}`}
              onClick={() => setFilter(s)}
            >
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <div className="grow" />
        <span className="row-sub" data-testid="games-month">
          本月娱乐 {monthHours}h
        </span>
        <button type="button" className="btn btn-primary" data-testid="game-add" onClick={() => setAddOpen(true)}>
          ＋ 添加
        </button>
      </div>

      {items.length === 0 ? (
        <div className="card">
          <EmptyState icon="🎮" text="这里空空的，点右上角添加一个想玩/想看的吧" />
        </div>
      ) : (
        <div className="grid grid-3">
          {items.map((g) => (
            <div className="card summary-card" key={g.id} data-testid="game-card" onClick={() => openPanel(g)}>
              <div className="card-head" style={{ marginBottom: 6 }}>
                <span className="card-title" style={{ wordBreak: 'break-all' }}>
                  {g.name}
                </span>
                <div className="grow" />
              </div>
              <div className="kcard-meta" style={{ marginBottom: 8 }}>
                <span className="chip chip-gray">{CATEGORY_LABEL[g.category]}</span>
                <span className={`chip ${g.status === 'playing' ? 'chip-mint' : 'chip-blue'}`}>
                  {STATUS_LABEL[g.status]}
                </span>
              </div>
              <div className="row-sub">累计 {totalHours(g.id)}h</div>
              {g.progressNote && (
                <div className="row-sub" style={{ marginTop: 4 }}>
                  进度：{g.progressNote}
                </div>
              )}
              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-blue"
                  data-testid="log-time"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLogItemId(g.id);
                  }}
                >
                  ＋ 记时长
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 添加条目 */}
      <Modal open={addOpen} title="添加一个" onClose={() => setAddOpen(false)} testid="game-modal">
        <div className="field">
          <label className="field-label">名称</label>
          <input
            className="input"
            autoFocus
            data-testid="game-name"
            value={addForm.name}
            onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addItem();
            }}
          />
        </div>
        <div className="field">
          <label className="field-label">类别</label>
          <select
            className="input"
            data-testid="game-category"
            value={addForm.category}
            onChange={(e) => setAddForm({ ...addForm, category: e.target.value as GameItem['category'] })}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label">状态</label>
          <select
            className="input"
            data-testid="game-status"
            value={addForm.status}
            onChange={(e) => setAddForm({ ...addForm, status: e.target.value as GameItem['status'] })}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setAddOpen(false)}>
            取消
          </button>
          <button type="button" className="btn btn-primary" data-testid="game-save" onClick={addItem}>
            添加
          </button>
        </div>
      </Modal>

      {/* 记时长 */}
      <Modal
        open={logItemId !== null}
        title={`记一笔时长 · ${data.gameItems.find((g) => g.id === logItemId)?.name ?? ''}`}
        onClose={() => setLogItemId(null)}
        testid="playlog-modal"
      >
        <div className="field">
          <label className="field-label">玩了多久（小时）</label>
          <input
            className="input"
            autoFocus
            inputMode="decimal"
            placeholder="比如 1.5"
            data-testid="playlog-hours"
            value={logForm.hours}
            onChange={(e) => setLogForm({ ...logForm, hours: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addPlayLog();
            }}
          />
        </div>
        <div className="field">
          <label className="field-label">备注（选填）</label>
          <input
            className="input"
            data-testid="playlog-note"
            value={logForm.note}
            onChange={(e) => setLogForm({ ...logForm, note: e.target.value })}
          />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setLogItemId(null)}>
            取消
          </button>
          <button type="button" className="btn btn-primary" data-testid="playlog-save" onClick={addPlayLog}>
            记下来
          </button>
        </div>
      </Modal>

      {/* 编辑条目 */}
      <SlidePanel
        open={editing !== undefined}
        title="编辑条目"
        onClose={() => setPanelId(null)}
        testid="game-panel"
      >
        {editing && (
          <div>
            <div className="field">
              <label className="field-label">名称</label>
              <input
                className="input"
                data-testid="game-edit-name"
                value={panelForm.name}
                onChange={(e) => setPanelForm({ ...panelForm, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label className="field-label">类别</label>
              <select
                className="input"
                data-testid="game-edit-category"
                value={panelForm.category}
                onChange={(e) => setPanelForm({ ...panelForm, category: e.target.value as GameItem['category'] })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label">状态</label>
              <select
                className="input"
                data-testid="game-edit-status"
                value={panelForm.status}
                onChange={(e) => setPanelForm({ ...panelForm, status: e.target.value as GameItem['status'] })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label">进度备注</label>
              <input
                className="input"
                placeholder="比如：第 3 章 / 第 5 集"
                data-testid="game-edit-progress"
                value={panelForm.progressNote}
                onChange={(e) => setPanelForm({ ...panelForm, progressNote: e.target.value })}
              />
            </div>
            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-ghost"
                data-testid="game-entry-delete"
                onClick={() => setConfirmDel(() => () => {
                  const id = editing.id;
                  setPanelId(null);
                  remove('gameItems', id);
                  for (const p of data.playLogs.filter((x) => x.itemId === id)) remove('playLogs', p.id);
                })}
              >
                🗑 删除条目
              </button>
              <button type="button" className="btn btn-primary" data-testid="game-edit-save" onClick={savePanel}>
                保存
              </button>
            </div>

            <div style={{ marginTop: 22 }}>
              <div className="card-title" style={{ marginBottom: 8 }}>
                时长记录（累计 {totalHours(editing.id)}h）
              </div>
              <div className="list" data-testid="game-playlog-list">
                {logsOf(editing.id).length === 0 ? (
                  <div className="row-sub" style={{ padding: 6 }}>
                    还没有记录，用卡片上的"＋ 记时长"记一笔
                  </div>
                ) : (
                  logsOf(editing.id).map((p) => (
                    <div className="list-row" key={p.id}>
                      <span className="row-sub" style={{ flex: '0 0 auto' }}>
                        {fmtMD(p.date)}
                      </span>
                      <span className="row-main">
                        {p.hours}h{p.note ? ` · ${p.note}` : ''}
                      </span>
                      <div className="hover-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          title="删除这条记录"
                          data-testid="playlog-del"
                          onClick={() => remove('playLogs', p.id)}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </SlidePanel>

      <Confirm
        open={confirmDel !== null}
        title="确定删除这个条目吗？"
        text="它的时长记录也会一起删除。"
        onOk={() => {
          confirmDel?.();
          setConfirmDel(null);
        }}
        onCancel={() => setConfirmDel(null)}
      />
    </section>
  );
}
