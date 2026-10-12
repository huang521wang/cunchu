import { test, expect } from '@playwright/test';
import { resetData } from './helpers';

const NAV = ['home', 'today', 'study', 'assistant', 'media', 'dev', 'consulting', 'fitness', 'diet', 'games', 'design', 'settings'];

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

test('M1: 应用能加载，全部导航入口都在', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.sidebar-title')).toContainText('我的工作台');
  for (const key of NAV) {
    await expect(page.getByTestId(`nav-${key}`)).toBeVisible();
  }
  await expect(page.getByTestId('page-home')).toBeVisible();
});

test('M1: 点击导航能在十二个页面之间切换', async ({ page }) => {
  await page.goto('/');
  for (const key of NAV) {
    await page.getByTestId(`nav-${key}`).click();
    await expect(page.getByTestId(`page-${key}`)).toBeVisible();
  }
});

test('M1: 刷新页面后应用仍然正常（数据接口可用）', async ({ page, request }) => {
  await page.goto('/');
  const res = await request.get('/api/all');
  expect(res.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('nav-home')).toBeVisible();
  await expect(page.getByTestId('page-home')).toBeVisible();
});
