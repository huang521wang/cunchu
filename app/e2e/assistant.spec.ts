import { test, expect } from '@playwright/test';
import { resetData } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

test('M9: 对话区就位但未接入模型（输入禁用）', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-assistant').click();
  await expect(page.getByTestId('chat-placeholder')).toContainText('接入模型后');
  await expect(page.getByTestId('chat-input')).toBeDisabled();
  await expect(page.getByTestId('chat-send')).toBeDisabled();
});

test('M9: 8 个快捷操作都能一步记入对应模块', async ({ page, request }) => {
  // 预置：客户（记工时要用）+ 游戏条目（记时长要用）
  await request.post('/api/clients', { data: { name: '测试客户', note: '' } });
  await request.post('/api/gameItems', {
    data: { name: '测试游戏', category: 'game', status: 'playing', progressNote: '' },
  });

  await page.goto('/');
  await page.getByTestId('nav-assistant').click();
  const toast = page.getByTestId('assistant-toast');

  // 1. 加任务（带优先级），并用"去看看"跳转验证
  await page.getByTestId('quick-task').click();
  await page.getByTestId('q-task-title').fill('快捷加的任务');
  await page.getByTestId('q-task-priority').selectOption('high');
  await page.getByTestId('q-save').click();
  await expect(toast).toContainText('已记入今日计划');
  await toast.getByRole('button', { name: '去看看' }).click();
  await expect(page.getByTestId('page-today')).toBeVisible();
  await expect(page.getByTestId('today-task-list')).toContainText('快捷加的任务');

  // 2. 记备忘
  await page.getByTestId('nav-assistant').click();
  await page.getByTestId('quick-memo').click();
  await page.getByTestId('q-memo-text').fill('快捷记的备忘');
  await page.getByTestId('q-save').click();
  await expect(toast).toContainText('已记入快速备忘');

  // 3. 健身打卡
  await page.getByTestId('quick-workout').click();
  await page.getByTestId('q-workout-note').fill('快捷打卡');
  await page.getByTestId('q-save').click();
  await expect(toast).toContainText('已记入健身计划');

  // 4. 记体重
  await page.getByTestId('quick-weight').click();
  await page.getByTestId('q-weight').fill('70.5');
  await page.getByTestId('q-save').click();
  await expect(toast).toContainText('已记入健身计划');

  // 5. 记工时
  await page.getByTestId('quick-hours').click();
  await page.getByTestId('q-hours-client').selectOption({ label: '测试客户' });
  await page.getByTestId('q-hours-hours').fill('2');
  await page.getByTestId('q-hours-note').fill('快捷记的工时');
  await page.getByTestId('q-save').click();
  await expect(toast).toContainText('已记入咨询工作');

  // 6. 加自媒体想法
  await page.getByTestId('quick-idea').click();
  await page.getByTestId('q-idea-text').fill('快捷记的灵感');
  await page.getByTestId('q-save').click();
  await expect(toast).toContainText('已记入自媒体灵感库');

  // 7. 记饮食（午餐）
  await page.getByTestId('quick-meal').click();
  await page.getByTestId('q-meal-slot').selectOption('lunch');
  await page.getByTestId('q-meal-text').fill('快捷记的午餐');
  await page.getByTestId('q-save').click();
  await expect(toast).toContainText('已记入饮食计划');

  // 8. 记游戏时长
  await page.getByTestId('quick-playtime').click();
  await page.getByTestId('q-playtime-item').selectOption({ label: '测试游戏' });
  await page.getByTestId('q-playtime-hours').fill('1.5');
  await page.getByTestId('q-save').click();
  await expect(toast).toContainText('已记入游戏娱乐');

  // 所有数据都真的写进了对应模块
  const tasks = await (await request.get('/api/tasks')).json();
  expect(tasks.some((x: any) => x.title === '快捷加的任务' && x.priority === 'high')).toBeTruthy();
  const memos = await (await request.get('/api/memos')).json();
  expect(memos.some((x: any) => x.text === '快捷记的备忘')).toBeTruthy();
  const workouts = await (await request.get('/api/workoutLogs')).json();
  expect(workouts.some((x: any) => x.note === '快捷打卡')).toBeTruthy();
  const weights = await (await request.get('/api/weightLogs')).json();
  expect(weights.some((x: any) => x.weight === 70.5)).toBeTruthy();
  const entries = await (await request.get('/api/timeEntries')).json();
  expect(entries.some((x: any) => x.hours === 2 && x.note === '快捷记的工时')).toBeTruthy();
  const ideas = await (await request.get('/api/ideas')).json();
  expect(ideas.some((x: any) => x.text === '快捷记的灵感')).toBeTruthy();
  const meals = await (await request.get('/api/mealDays')).json();
  expect(meals.some((x: any) => (x.lunch || '').includes('快捷记的午餐'))).toBeTruthy();
  const playlogs = await (await request.get('/api/playLogs')).json();
  expect(playlogs.some((x: any) => x.hours === 1.5)).toBeTruthy();
});
