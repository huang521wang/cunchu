import { useEffect, useState } from 'react';
import { useStore } from '../store/StoreContext';
import { fmtTime, today } from '../lib/date';
import type { PageKey } from '../types';

type NavNode =
  | { type: 'group'; label: string }
  | { type: 'item'; key: PageKey; label: string; icon: string };

const NAV: NavNode[] = [
  { type: 'item', key: 'home', label: '首页总览', icon: '🏠' },
  { type: 'item', key: 'today', label: '今日计划', icon: '📋' },
  { type: 'item', key: 'study', label: '学习计划', icon: '📚' },
  { type: 'item', key: 'assistant', label: 'AI 助手', icon: '✨' },
  { type: 'group', label: '工作' },
  { type: 'item', key: 'media', label: '自媒体', icon: '📣' },
  { type: 'item', key: 'dev', label: '开发工作', icon: '💻' },
  { type: 'item', key: 'consulting', label: '咨询工作', icon: '💼' },
  { type: 'group', label: '生活' },
  { type: 'item', key: 'fitness', label: '健身计划', icon: '🏋️' },
  { type: 'item', key: 'diet', label: '饮食计划', icon: '🍚' },
  { type: 'item', key: 'games', label: '游戏娱乐', icon: '🎮' },
  { type: 'group', label: '' },
  { type: 'item', key: 'design', label: '设计稿', icon: '🎨' },
  { type: 'item', key: 'settings', label: '数据与设置', icon: '⚙️' },
];

export default function Sidebar({
  page,
  onNavigate,
}: {
  page: PageKey;
  onNavigate: (p: PageKey) => void;
}) {
  const { data, savedAt } = useStore();
  const [showSaved, setShowSaved] = useState(false);

  useEffect(() => {
    if (!savedAt) return;
    setShowSaved(true);
    const t = setTimeout(() => setShowSaved(false), 3000);
    return () => clearTimeout(t);
  }, [savedAt]);

  const badges: Partial<Record<PageKey, number>> = {
    today: data.tasks.filter((t) => t.date === today() && !t.done).length,
    study: data.studyItems.filter((s) => !s.done && !!s.due && s.due <= today()).length,
    media: data.contentItems.filter((c) => c.status === 'ready').length,
    dev: data.projectTasks.filter((t) => t.status === 'doing').length,
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-title">我的工作台 🌸</div>
      <div className="sidebar-sub">⋆｡°✩ 属于我的小天地 ✩°｡⋆</div>
      <nav className="sidebar-nav">
        {NAV.map((node, i) => {
          if (node.type === 'group') {
            return node.label ? (
              <div className="sidebar-group" key={`g-${i}`}>
                {node.label}
              </div>
            ) : (
              <div className="sidebar-gap" key={`g-${i}`} />
            );
          }
          const badge = badges[node.key] ?? 0;
          return (
            <button
              key={node.key}
              type="button"
              className={`nav-item${page === node.key ? ' active' : ''}`}
              data-testid={`nav-${node.key}`}
              onClick={() => onNavigate(node.key)}
            >
              <span className="nav-icon">{node.icon}</span>
              <span className="nav-label">{node.label}</span>
              {badge > 0 && <span className="nav-badge">{badge}</span>}
            </button>
          );
        })}
      </nav>
      <div className="sidebar-bottom" data-testid="saved-indicator">
        {showSaved && savedAt ? `✓ 已保存 ${fmtTime(savedAt)}` : ''}
      </div>
    </aside>
  );
}
