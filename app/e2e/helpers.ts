import { APIRequestContext, expect } from '@playwright/test';

/** 每个测试开始前，把服务端数据清空，保证测试之间互不影响 */
export async function resetData(request: APIRequestContext): Promise<void> {
  const res = await request.post('/api/wipe', { data: { confirm: '清空' } });
  expect(res.ok()).toBeTruthy();
}
