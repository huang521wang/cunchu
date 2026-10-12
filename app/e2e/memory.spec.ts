import { test, expect } from '@playwright/test';
import http from 'node:http';
import { resetData } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

async function openMemoryTab(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByTestId('nav-assistant').click();
  await page.getByTestId('assistant-tab-memory').click();
  await expect(page.getByTestId('memory-tree')).toBeVisible();
}

test('记忆树：添加/编辑/置顶/搜索/删除，刷新后还在', async ({ page }) => {
  await openMemoryTab(page);
  await expect(page.getByTestId('tree-stat')).toContainText('记住了 0 件事');

  // 默认在「关于我」枝上添加
  await page.getByTestId('memory-input').fill('叫阿珑，住在成都');
  await page.getByTestId('memory-input').press('Enter');
  await expect(page.getByTestId('memory-list')).toContainText('叫阿珑，住在成都');
  await expect(page.getByTestId('tree-stat')).toContainText('记住了 1 件事');
  await expect(page.getByTestId('branch-label-about')).toContainText('关于我 · 1');

  // 切到「工作」枝再添加
  await page.getByTestId('branch-chip-work').click();
  await expect(page.getByTestId('branch-title')).toContainText('工作');
  await page.getByTestId('memory-input').fill('在做小程序项目');
  await page.getByTestId('memory-input').press('Enter');
  await expect(page.getByTestId('branch-count')).toContainText('1 条');
  await expect(page.getByTestId('branch-label-work')).toContainText('工作 · 1');

  // 回到「关于我」编辑 + 置顶
  await page.getByTestId('branch-chip-about').click();
  const card = page.getByTestId('memory-list').locator('.memory-card', { hasText: '叫阿珑' });
  await card.locator('.text').click();
  // 编辑态下卡片里是输入框（文字不再是文本内容），直接按列表范围找
  const editor = page.getByTestId('memory-list').locator('input');
  await editor.fill('叫阿珑，住在成都南边');
  await editor.press('Enter');
  await expect(page.getByTestId('memory-list')).toContainText('住在成都南边');

  await card.locator('[data-testid^="memory-pin-"]').click();
  await expect(page.getByTestId('memory-list').locator('.memory-card', { hasText: '叫阿珑' })).toHaveClass(/pinned/);

  // 再加一条，搜索只显示匹配的
  await page.getByTestId('memory-input').fill('早上习惯写代码');
  await page.getByTestId('memory-input').press('Enter');
  await expect(page.getByTestId('memory-list').locator('.memory-card')).toHaveCount(2);
  await page.getByTestId('memory-search').fill('代码');
  await expect(page.getByTestId('memory-list').locator('.memory-card')).toHaveCount(1);
  await page.getByTestId('memory-search').fill('');

  // 删除第二条
  const second = page.getByTestId('memory-list').locator('.memory-card', { hasText: '写代码' });
  await second.hover();
  await second.locator('[data-testid^="memory-del-"]').click();
  await expect(page.getByTestId('memory-list').locator('.memory-card')).toHaveCount(1);

  // 刷新后还在，置顶状态也保留
  await openMemoryTab(page);
  await expect(page.getByTestId('tree-stat')).toContainText('记住了 2 件事');
  await expect(page.getByTestId('memory-list')).toContainText('住在成都南边');
  await expect(page.getByTestId('memory-list').locator('.memory-card.pinned')).toHaveCount(1);
});

test('记忆树：对话里说"记住"→ 确认卡 → 入树（用桩模型）', async ({ page, request }) => {
  const stub = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ data: [{ id: 'stub-r1' }] }));
    }
    if (req.url === '/v1/chat/completions') {
      res.setHeader('Content-Type', 'text/event-stream');
      res.write('data: {"choices":[{"delta":{"content":"好的，我会记住的"}}]}\n\n');
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  const port = stub.address().port;
  try {
    await request.put('/api/settings', {
      data: { modelApi: { baseUrl: `http://127.0.0.1:${port}/v1`, model: 'stub-r1' } },
    });
    await page.goto('/');
    await page.getByTestId('nav-assistant').click();
    await expect(page.getByTestId('model-online')).toBeVisible();

    await page.getByTestId('chat-input').fill('记住：我周末不接工作电话');
    await page.getByTestId('chat-input').press('Enter');
    await expect(page.getByTestId('chat-answer').first()).toContainText('好的');

    // 确认卡出现，且已把"记住："前缀去掉
    await expect(page.getByTestId('memory-confirm')).toBeVisible();
    await expect(page.getByTestId('memory-confirm-text')).toHaveText('我周末不接工作电话');

    await page.getByTestId('memory-branch').selectOption('preference');
    await page.getByTestId('memory-save').click();
    await expect(page.getByTestId('assistant-toast')).toContainText('已记入记忆树');

    // 去看看 → 跳到记忆树，偏好枝上能看到
    await page.getByTestId('assistant-toast').getByRole('button', { name: '去看看' }).click();
    await expect(page.getByTestId('memory-tree')).toBeVisible();
    await page.getByTestId('branch-chip-preference').click();
    await expect(page.getByTestId('memory-list')).toContainText('我周末不接工作电话');

    // 数据也真的进了 memories 集合
    const memories = await (await request.get('/api/memories')).json();
    expect(memories.some((m: any) => m.branch === 'preference' && m.text === '我周末不接工作电话')).toBeTruthy();
  } finally {
    await new Promise((r) => stub.close(r));
  }
});

test('记忆树：🍃 按钮把回答收藏进树；设置里可关闭记忆', async ({ page, request }) => {
  const stub = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ data: [{ id: 'stub-r1' }] }));
    }
    if (req.url === '/v1/chat/completions') {
      res.setHeader('Content-Type', 'text/event-stream');
      res.write('data: {"choices":[{"delta":{"content":"建议用番茄钟试试"}}]}\n\n');
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  const port = stub.address().port;
  try {
    await request.put('/api/settings', {
      data: { modelApi: { baseUrl: `http://127.0.0.1:${port}/v1`, model: 'stub-r1' } },
    });
    await page.goto('/');
    await page.getByTestId('nav-assistant').click();
    await page.getByTestId('chat-input').fill('怎么提高专注力');
    await page.getByTestId('chat-input').press('Enter');
    await expect(page.getByTestId('chat-answer').first()).toContainText('番茄钟');

    await page.getByTestId('leaf-1').click();
    await expect(page.getByTestId('memory-confirm-text')).toHaveText('建议用番茄钟试试');
    await page.getByTestId('memory-save').click();
    const memories = await (await request.get('/api/memories')).json();
    expect(memories.some((m: any) => m.source === 'chat' && m.text.includes('番茄钟'))).toBeTruthy();

    // 设置页开关存在且可关
    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('memory-toggle')).toBeChecked();
    await page.getByTestId('memory-toggle').uncheck();
    const settings = await (await request.get('/api/settings')).json();
    expect(settings.memoryEnabled).toBe(false);
  } finally {
    await new Promise((r) => stub.close(r));
  }
});
