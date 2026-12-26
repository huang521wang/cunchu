import { test, expect } from '@playwright/test';
import http from 'node:http';
import { resetData, openModule } from './helpers';

let jsonStub: http.Server | null = null;

async function startJsonStub(request: Parameters<typeof resetData>[0]) {
  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      if (req.url === '/v1/models') {
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ data: [{ id: 'stub-json' }] }));
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: '你好呀，我是月虹 🌸 这是访客测试回信' } }] }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  jsonStub = srv;
  const port = (srv.address() as { port: number }).port;
  const res = await request.put('/api/settings', {
    data: {
      models: [{ id: 'stub-json', name: '桩', type: 'local', baseUrl: `http://127.0.0.1:${port}/v1`, model: 'stub-json', apiKey: '' }],
      activeModelId: 'stub-json',
      autoRoute: false,
    },
  });
  expect(res.ok()).toBeTruthy();
}

async function stopJsonStub() {
  if (jsonStub) {
    await new Promise<void>((r) => jsonStub!.close(() => r()));
    jsonStub = null;
  }
}

test.beforeEach(async ({ request }) => {
  await resetData(request);
  await startJsonStub(request);
});

test.afterEach(async () => {
  await stopJsonStub();
});

test('v1.74 权限分级全链路：门禁卡改名/轮换 + 访客极简聊天隔离 + 恢复码应急解锁', async ({ page, request }) => {
  test.setTimeout(60_000);

  // 1) 管理员打开设置页：检查「设备与门禁」与「数据保险」卡
  await page.goto('/');
  await openModule(page, 'settings');
  await expect(page.getByTestId('gate-card')).toBeVisible();
  await expect(page.getByTestId('backup-card')).toBeVisible();

  // 点恢复演习一次 → 真实状态刷新，展示动态集合数（非写死 22）
  await page.getByTestId('backup-drill').click();
  await expect(page.getByTestId('backup-tip')).toContainText('演习通过');
  await expect(page.getByTestId('backup-status')).toContainText(/\d+ 集合可复活/);

  // 查看亲友码与恢复码
  await page.getByTestId('gate-secrets').click();
  await expect(page.getByTestId('gate-codes')).toBeVisible();
  const guestCode = (await page.getByTestId('gate-guest-code').textContent())?.trim() || '';
  const recoveryCode = (await page.getByTestId('gate-recovery-code').textContent())?.trim() || '';
  expect(guestCode).toMatch(/^\d{6}$/);
  expect(recoveryCode).toMatch(/^RECOVER-/);

  // 2) 模拟一台访客设备登录，在设置页给它改名并刷新验证持久化
  const guestLogin = await request.post('/api/auth/login', {
    headers: { 'X-Forwarded-For': '203.0.113.55' },
    data: { device: 'd-e2ekpad1', code: guestCode },
  });
  expect(guestLogin.status()).toBe(200);
  const { token: guestToken } = await guestLogin.json();

  await page.reload();
  await openModule(page, 'settings');
  await expect(page.getByTestId('gate-dev-d-e2ekpad1')).toBeVisible();
  await page.getByTestId('gate-rename-d-e2ekpad1').click();
  await page.getByTestId('gate-rename-input-d-e2ekpad1').fill('阿珑的红米KPad');
  await page.getByTestId('gate-rename-save-d-e2ekpad1').click();
  await expect(page.getByTestId('gate-name-d-e2ekpad1')).toHaveText('阿珑的红米KPad');

  // 刷新后备注名仍在
  await page.reload();
  await openModule(page, 'settings');
  await expect(page.getByTestId('gate-name-d-e2ekpad1')).toHaveText('阿珑的红米KPad');

  // 轮换亲友码（带确认弹窗防呆）→ 旧访客令牌立刻作废
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('gate-rotate-guest').click();
  await expect(page.getByTestId('gate-tip')).toContainText('亲友码已换新');
  const kicked = await request.get('/api/tasks', {
    headers: { 'X-Forwarded-For': '203.0.113.55', 'x-wb-token': guestToken },
  });
  expect(kicked.status()).toBe(401);

  // 读出新的亲友码
  await page.getByTestId('gate-secrets').click();
  const newGuestCode = (await page.getByTestId('gate-guest-code').textContent())?.trim() || '';
  expect(newGuestCode).toMatch(/^\d{6}$/);

  // 3) 新开模拟外网的浏览器上下文：测试 PinGate 防爆破不双倍计数 + 访客极简聊天 + 退出
  const extCtx = await page.context().browser()!.newContext();
  try {
    const ep = await extCtx.newPage();
    // 给所有 /api 请求注入 X-Forwarded-For，模拟外网/局域网非本机访问
    await ep.route('**/api/**', async (route) => {
      const headers = { ...route.request().headers(), 'x-forwarded-for': '203.0.113.88' };
      await route.continue({ headers });
    });

    await ep.goto('/');
    await expect(ep.getByTestId('pin-gate')).toBeVisible();

    // 连续输错 4 次 → 仍提示「口令不对」（不能错 3 次就提前被双倍计数锁死）
    for (let i = 0; i < 4; i++) {
      await ep.getByTestId('pin-input').fill('00000' + i);
      await ep.getByTestId('pin-submit').click();
      await expect(ep.getByTestId('pin-error')).toContainText('口令不对');
    }

    // 第 5 次输入正确亲友码 → 进入极简 GuestChat，看不到工具箱与私密数据
    await ep.getByTestId('pin-input').fill(newGuestCode);
    await ep.getByTestId('pin-submit').click();
    await expect(ep.getByTestId('guest-chat')).toBeVisible();
    await expect(ep.getByTestId('toolbox-open')).toHaveCount(0);

    // 访客发一条消息，走通极简聊天
    await ep.getByPlaceholder('和月虹说点什么…').fill('你好月虹');
    await ep.getByRole('button', { name: '发送' }).click();
    await expect(ep.getByTestId('guest-chat')).toContainText('访客测试回信');

    // 校验服务端硬隔离：拿访客令牌直摸 /api/tasks → 403
    const gTok = await ep.evaluate(() => localStorage.getItem('workbench-token') || '');
    expect(gTok.length).toBeGreaterThan(20);
    const forbid = await request.get('/api/tasks', {
      headers: { 'X-Forwarded-For': '203.0.113.88', 'x-wb-token': gTok },
    });
    expect(forbid.status()).toBe(403);

    // 访客退出 → 回到 PinGate
    await ep.getByRole('button', { name: '退出' }).click();
    await expect(ep.getByTestId('pin-gate')).toBeVisible();

    // 4) 应急第 2 层：切换到恢复码模式，输入一次性恢复码 → 直接解锁完整管理员工作台
    await ep.getByTestId('pin-mode-toggle').click();
    await ep.getByTestId('pin-input').fill(recoveryCode);
    await ep.getByTestId('pin-submit').click();
    await expect(ep.getByTestId('page-assistant')).toBeVisible();
    await expect(ep.getByTestId('guest-chat')).toHaveCount(0);
    await expect(ep.getByTestId('toolbox-open')).toBeVisible();

    // 旧恢复码必须已作废
    const reuse = await request.post('/api/auth/redeem-recovery', {
      headers: { 'X-Forwarded-For': '203.0.113.99' },
      data: { code: recoveryCode },
    });
    expect(reuse.status()).toBe(401);
  } finally {
    await extCtx.close();
  }
});
