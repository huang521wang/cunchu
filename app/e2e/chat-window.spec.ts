import { test, expect } from '@playwright/test';
import { resetData, useStubModel, releaseStubModel } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetData(request);
  await useStubModel(request);
});
test.afterEach(async () => {
  await releaseStubModel();
});

test('聊天窗口化：首屏只渲染最近 80 条，「加载更早」补齐后总数一致', async ({ page, request }) => {
  // 造 120 条，超过默认窗口 80，触发窗口化
  for (let i = 0; i < 120; i++) {
    await request.post('/api/chatMessages', {
      data: { role: i % 2 ? 'assistant' : 'user', content: `窗口测试第${i}条内容` },
    });
  }
  await page.goto('/');
  const list = page.getByTestId('chat-list');
  await expect(list).toBeVisible();
  await page.waitForTimeout(700);

  // 首屏：渲染的消息数应 ≈80（窗口），远少于全部 120
  const initialCount = await list.locator('.chat-msg').count();
  expect(initialCount).toBeLessThanOrEqual(82);
  expect(initialCount).toBeGreaterThanOrEqual(78);

  // 顶部出现「加载更早」，标注隐藏的条数 = 120-80 = 40
  const more = page.getByTestId('chat-load-earlier');
  await expect(more).toBeVisible();
  await expect(more).toContainText('40');

  // 点击补齐：全部 120 条渲染，按钮消失
  await more.click();
  await page.waitForTimeout(600);
  const fullCount = await list.locator('.chat-msg').count();
  expect(fullCount).toBe(120);
  await expect(page.getByTestId('chat-load-earlier')).toHaveCount(0);
});
