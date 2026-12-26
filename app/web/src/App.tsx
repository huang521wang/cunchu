import { useState } from 'react';
import { StoreProvider, useStore } from './store/StoreContext';
import { PIN_KEY, ROLE_KEY, NeedPinError, loginWithCode, redeemRecovery, wbDevice } from './lib/api';
import ErrorBoundary from './components/ErrorBoundary';
import Assistant from './pages/Assistant';
import GuestChat from './GuestChat';

/** 手机/平板（同一 WiFi）第一次打开时输入口令：主人码=管理员，亲友码=访客，恢复码=一次性应急管理员（v1.74） */
function PinGate() {
  const { reload } = useStore();
  const [mode, setMode] = useState<'code' | 'recovery'>('code');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const v = pin.trim();
    if (!v || busy) return;
    setBusy(true);
    setErr('');
    try {
      if (mode === 'recovery') {
        await redeemRecovery(v);
        await reload();
      } else {
        let loginErr = '';
        try {
          const res = await loginWithCode(v); // 新版：换设备令牌 + 角色；服务端记设备码
          if (res.role === 'admin') localStorage.setItem(PIN_KEY, v);
          await reload();
        } catch (le) {
          loginErr = String((le as Error).message || le);
          if (/停用|锁|5 分钟/.test(loginErr)) throw le;
          // 兼容老服务端 / 仅校验 x-workbench-pin 的场景：服务端带 x-wb-fallback 不双倍计数，并保留原登录报错
          await reload(v, loginErr);
        }
        void loginErr;
      }
      setBusy(false);
    } catch (e) {
      const msg = e instanceof NeedPinError ? e.message : String((e as Error).message || e);
      setErr(msg || (mode === 'recovery' ? '恢复码不对，请核对后重试' : '口令不对，再看一眼电脑上的「启动工作台」窗口'));
      setBusy(false);
    }
  };

  return (
    <div className="pin-gate" data-testid="pin-gate">
      <div className="pin-card">
        <div className="pin-emoji">🌸</div>
        <div className="pin-title">AI 助手</div>
        <div className="pin-sub">
          {mode === 'recovery' ? (
            <>
              应急通道：输入电脑「设置 → 设备与门禁」里保存的<strong>恢复码</strong>，
              <br />
              登录后立即获得管理员权限，旧恢复码自动作废并换新。
            </>
          ) : (
            <>
              主人的口令在电脑上「启动工作台」窗口里；
              <br />
              家人朋友用阿珑发的<strong>亲友码</strong>——进去只能陪月虹聊天，看不到你的数据。
            </>
          )}
        </div>
        <input
          className="input"
          inputMode={mode === 'recovery' ? 'text' : 'numeric'}
          autoFocus
          placeholder={mode === 'recovery' ? 'RECOVER-XXXXXXXX-XXXXXX' : '6 位数字口令 / 亲友码'}
          data-testid="pin-input"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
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
          {busy ? '检查中…' : mode === 'recovery' ? '使用恢复码解锁' : '进入 AI 助手'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ width: '100%', marginTop: 6 }}
          data-testid="pin-mode-toggle"
          disabled={busy}
          onClick={() => {
            setMode((m) => (m === 'code' ? 'recovery' : 'code'));
            setPin('');
            setErr('');
          }}
        >
          {mode === 'recovery' ? '← 返回口令 / 亲友码登录' : '🔑 忘带口令？用恢复码应急解锁'}
        </button>
        <div className="row-sub" style={{ marginTop: 10, textAlign: 'center' }} data-testid="pin-device">
          本机设备码：{wbDevice()}（主人可在「设置 → 设备与门禁」里给它定级）
        </div>
      </div>
    </div>
  );
}

function Shell() {
  const { ready, needPin, guest } = useStore();

  if (guest) return <GuestChat />;

  if (needPin) return <PinGate />;

  if (!ready) {
    return <div className="boot">🌸 正在打开 AI 助手…</div>;
  }

  // v3：没有左侧导航了——整个应用就是 AI 助手，一切功能在右侧工具箱里
  return (
    <div className="app-shell">
      <main className="app-main app-main-full">
        <Assistant />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
