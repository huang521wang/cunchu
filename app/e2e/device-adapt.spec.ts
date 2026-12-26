import { test, expect, devices } from '@playwright/test';
import { resetData, useStubModel, releaseStubModel } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetData(request);
  await useStubModel(request);
});
test.afterEach(async () => {
  await releaseStubModel();
});

test('三端分流：手机有底部 Dock 隐藏桌面项；平板无 Dock 有办公项无屏幕助手；桌面全开', async ({ browser, request }) => {
  test.setTimeout(90_000); // 三端上下文 + 模型状态探测，30s 默认预算在满载机器上会误报
  // 1) 手机端（iPhone 13）
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  try {
    const mp = await ctx.newPage();
    await mp.goto('/');
    await expect(mp.getByTestId('phone-dock')).toBeVisible();
    // Dock 热区够大（≥44px）
    const box = await mp.getByTestId('dock-today').boundingBox();
    expect(box && box.height >= 44).toBeTruthy();
    // 点 Dock 切页
    await mp.getByTestId('dock-today').click();
    await expect(mp.getByTestId('page-today')).toBeVisible();
    // 手机不该出现：屏幕助手、开发工作（工具箱内）
    await expect(mp.getByTestId('toolbox-settings')).toBeVisible();
    await expect(mp.getByTestId('toolbox-screen')).toHaveCount(0);
    await expect(mp.getByTestId('toolbox-dev')).toHaveCount(0);
    // 点 Dock「聊天」回到聊天，再从顶栏打开工具箱同样不含桌面专属项
    await mp.getByTestId('dock-chat').click();
    await expect(mp.getByTestId('assistant-toolbox')).toHaveCount(0);
    await mp.getByTestId('toolbox-open').click();
    await expect(mp.getByTestId('toolbox-settings')).toBeVisible();
    await expect(mp.getByTestId('toolbox-screen')).toHaveCount(0);
    await expect(mp.getByTestId('toolbox-dev')).toHaveCount(0);
  } finally {
    await ctx.close();
  }

  // 2) 平板端（红米 KPad / iPad 竖屏）：无底部 Dock、保留办公重镇（dev）、隐藏桌面专属屏幕助手（screen）
  const padCtx = await browser.newContext({
    viewport: { width: 820, height: 1180 },
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; 23893RPDTC) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  });
  try {
    const pp = await padCtx.newPage();
    await pp.goto('/');
    await expect(pp.locator('html')).toHaveAttribute('data-device', 'pad');
    await expect(pp.getByTestId('phone-dock')).toHaveCount(0);
    await pp.getByTestId('toolbox-open').click();
    await expect(pp.getByTestId('toolbox-dev')).toBeVisible();
    await expect(pp.getByTestId('toolbox-consulting')).toBeVisible();
    await expect(pp.getByTestId('toolbox-screen')).toHaveCount(0);
  } finally {
    await padCtx.close();
  }

  // 3) 桌面端：无 Dock、屏幕助手在
  const dpCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const dp = await dpCtx.newPage();
    await dp.goto('/');
    await expect(dp.locator('html')).toHaveAttribute('data-device', 'pc');
    await expect(dp.getByTestId('phone-dock')).toHaveCount(0);
    await dp.getByTestId('toolbox-open').click();
    await expect(dp.getByTestId('toolbox-screen')).toBeVisible();
    await expect(dp.getByTestId('toolbox-dev')).toBeVisible();
  } finally {
    await dpCtx.close();
  }
});
