import { useEffect, useRef, useState } from 'react';
import { NeedPinError, pFetch, logoutWb } from './lib/api';
import { useDevice } from './lib/device';
import { useAppUpdate } from './lib/updater';

interface GMsg {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

/** 访客极简壳（v1.74）：亲友码登录后看到的唯一界面——只能和月虹聊天。
 *  数据面由服务端裁剪（/api/all 对访客只回本人会话），这里只是配套 UI。 */
export default function GuestChat() {
  // [三端适配] 访客壳同样实时识别手机/平板/电脑并展示端标识
  const deviceSnap = useDevice();
  const upd = useAppUpdate();
  const [msgs, setMsgs] = useState<GMsg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    pFetch('/api/chatMessages')
      .then(async (r: Response) => {
        if (!r.ok) {
          const b = await r.json().catch(() => ({} as Record<string, string>));
          throw new Error(b.error || `加载聊天失败（${r.status}）`);
        }
        return r.json();
      })
      .then((a: unknown) => Array.isArray(a) && setMsgs(a as GMsg[]))
      .catch((e) => {
        setErr(String((e as Error).message || e));
      });
  }, []);

  useEffect(() => {
    const el = boxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, busy]);

  const send = async () => {
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true);
    setErr('');
    setText('');
    const tmpUser: GMsg = { id: 'tmp-u', role: 'user', content: v, createdAt: new Date().toISOString() };
    const history = [...msgs, tmpUser].slice(-14).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
    setMsgs((prev) => [...prev, tmpUser]);
    try {
      const umRes = await pFetch('/api/chatMessages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'user', content: v }),
      });
      const um = await umRes.json().catch(() => ({} as GMsg & { error?: string }));
      if (!umRes.ok || !um.id) {
        throw new Error(um.error || `发送失败（${umRes.status}）`);
      }
      setMsgs((prev) => [...prev.filter((m) => m.id !== 'tmp-u'), um]);
      const aRes = await pFetch('/api/chat-once', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [...history] }),
      });
      const a = (await aRes.json().catch(() => ({}))) as { content?: string; error?: string };
      if (!aRes.ok) throw new Error(a.error || '她没听清，待会儿再试');
      const content = String(a.content || '').trim() || '……（她今天不太舒服，等会儿再聊）';
      const amRes = await pFetch('/api/chatMessages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'assistant', content }),
      });
      const am = await amRes.json().catch(() => null);
      if (amRes.ok && am && am.id) {
        setMsgs((prev) => [...prev, am]);
      } else {
        setMsgs((prev) => [...prev, { id: 'tmp-a-' + Date.now(), role: 'assistant', content, createdAt: new Date().toISOString() }]);
      }
    } catch (e) {
      if (e instanceof NeedPinError || /停用/.test(String((e as Error).message || ''))) {
        logoutWb();
        location.reload();
        return;
      }
      setMsgs((prev) => prev.filter((m) => m.id !== 'tmp-u'));
      setText(v);
      setErr(String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-shell" data-testid="guest-chat">
      <main className="app-main app-main-full">
        <div className="card chat-main-card">
          {upd.showBanner && upd.remote && (
            <div className="update-banner" data-testid="update-banner" role="status">
              <span>🌸 发现新版本 <b>{upd.remote.version}</b></span>
              <button type="button" className="btn btn-primary btn-sm" data-testid="update-apply" disabled={upd.updating} onClick={() => void upd.applyNow()}>
                {upd.updating ? '更新中…' : '立即更新'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={upd.dismiss}>稍后</button>
            </div>
          )}
          <div className="card-head">
            <span className="card-title">🌙 柳月虹 · 访客模式</span>
            <span className={`device-badge device-badge-${deviceSnap.kind}`} data-testid="device-badge" title={deviceSnap.meta.label}>
              {deviceSnap.meta.icon} {deviceSnap.meta.shortLabel}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginLeft: 'auto' }}
              onClick={() => {
                logoutWb();
                location.reload();
              }}
            >
              退出
            </button>
          </div>
          <div className="chat-list" ref={boxRef} style={{ overflowY: 'auto', flex: 1, minHeight: 240 }}>
            {msgs.length === 0 && !busy && (
              <div className="row-sub" style={{ padding: 14, textAlign: 'center' }}>
                你好呀，我是月虹 🌸 有什么想聊的，直接说——这里只有你和我。
              </div>
            )}
            {msgs.map((m) => (
              <div key={m.id} className={`chat-msg ${m.role === 'user' ? 'user' : 'assistant'}`}>
                <div className="bubble">{m.content}</div>
              </div>
            ))}
            {busy && <div className="chat-msg assistant"><div className="bubble">正在想… 🌙</div></div>}
          </div>
          {err && <div className="text-danger" style={{ padding: '4px 10px' }}>{err}</div>}
          <div className="input-row" style={{ borderTop: '1px solid rgba(120,120,150,.15)', padding: 10 }}>
            <input
              className="input grow"
              placeholder="和月虹说点什么…"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter' && !busy) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button type="button" className="btn btn-primary" onClick={send} disabled={busy || !text.trim()}>
              发送
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
