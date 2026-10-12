import { useState } from 'react';
import { StoreProvider, useStore } from './store/StoreContext';
import Sidebar from './components/Sidebar';
import type { PageKey } from './types';
import { PIN_KEY, NeedPinError } from './lib/api';
import Home from './pages/Home';
import Today from './pages/Today';
import Study from './pages/Study';
import Assistant from './pages/Assistant';
import Media from './pages/Media';
import Dev from './pages/Dev';
import Consulting from './pages/Consulting';
import Fitness from './pages/Fitness';
import Diet from './pages/Diet';
import Games from './pages/Games';
import Design from './pages/Design';
import Settings from './pages/Settings';

/** 手机（同一 WiFi）第一次打开时，输入电脑上显示的口令 */
function PinGate() {
  const { reload } = useStore();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const v = pin.trim();
    if (!v || busy) return;
    setBusy(true);
    setErr('');
    localStorage.setItem(PIN_KEY, v);
    try {
      await reload();
      // 成功的话 reload 会把 needPin 置为 false，这里不用做什么
    } catch (e) {
      localStorage.removeItem(PIN_KEY);
      setErr(
        e instanceof NeedPinError && e.message && e.message !== '需要访问口令'
          ? e.message
          : '口令不对，再看一眼电脑上的「启动工作台」窗口',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pin-gate" data-testid="pin-gate">
      <div className="pin-card">
        <div className="pin-emoji">🌸</div>
        <div className="pin-title">我的工作台</div>
        <div className="pin-sub">
          为了不让同一个 WiFi 下的设备随便看到你的数据，
          <br />
          请输入电脑上「启动工作台」窗口里显示的口令
        </div>
        <input
          className="input"
          inputMode="numeric"
          autoFocus
          placeholder="6 位数字口令"
          data-testid="pin-input"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
        />
        {err && (
          <div className="text-danger" data-testid="pin-error">
            {err}
          </div>
        )}
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%', marginTop: 10 }}
          data-testid="pin-submit"
          disabled={busy || !pin.trim()}
          onClick={submit}
        >
          {busy ? '检查中…' : '进入工作台'}
        </button>
      </div>
    </div>
  );
}

function Shell() {
  const { ready, needPin } = useStore();
  const [page, setPage] = useState<PageKey>('home');

  if (needPin) return <PinGate />;

  if (!ready) {
    return <div className="boot">🌸 正在打开工作台…</div>;
  }

  return (
    <div className="app-shell">
      <Sidebar page={page} onNavigate={setPage} />
      <main className="app-main">
        {page === 'home' && <Home onNavigate={setPage} />}
        {page === 'today' && <Today />}
        {page === 'study' && <Study />}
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
