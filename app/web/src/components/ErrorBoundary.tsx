import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
  message: string;
}

/** [第三章·防白屏崩溃兜底] React 全局错误边界：任意子页面抛错时温和提示并支持一键恢复，绝不白屏 */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: String(error?.message || error || '页面渲染异常') };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info?.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="pin-gate" data-testid="error-boundary">
        <div className="pin-card">
          <div className="pin-emoji">🌸</div>
          <div className="pin-title">页面刚刚抖了一下</div>
          <div className="pin-sub">
            你的数据都安全保存在本机硬盘，没有丢失。
            <br />
            错误摘要：{this.state.message.slice(0, 120)}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 12 }}
            onClick={() => window.location.reload()}
          >
            刷新恢复工作台
          </button>
        </div>
      </div>
    );
  }
}
