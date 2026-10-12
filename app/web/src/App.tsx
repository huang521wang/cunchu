import { useState } from 'react';
import { StoreProvider, useStore } from './store/StoreContext';
import Sidebar from './components/Sidebar';
import type { PageKey } from './types';
import Home from './pages/Home';
import Today from './pages/Today';
import Assistant from './pages/Assistant';
import Media from './pages/Media';
import Dev from './pages/Dev';
import Consulting from './pages/Consulting';
import Fitness from './pages/Fitness';
import Diet from './pages/Diet';
import Games from './pages/Games';
import Design from './pages/Design';
import Settings from './pages/Settings';

function Shell() {
  const { ready } = useStore();
  const [page, setPage] = useState<PageKey>('home');

  if (!ready) {
    return <div className="boot">🌸 正在打开工作台…</div>;
  }

  return (
    <div className="app-shell">
      <Sidebar page={page} onNavigate={setPage} />
      <main className="app-main">
        {page === 'home' && <Home onNavigate={setPage} />}
        {page === 'today' && <Today />}
        {page === 'assistant' && <Assistant onNavigate={setPage} />}
        {page === 'media' && <Media />}
        {page === 'dev' && <Dev />}
        {page === 'consulting' && <Consulting />}
        {page === 'fitness' && <Fitness />}
        {page === 'diet' && <Diet />}
        {page === 'games' && <Games />}
        {page === 'design' && <Design />}
        {page === 'settings' && <Settings />}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
