import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store/StoreContext';
import { today, weekdayIndex } from '../lib/date';
import type { MealDay, PageKey } from '../types';
import { Modal, Toast } from '../components/common';
import MemoryTree from '../components/MemoryTree';
import { BRANCHES } from '../lib/branches';
import type { BranchKey } from '../lib/branches';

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

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
}

interface ModelStatus {
  online: boolean;
  baseUrl: string;
  model: string;
}

export default function Assistant({ onNavigate }: { onNavigate: (p: PageKey) => void }) {
  const { data, settings, create, update } = useStore();
  const [current, setCurrent] = useState<ActionKey | null>(null);
  const [toast, setToast] = useState<null | { msg: string; target?: PageKey; tab?: 'memory' }>(null);
  const [tab, setTab] = useState<'chat' | 'memory'>('chat');
  const [pendingMemory, setPendingMemory] = useState<null | { text: string }>(null);
  const [memBranch, setMemBranch] = useState<BranchKey>('about');

  /* ---------------- 本地模型对话 ---------------- */
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [chatError, setChatError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const checkStatus = async () => {
    setChecking(true);
    try {
      const r = await fetch('/api/model/status');
      setStatus(await r.json());
    } catch {
      setStatus({ online: false, baseUrl: '', model: '' });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkStatus();
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat]);

  const sendChat = async () => {
    const text = chatInput.trim();
    if (!text || generating || !status?.online) return;
    setChatInput('');
    setChatError('');
    const history = [...chat, { role: 'user' as const, content: text }];
    setChat([...history, { role: 'assistant', content: '' }]);
    setGenerating(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    let content = '';
    let reasoning = '';
    const flush = () => {
      setChat((prev) => {
        const next = [...prev];
        const last = { ...next[next.length - 1] };
        last.content = content;
        last.reasoning = reasoning;
        next[next.length - 1] = last;
        return next;
      });
    };

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.map((m) => ({ role: m.role, content: m.content })) }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => null);
        throw new Error((err && err.error) || `请求失败（${res.status}）`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let inThink = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx: number;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const j = JSON.parse(payload);
            const d = j.choices && j.choices[0] && j.choices[0].delta;
            if (!d) continue;
            if (d.reasoning_content) reasoning += d.reasoning_content;
            if (d.content) {
              let c: string = d.content;
              while (c.length) {
                if (inThink) {
                  const close = c.indexOf('</think>');
                  if (close === -1) {
                    reasoning += c;
                    c = '';
                  } else {
                    reasoning += c.slice(0, close);
                    c = c.slice(close + 8);
                    inThink = false;
                  }
                } else {
                  const open = c.indexOf(' thinking');
                  if (open === -1) {
                    content += c;
                    c = '';
                  } else {
                    content += c.slice(0, open);
                    c = c.slice(open + 7);
                    inThink = true;
                  }
                }
              }
            }
            flush();
          } catch {
            // 半包 JSON 忽略，等下一段
          }
        }
      }
      flush();
      // 说了"记住"就弹确认卡（前端规则识别，不依赖模型能力）
      if (/记住|记一下|帮我记着|记着点/.test(text)) {
        const cleaned = text.replace(/^.*?(记住|记一下|帮我记着|记着点)[：:，,、\s]*/, '').trim();
        setPendingMemory({ text: cleaned || text });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!(e instanceof DOMException && e.name === 'AbortError')) setChatError(msg);
      setChat((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.role === 'assistant' && !last.content.trim() && !(last.reasoning || '').trim()) {
          next.pop();
        }
        return next;
      });
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  };

  const stopChat = () => abortRef.current?.abort();

  const saveMemoryFromChat = async () => {
    const text = pendingMemory ? pendingMemory.text.trim() : '';
    setPendingMemory(null);
    if (!text) return;
    await create('memories', { branch: memBranch, text, pinned: false, source: 'chat' });
    setToast({ msg: '✓ 已记入记忆树', tab: 'memory' });
  };

  /* ---------------- 快捷操作（保持原样） ---------------- */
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
      <div className="page-head">
        <h1 className="page-title">✨ AI 助手</h1>
        <div className="tabs" style={{ marginLeft: 8 }}>
          <button
            type="button"
            className={`tab${tab === 'chat' ? ' active' : ''}`}
            data-testid="assistant-tab-chat"
            onClick={() => setTab('chat')}
          >
            💬 对话
          </button>
          <button
            type="button"
            className={`tab${tab === 'memory' ? ' active' : ''}`}
            data-testid="assistant-tab-memory"
            onClick={() => setTab('memory')}
          >
            🌳 记忆树
          </button>
        </div>
      </div>

      {tab === 'memory' ? <MemoryTree /> : (
      <div className="stack">
        {/* 本地模型对话 */}
        <div className="card">
          <div className="card-head">
            <span className="card-title">本地 AI 对话</span>
            {status &&
              (status.online ? (
                <span className="chip chip-mint" data-testid="model-online">
                  已连接 · {status.model}
                </span>
              ) : (
                <span className="chip chip-gray" data-testid="model-offline">
                  模型未启动
                </span>
              ))}
            <div className="grow" />
            {chat.length > 0 && (
              <button type="button" className="link-more" onClick={() => setChat([])}>
                清空对话
              </button>
            )}
          </div>

          {status && !status.online ? (
            <div className="chat-offline" data-testid="chat-offline">
              <div className="empty-icon">🌙</div>
              <div>本地模型还没启动</div>
              <div className="row-sub" style={{ lineHeight: 2 }}>
                双击 E 盘「DeepSeek-R1-7B」文件夹里的「启动模型.bat」，
                <br />
                等窗口出现「就绪」字样后，点下面的按钮
              </div>
              <button type="button" className="btn btn-blue" data-testid="retry-status" onClick={checkStatus} disabled={checking}>
                {checking ? '检测中…' : '重新检测'}
              </button>
            </div>
          ) : (
            <>
              <div className="chat-list" data-testid="chat-list" ref={listRef}>
                {chat.length === 0 && (
                  <div className="row-sub" style={{ padding: '14px 6px', lineHeight: 2 }}>
                    和本地的 DeepSeek-R1 聊点什么吧，比如"帮我规划今天的任务"。
                    <br />
                    完全离线：模型在你自己的电脑上跑，不联网。
                  </div>
                )}
                {chat.map((m, i) => (
                  <div
                    key={i}
                    className={`chat-msg ${m.role}`}
                    data-testid={m.role === 'assistant' ? 'chat-answer' : 'chat-question'}
                  >
                    {m.role === 'assistant' && m.reasoning ? (
                      <details className="think">
                        <summary>思考过程</summary>
                        <div>{m.reasoning}</div>
                      </details>
                    ) : null}
                    <div className="chat-bubble">
                      {m.content || (generating && i === chat.length - 1 ? '正在思考…' : '')}
                    </div>
                    {m.role === 'assistant' && m.content && (
                      <button
                        type="button"
                        className="leaf-btn"
                        title="收藏到记忆树"
                        data-testid={`leaf-${i}`}
                        onClick={() => {
                          setPendingMemory({ text: m.content.slice(0, 120).trim() });
                          setMemBranch('about');
                        }}
                      >
                        🍃 记到记忆树
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {chatError && (
                <div className="text-danger" data-testid="chat-error" style={{ padding: '6px 4px' }}>
                  {chatError}
                </div>
              )}
              {pendingMemory && (
                <div className="memory-confirm" data-testid="memory-confirm">
                  <div className="mc-head">🍃 要记到记忆树吗？</div>
                  <div className="mc-text" data-testid="memory-confirm-text">
                    {pendingMemory.text}
                  </div>
                  <div className="input-row">
                    <select
                      className="input"
                      style={{ maxWidth: 150 }}
                      data-testid="memory-branch"
                      value={memBranch}
                      onChange={(e) => setMemBranch(e.target.value as BranchKey)}
                    >
                      {BRANCHES.map((b) => (
                        <option key={b.key} value={b.key}>
                          {b.emoji} {b.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      data-testid="memory-save"
                      onClick={saveMemoryFromChat}
                    >
                      记下来
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPendingMemory(null)}>
                      不用
                    </button>
                  </div>
                </div>
              )}
              <div className="input-row" style={{ marginTop: 12 }}>
                <input
                  className="input"
                  placeholder={status?.online ? '说点什么…（回车发送）' : '先启动本地模型…'}
                  disabled={!status?.online || generating}
                  data-testid="chat-input"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') sendChat();
                  }}
                />
                {generating ? (
                  <button type="button" className="btn" data-testid="chat-stop" onClick={stopChat}>
                    停止
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    data-testid="chat-send"
                    onClick={sendChat}
                    disabled={!status?.online || !chatInput.trim()}
                  >
                    发送
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* 快捷操作 */}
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
      )}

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
            if (toast.tab === 'memory') setTab('memory');
            else if (toast.target) onNavigate(toast.target);
            setToast(null);
          }}
          onClose={() => setToast(null)}
          testid="assistant-toast"
        />
      )}
    </section>
  );
}
