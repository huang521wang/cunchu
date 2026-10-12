import { useState } from 'react';
import { useStore } from '../store/StoreContext';
import { today, weekdayIndex } from '../lib/date';
import type { MealDay, PageKey } from '../types';
import { Modal, Toast } from '../components/common';

type ActionKey = 'task' | 'memo' | 'workout' | 'weight' | 'hours' | 'idea' | 'meal' | 'playtime';

const ACTIONS: { key: ActionKey; icon: string; label: string; target: PageKey; targetName: string }[] = [
  { key: 'task', icon: '📋', label: '加任务', target: 'today', targetName: '今日计划' },
  { key: 'memo', icon: '✎', label: '记备忘', target: 'home', targetName: '快速备忘' },
  { key: 'workout', icon: '🏋️', label: '健身打卡', target: 'fitness', targetName: '健身计划' },
  { key: 'weight', icon: '⚖️', label: '记体重', target: 'fitness', targetName: '健身计划' },
  { key: 'hours', icon: '⏱', label: '记工时', target: 'consulting', targetName: '咨询工作' },
  { key: 'idea', icon: '💡', label: '加自媒体想法', target: 'media', targetName: '自媒体灵感库' },
  { key: 'meal', icon: '🍚', label: '记饮食', target: 'diet', targetName: '饮食计划' },
  { key: 'playtime', icon: '🎮', label: '记游戏时长', target: 'games', targetName: '游戏娱乐' },
];

const MODAL_TITLES: Record<ActionKey, string> = {
  task: '加一条任务',
  memo: '记一条备忘',
  workout: '今天练完了？',
  weight: '记今天的体重',
  hours: '记一笔工时',
  idea: '记一个灵感',
  meal: '记一顿饭',
  playtime: '记一段游玩时长',
};

export default function Assistant({ onNavigate }: { onNavigate: (p: PageKey) => void }) {
  const { data, settings, create, update } = useStore();
  const [current, setCurrent] = useState<ActionKey | null>(null);
  const [toast, setToast] = useState<null | { msg: string; target: PageKey }>(null);

  const [taskForm, setTaskForm] = useState({
    title: '',
    date: today(),
    time: '',
    estimate: '',
    note: '',
    priority: 'none',
  });
  const [memoText, setMemoText] = useState('');
  const [workoutNote, setWorkoutNote] = useState('');
  const [weight, setWeight] = useState('');
  const [hoursForm, setHoursForm] = useState({ clientId: '', hours: '', note: '' });
  const [ideaText, setIdeaText] = useState('');
  const [mealForm, setMealForm] = useState<{ slot: 'breakfast' | 'lunch' | 'dinner' | 'snack'; text: string }>({
    slot: 'breakfast',
    text: '',
  });
  const [playForm, setPlayForm] = useState({ itemId: '', hours: '' });

  const done = (key: ActionKey) => {
    const action = ACTIONS.find((a) => a.key === key)!;
    setCurrent(null);
    setToast({ msg: `✓ 已记入${action.targetName}`, target: action.target });
  };

  const handleSave = async () => {
    const t = today();
    if (current === 'task') {
      const title = taskForm.title.trim();
      if (!title) return;
      await create('tasks', {
        title,
        date: taskForm.date || t,
        time: taskForm.time,
        estimate: taskForm.estimate.trim(),
        note: taskForm.note.trim(),
        priority: taskForm.priority,
        done: false,
        doneAt: null,
      });
      setTaskForm({ title: '', date: today(), time: '', estimate: '', note: '', priority: 'none' });
      done('task');
    } else if (current === 'memo') {
      const text = memoText.trim();
      if (!text) return;
      await create('memos', { text });
      setMemoText('');
      done('memo');
    } else if (current === 'workout') {
      const planToday = settings.weeklyPlan[weekdayIndex(t)];
      await create('workoutLogs', {
        date: t,
        content: planToday && planToday !== '休息' ? planToday : '训练',
        note: workoutNote.trim(),
      });
      setWorkoutNote('');
      done('workout');
    } else if (current === 'weight') {
      const w = Number(weight);
      if (!w || w <= 0) return;
      await create('weightLogs', { date: t, weight: Math.round(w * 10) / 10 });
      setWeight('');
      done('weight');
    } else if (current === 'hours') {
      const h = Number(hoursForm.hours);
      if (!hoursForm.clientId || !h || h <= 0) return;
      await create('timeEntries', {
        clientId: hoursForm.clientId,
        date: t,
        hours: h,
        note: hoursForm.note.trim(),
        source: 'manual',
      });
      setHoursForm({ clientId: '', hours: '', note: '' });
      done('hours');
    } else if (current === 'idea') {
      const text = ideaText.trim();
      if (!text) return;
      await create('ideas', { text });
      setIdeaText('');
      done('idea');
    } else if (current === 'meal') {
      const text = mealForm.text.trim();
      if (!text) return;
      const existing = data.mealDays.find((m) => m.date === t);
      const prev = (existing?.[mealForm.slot] ?? '').trim();
      const merged = prev ? `${prev}\n${text}` : text;
      if (existing) {
        const patch: Record<string, unknown> = {};
        patch[mealForm.slot] = merged;
        await update('mealDays', existing.id, patch);
      } else {
        await create('mealDays', {
          date: t,
          breakfast: '',
          lunch: '',
          dinner: '',
          snack: '',
          water: 0,
          [mealForm.slot]: merged,
        });
      }
      setMealForm({ ...mealForm, text: '' });
      done('meal');
    } else if (current === 'playtime') {
      const h = Number(playForm.hours);
      if (!playForm.itemId || !h || h <= 0) return;
      await create('playLogs', {
        itemId: playForm.itemId,
        date: t,
        hours: Math.round(h * 100) / 100,
        note: '',
      });
      setPlayForm({ itemId: '', hours: '' });
      done('playtime');
    }
  };

  const modalTitle = current ? MODAL_TITLES[current] : '';

  return (
    <section className="page" data-testid="page-assistant">
      <h1 className="page-title">✨ AI 助手</h1>

      <div className="stack">
        <div className="card">
          <div className="chat-placeholder" data-testid="chat-placeholder">
            <div className="empty-icon">💭</div>
            <div>对话功能就位啦，接入模型后就能在这里聊天</div>
            <div className="row-sub">（云端模型填个密钥就行，或者用本地模型，都支持）</div>
          </div>
          <div className="input-row" style={{ marginTop: 14 }}>
            <input
              className="input"
              placeholder="说点什么…（接入模型后可用）"
              disabled
              data-testid="chat-input"
            />
            <button type="button" className="btn" disabled data-testid="chat-send">
              发送
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <span className="card-title">快捷操作</span>
            <div className="grow" />
            <span className="row-sub">不用翻页面，点一下就能记</span>
          </div>
          <div className="quick-grid">
            {ACTIONS.map((a) => (
              <button
                key={a.key}
                type="button"
                className="quick-btn"
                data-testid={`quick-${a.key}`}
                onClick={() => setCurrent(a.key)}
              >
                <span className="quick-icon">{a.icon}</span>
                <span>{a.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <Modal open={current !== null} title={modalTitle} onClose={() => setCurrent(null)} testid="quick-modal">
        {current === 'task' && (
          <>
            <div className="field">
              <label className="field-label">任务内容</label>
              <input
                className="input"
                autoFocus
                data-testid="q-task-title"
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave();
                }}
              />
            </div>
            <div className="field">
              <label className="field-label">日期</label>
              <input
                type="date"
                className="input"
                data-testid="q-task-date"
                value={taskForm.date}
                onChange={(e) => setTaskForm({ ...taskForm, date: e.target.value })}
              />
            </div>
            <div className="input-row" style={{ alignItems: 'flex-start' }}>
              <div className="field grow">
                <label className="field-label">时间</label>
                <input
                  type="time"
                  className="input"
                  data-testid="q-task-time"
                  value={taskForm.time}
                  onChange={(e) => setTaskForm({ ...taskForm, time: e.target.value })}
                />
              </div>
              <div className="field grow">
                <label className="field-label">预计时间</label>
                <input
                  className="input"
                  placeholder="比如 1 小时"
                  data-testid="q-task-estimate"
                  value={taskForm.estimate}
                  onChange={(e) => setTaskForm({ ...taskForm, estimate: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label className="field-label">备注（选填）</label>
              <input
                className="input"
                data-testid="q-task-note"
                value={taskForm.note}
                onChange={(e) => setTaskForm({ ...taskForm, note: e.target.value })}
              />
            </div>
            <div className="field">
              <label className="field-label">优先级</label>
              <select
                className="input"
                data-testid="q-task-priority"
                value={taskForm.priority}
                onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
              >
                <option value="none">无</option>
                <option value="mid">中</option>
                <option value="high">高</option>
              </select>
            </div>
          </>
        )}

        {current === 'memo' && (
          <div className="field">
            <label className="field-label">一句话</label>
            <input
              className="input"
              autoFocus
              data-testid="q-memo-text"
              value={memoText}
              onChange={(e) => setMemoText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
            />
          </div>
        )}

        {current === 'workout' && (
          <div className="field">
            <label className="field-label">备注（选填）</label>
            <input
              className="input"
              autoFocus
              placeholder="比如：卧推加了 2.5kg"
              data-testid="q-workout-note"
              value={workoutNote}
              onChange={(e) => setWorkoutNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
            />
          </div>
        )}

        {current === 'weight' && (
          <div className="field">
            <label className="field-label">体重（kg）</label>
            <input
              className="input"
              autoFocus
              inputMode="decimal"
              data-testid="q-weight"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
            />
          </div>
        )}

        {current === 'hours' && (
          <>
            {data.clients.length === 0 ? (
              <div className="confirm-text" data-testid="q-hours-empty">
                还没有客户，先去「咨询工作」里新建一个客户，再回来记工时。
              </div>
            ) : (
              <>
                <div className="field">
                  <label className="field-label">客户</label>
                  <select
                    className="input"
                    data-testid="q-hours-client"
                    value={hoursForm.clientId}
                    onChange={(e) => setHoursForm({ ...hoursForm, clientId: e.target.value })}
                  >
                    <option value="">选一个客户…</option>
                    {data.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field-label">小时数</label>
                  <input
                    className="input"
                    inputMode="decimal"
                    data-testid="q-hours-hours"
                    value={hoursForm.hours}
                    onChange={(e) => setHoursForm({ ...hoursForm, hours: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="field-label">备注（选填）</label>
                  <input
                    className="input"
                    data-testid="q-hours-note"
                    value={hoursForm.note}
                    onChange={(e) => setHoursForm({ ...hoursForm, note: e.target.value })}
                  />
                </div>
              </>
            )}
          </>
        )}

        {current === 'idea' && (
          <div className="field">
            <label className="field-label">灵感内容</label>
            <input
              className="input"
              autoFocus
              data-testid="q-idea-text"
              value={ideaText}
              onChange={(e) => setIdeaText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
            />
          </div>
        )}

        {current === 'meal' && (
          <>
            <div className="field">
              <label className="field-label">哪一餐</label>
              <select
                className="input"
                data-testid="q-meal-slot"
                value={mealForm.slot}
                onChange={(e) => setMealForm({ ...mealForm, slot: e.target.value as typeof mealForm.slot })}
              >
                <option value="breakfast">早餐</option>
                <option value="lunch">午餐</option>
                <option value="dinner">晚餐</option>
                <option value="snack">加餐</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label">吃了什么</label>
              <input
                className="input"
                autoFocus
                data-testid="q-meal-text"
                value={mealForm.text}
                onChange={(e) => setMealForm({ ...mealForm, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave();
                }}
              />
            </div>
          </>
        )}

        {current === 'playtime' && (
          <>
            {data.gameItems.length === 0 ? (
              <div className="confirm-text" data-testid="q-playtime-empty">
                还没有条目，先去「游戏娱乐」里添加一个，再回来记时长。
              </div>
            ) : (
              <>
                <div className="field">
                  <label className="field-label">哪一个</label>
                  <select
                    className="input"
                    data-testid="q-playtime-item"
                    value={playForm.itemId}
                    onChange={(e) => setPlayForm({ ...playForm, itemId: e.target.value })}
                  >
                    <option value="">选一个…</option>
                    {data.gameItems.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field-label">时长（小时）</label>
                  <input
                    className="input"
                    inputMode="decimal"
                    data-testid="q-playtime-hours"
                    value={playForm.hours}
                    onChange={(e) => setPlayForm({ ...playForm, hours: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSave();
                    }}
                  />
                </div>
              </>
            )}
          </>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setCurrent(null)}>
            取消
          </button>
          <button type="button" className="btn btn-primary" data-testid="q-save" onClick={handleSave}>
            记下来
          </button>
        </div>
      </Modal>

      {toast && (
        <Toast
          message={toast.msg}
          actionLabel="去看看"
          onAction={() => {
            onNavigate(toast.target);
            setToast(null);
          }}
          onClose={() => setToast(null)}
          testid="assistant-toast"
        />
      )}
    </section>
  );
}
