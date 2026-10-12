import { test, expect } from '@playwright/test';
import { resetData } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

test('手机端：底部导航可用，页面没有横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByTestId('page-home')).toBeVisible();

  // 底部导航条（侧边栏在窄屏变横条）：点几个页面都能切
  for (const key of ['today', 'study', 'assistant', 'fitness', 'settings']) {
    await page.getByTestId(`nav-${key}`).click();
    await expect(page.getByTestId(`page-${key}`)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `页面 ${key} 横向溢出了 ${overflow}px`).toBeLessThanOrEqual(1);
  }
});

test('手机端：首次打开要输访问口令，输对了才能进', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // 模拟"来自局域网、还没带口令"：带对口令才放行
  await page.route('**/api/all', async (route) => {
    const pin = route.request().headers()['x-workbench-pin'];
    if (pin === '123456') return route.fallback();
    return route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: '需要访问口令', needPin: true }),
    });
  });

  await page.goto('/');
  await expect(page.getByTestId('pin-gate')).toBeVisible();

  // 先输错的 → 提示口令不对
  await page.getByTestId('pin-input').fill('000000');
  await page.getByTestId('pin-submit').click();
  await expect(page.getByTestId('pin-error')).toBeVisible();

  // 输对的 → 进入工作台
  await page.getByTestId('pin-input').fill('123456');
  await page.getByTestId('pin-submit').click();
  await expect(page.getByTestId('page-home')).toBeVisible();
  await expect(page.getByTestId('nav-assistant')).toBeVisible();
});
