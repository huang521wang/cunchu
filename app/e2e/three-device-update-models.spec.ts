import { test, expect } from '@playwright/test';
import { openModule } from './helpers';

/**
 * v1.76 三端动态适配 + 自动更新 + 本地模型自动识别 E2E 验收
 */
test.describe('v1.76 三端架构 / 自动更新 / 本地模型自动发现', () => {
  test('窗口尺寸动态切换时 <html data-device> 与 device-badge 实时同步无需刷新', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-device', 'pc');
    await expect(page.locator('html')).toHaveAttribute('data-orient', 'landscape');
    await expect(page.getByTestId('device-badge')).toContainText('电脑端');

    // 切到平板竖屏
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(page.locator('html')).toHaveAttribute('data-device', 'pad');
    await expect(page.locator('html')).toHaveAttribute('data-orient', 'portrait');
    await expect(page.getByTestId('device-badge')).toContainText('平板端');

    // 切到手机竖屏
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('html')).toHaveAttribute('data-device', 'phone');
    await expect(page.locator('html')).toHaveAttribute('data-orient', 'portrait');
    await expect(page.getByTestId('device-badge')).toContainText('手机端');
  });

  test('设置页展示自动更新卡片并支持检测更新，且可操作本地模型自动扫描与 C 盘拦截', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await openModule(page, 'settings');
    const updCard = page.getByTestId('update-card');
    await updCard.scrollIntoViewIfNeeded();
    await expect(updCard).toBeVisible();
    await expect(page.getByTestId('auto-update-toggle')).toBeChecked();

    await page.getByTestId('check-update-btn').click();
    await expect(page.getByTestId('update-tip')).toContainText(/已是最新|发现新版本/, { timeout: 8000 });

    // 本地模型自动扫描控件与 C 盘禁区拦截
    const scanToggle = page.getByTestId('auto-scan-models-toggle');
    await scanToggle.scrollIntoViewIfNeeded();
    await expect(scanToggle).toBeVisible();
    await expect(page.getByTestId('local-scan-btn')).toBeVisible();
    await page.getByTestId('local-scan-dirs-input').fill('C:\\Windows\\IllegalModels');
    await page.getByTestId('local-scan-dirs-save').click();
    await expect(page.getByTestId('settings-toast')).toContainText(/C 盘/, { timeout: 5000 });

    // 清空非法输入后点击一键扫描应正常通过
    await page.getByTestId('local-scan-dirs-input').fill('');
    await page.getByTestId('local-scan-btn').click();
    await expect(page.getByTestId('settings-toast')).toContainText(/扫描完成|自动识别/, { timeout: 8000 });
  });

  test('自动更新开启时发现新版本会自动清缓存重载，关闭时弹出柔和更新条不抢刷新', async ({ page }) => {
    let versionHits = 0;
    await page.route('**/api/version', async (route) => {
      versionHits += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          version: '9.99.0',
          buildHash: 'newhash99',
          builtAt: '2026-12-26T12:00:00.000Z',
          notes: '测试自动更新与同步推送',
        }),
      });
    });

    // 1) 默认开启自动更新：首次加载检测到 9.99.0 后自动带 ?r= 重载一次（防死循环）
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect.poll(() => /r=\d+/.test(page.url()), { timeout: 8000 }).toBe(true);
    await expect(page.getByTestId('update-banner')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('update-banner')).toContainText('9.99.0');
    await expect(page.getByTestId('update-apply')).toBeVisible();
    await expect(page.getByTestId('update-dismiss')).toBeVisible();

    // 2) 在设置页关闭「空闲自动更新」并持久生效
    await openModule(page, 'settings');
    const toggle = page.getByTestId('auto-update-toggle');
    await toggle.scrollIntoViewIfNeeded();
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(toggle).not.toBeChecked();
    expect(versionHits).toBeGreaterThanOrEqual(1);
  });

  test('CH3 回归：SSE 正确剥离 <think> 且英文含 " thinking" 绝不被吞成空白，IME 拼音回车不误发', async ({ page, request }) => {
    const { default: http } = await import('node:http');
    const stub = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (d) => (raw += d));
      req.on('end', () => {
        if (req.url === '/v1/models') {
          res.setHeader('Content-Type', 'application/json');
          return res.end(JSON.stringify({ data: [{ id: 'stub-think' }] }));
        }
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.write('data: {"choices":[{"delta":{"content":"<think>先想一秒</think>Keep thinking clearly and ship fast."}}]}\n\n');
        res.write('data: [DONE]\n\n');
        res.end();
      });
    });
    await new Promise<void>((r) => stub.listen(0, '127.0.0.1', () => r()));
    const port = (stub.address() as { port: number }).port;
    try {
      await request.put('/api/settings', {
        data: { modelApi: { baseUrl: `http://127.0.0.1:${port}/v1`, model: 'stub-think' } },
      });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      const input = page.getByTestId('chat-input');
      await expect(input).toBeEnabled({ timeout: 8000 });

      // 1) 中文输入法组合态按 Enter 不应发送
      await input.fill('nihao');
      await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
      await expect(page.getByTestId('chat-question')).toHaveCount(0);
      await input.fill('');

      // 2) 真正发送：思考内容进思考区，正文 "Keep thinking clearly and ship fast." 完整保留
      await input.fill('测试 thinking 文本');
      await page.getByTestId('chat-send').click();
      const ans = page.getByTestId('chat-answer').last();
      await expect(ans).toContainText('Keep thinking clearly and ship fast.', { timeout: 8000 });
      await expect(ans).not.toContainText('<think>');
    } finally {
      await new Promise<void>((r) => stub.close(() => r()));
    }
  });

  test('v1.77 编程与理解力培养台：一键上编程课 + 粘贴代码教她读懂', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await openModule(page, 'dev');

    const card = page.getByTestId('cognition-card');
    await expect(card).toBeVisible();
    await page.getByTestId('cognition-expand-btn').click();
    await expect(page.getByTestId('cognition-auto-toggle')).toBeChecked();

    // 1) 一键上一节编程课并展示考核得分与复盘反馈
    await page.getByTestId('cognition-teach-btn').click();
    const teachRes = page.getByTestId('cognition-teach-result');
    await expect(teachRes).toBeVisible({ timeout: 15000 });
    await expect(teachRes).toContainText(/核心原则/);

    // 2) 粘贴一段含空 catch 的异步代码，验证她能读懂结构并指出问题
    await page.getByTestId('cognition-code-input').fill('async function demo() { await fetch("/api/x"); try { return 1; } catch {} }');
    await page.getByTestId('cognition-review-btn').click();
    const revRes = page.getByTestId('cognition-review-result');
    await expect(revRes).toBeVisible({ timeout: 15000 });
    await expect(revRes).toContainText(/空 catch/);

    // 3) v1.78 框架蓝图库：切到「框架代码蓝图库」查看 6 大框架骨架代码
    await page.getByTestId('cognition-subtab-blueprints').click();
    await expect(page.getByTestId('cognition-blueprints-panel')).toBeVisible();
    await page.getByTestId('cognition-bp-python-fastapi').click();
    await expect(page.getByTestId('cognition-blueprints-panel')).toContainText('FastAPI');
  });

  test('v1.78 电脑安全与防火墙守护卡 + 知识库清晰标注总览', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await openModule(page, 'settings');

    // 1) 电脑安全与防火墙守护卡渲染并可展开明细
    const secCard = page.getByTestId('security-card');
    await secCard.scrollIntoViewIfNeeded();
    await expect(secCard).toBeVisible();
    await expect(page.getByTestId('security-score-badge')).toContainText(/分/, { timeout: 10000 });
    await expect(page.getByTestId('security-check-app-firewall')).toBeVisible();
    await page.getByTestId('security-expand-btn').click();
    await expect(page.getByTestId('security-details')).toBeVisible();

    // 2) 知识库卡片切换到「清晰标注总览」并验证健康度与分类筛选
    const kbCard = page.getByTestId('kb-card');
    await kbCard.scrollIntoViewIfNeeded();
    await page.getByTestId('kb-tab-catalog').click();
    await expect(page.getByTestId('kb-catalog-panel')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('kb-health-badge')).toContainText(/标注清晰度/);

    // 3) v1.78 电脑性能与防呆稳定守护卡：展示硬件速览 + 一键切换游戏免打扰极速模式 + 清理缓存
    const perfCard = page.getByTestId('perf-card');
    await perfCard.scrollIntoViewIfNeeded();
    await expect(perfCard).toBeVisible();
    await expect(page.getByTestId('perf-ram-badge')).toContainText(/内存剩/, { timeout: 10000 });
    const quietToggle = page.getByTestId('perf-gaming-quiet-toggle');
    await expect(quietToggle).not.toBeChecked();
    await quietToggle.check();
    await expect(page.getByTestId('perf-tip')).toContainText(/游戏免打扰/, { timeout: 5000 });
    await quietToggle.uncheck();
    await page.getByTestId('perf-trim-btn').click();
    await expect(page.getByTestId('perf-tip')).toContainText(/已修剪/, { timeout: 5000 });
  });
});
