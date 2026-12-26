import { test, expect } from '@playwright/test';
import { resetData, openModule } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

test('学习通桥：自测邮件进通知、配置保存且授权码不回显', async ({ page, request }) => {
  await page.goto('/');
  await openModule(page, 'study');
  const card = page.getByTestId('xxt-card');
  await expect(card).toBeVisible();

  // ① 自测：模拟一封学习通作业邮件 → 进通知列表（真实管道）
  await page.getByTestId('xxt-sim-toggle').click();
  await page.getByTestId('xxt-sim-input').fill('【高等数学】作业提醒：第三章课后习题\n课程【高等数学】有一份作业「第三章课后习题」，截止 10月30日 23:00 提交，要求手写拍照上传。\n—— 来自学习通');
  await page.getByTestId('xxt-sim-run').click();
  await expect(page.getByTestId('xxt-toast')).toContainText('认出来', { timeout: 10000 });
  await expect(card).toContainText('第三章课后习题');
  await expect(card).toContainText('高等数学');
  // 直连学习通入口在位（未连接状态）
  await expect(page.getByTestId('xxt-connect-btn')).toBeVisible();
  await expect(card).toContainText('只读');
  // 作业自动进了学习计划
  await expect(page.getByTestId('page-study')).toContainText('第三章课后习题');

  // ② 配置保存：授权码只存不回显
  await page.getByTestId('xxt-user').fill('abc@qq.com');
  await page.getByTestId('xxt-authcode').fill('SECRET-DONT-ECHO');
  await page.getByTestId('xxt-save').click();
  await expect(page.getByTestId('xxt-toast')).toContainText('已保存');
  const mw = await (await request.get('/api/mailwatch')).json();
  expect(mw.config.user).toBe('abc@qq.com');
  expect(mw.config.authCodeSet).toBe(true);
  expect(JSON.stringify(mw)).not.toContain('SECRET-DONT-ECHO', '接口绝不能回显授权码');

  // ③ 开启监听开关生效
  await page.getByTestId('xxt-toggle').click();
  await expect(page.getByTestId('xxt-state')).toHaveText('邮箱监听中', { timeout: 8000 });

  // ④ 非法邮件不被学习通认领（自测区在①已展开，保持展开直接填）
  await page.getByTestId('xxt-sim-input').scrollIntoViewIfNeeded();
  await page.getByTestId('xxt-sim-input').fill('双十一大促，全场五折！');
  await page.getByTestId('xxt-sim-run').click();
  await expect(page.getByTestId('xxt-toast')).toContainText('没认出', { timeout: 8000 });
});

test('学习通新通道 UI：选课勾选按 courseids 同步、作业清单展开、提交要按两下', async ({ page, request }) => {
  await resetData(request);
  const HW = {
    id: 'a1b2c3d4-0000-0000-0000-000000000001',
    title: '第三章课后习题',
    course: '高等数学',
    due: '10月30日',
    status: 'drafted',
    needUpload: false,
    hasDraft: true,
    readAt: 0,
    draftLen: 120,
    requirementLen: 15,
    hasProof: false,
    submitHint: '',
    submittedAt: 0,
    updatedAt: 1,
  };
  const syncBodies: string[] = [];
  const submitBodies: string[] = [];
  await page.route('**/api/xxt/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (url.includes('/api/xxt/status')) {
      return route.fulfill({ json: { status: 'synced', connected: true, lastSyncAt: Date.now() - 60000, syncMsg: '', seen: 2, loginBusy: false, syncing: false } });
    }
    if (url.includes('/api/xxt/courses')) {
      return route.fulfill({
        json: {
          coursesAt: Date.now(),
          courses: [
            { name: '高等数学', courseid: 'c1', clazzid: 'z1', stats: { total: 1, pending: 1, submitted: 0 } },
            { name: '人工智能通识', courseid: 'c2', clazzid: '', stats: { total: 0, pending: 0, submitted: 0 } },
          ],
        },
      });
    }
    if (method === 'POST' && url.includes('/api/xxt/sync')) {
      syncBodies.push(route.request().postData() || '');
      return route.fulfill({ json: { ok: true, courses: 1, newCount: 0 } });
    }
    if (method === 'POST' && url.includes('/homework/submit')) {
      submitBodies.push(route.request().postData() || '');
      return route.fulfill({ json: { ok: true, status: 'submitting' } });
    }
    if (url.includes(`/api/xxt/homeworks/${HW.id}`)) {
      return route.fulfill({ json: { homework: { ...HW, requirement: '做完第三章课后习题 1-10，写过程。', draft: '一、高差计算……（草稿全文）', extId: 'x:y' } } });
    }
    if (url.includes('/api/xxt/homeworks')) {
      return route.fulfill({ json: { homeworks: [HW] } });
    }
    return route.fallback();
  });
  await page.goto('/');
  await openModule(page, 'study');
  const card = page.getByTestId('xxt-card');
  await expect(card).toBeVisible();

  // ① 选课勾选：两门课、勾一门 → 同步只带勾了的 courseids
  await expect(page.getByTestId('xxt-course-cb-c1:z1')).toBeVisible();
  await expect(page.getByTestId('xxt-course-cb-c2')).toBeVisible();
  await expect(card).toContainText('作业 1 待办/1');
  await page.getByTestId('xxt-course-cb-c1:z1').check();
  await page.getByTestId('xxt-sync-btn').click();
  await expect.poll(() => syncBodies.length, { timeout: 5000 }).toBe(1);
  expect(JSON.parse(syncBodies[0])).toEqual({ courseids: ['c1:z1'] });

  // ② 作业清单：状态 chip + "题干只有一句话"提示；展开按需拉全文
  const row = page.getByTestId(`xxt-hw-${HW.id}`);
  await expect(row).toContainText('第三章课后习题');
  await expect(row.getByTestId(`xxt-hw-status-${HW.id}`)).toHaveText('草稿好了');
  await expect(row.getByTestId(`xxt-hw-unread-${HW.id}`)).toHaveText('题干只有一句话');
  await page.getByTestId(`xxt-hw-view-${HW.id}`).click();
  await expect(page.getByTestId(`xxt-hw-draft-${HW.id}`)).toContainText('草稿全文', { timeout: 5000 });
  await expect(card).toContainText('做完第三章课后习题 1-10');

  // ③ 提交按钮：第一下只是问「真交？」，第二下才打接口
  await page.getByTestId(`xxt-hw-submit-${HW.id}`).click();
  await expect(page.getByTestId('xxt-toast')).toContainText('再点一次', { timeout: 5000 });
  expect(submitBodies.length).toBe(0);
  await page.getByTestId(`xxt-hw-submit-${HW.id}`).click();
  await expect.poll(() => submitBodies.length, { timeout: 5000 }).toBe(1);
  expect(JSON.parse(submitBodies[0])).toEqual({ id: HW.id });
});

test('本周课表：官方课表渲染成节次×天网格、今天列高亮、手动刷新走 portal/refresh', async ({ page, request }) => {
  await resetData(request);
  // 假"今天"=2026-10-22 周四 → 本周一 10-19
  const sched = {
    currentWeek: 5,
    schoolYear: '2026-2027学年 第1学期',
    days: {
      '2026-10-21': [
        { name: '心理健康教育', teacher: '袁长东', location: '职教202', begin: 5, length: 2, dayOfWeek: 3, courseNo: 'psy101' },
        { name: '实训与职业能力等级', teacher: '李圣梅', location: '实训室', begin: 7, length: 1, dayOfWeek: 3, courseNo: 'prac202' },
      ],
      '2026-10-22': [{ name: '高等数学', teacher: '王芳', location: '职教207', begin: 3, length: 2, dayOfWeek: 4, courseNo: 'math1' }],
    },
  };
  const refreshCalls: string[] = [];
  let scheduleAt = Date.now() - 3600_000;
  await page.route('**/api/xxt/portal/refresh', async (route) => {
    refreshCalls.push('hit');
    scheduleAt = Date.now();
    return route.fulfill({ json: { ok: true, portalStatus: 'ok', scheduleAt } });
  });
  await page.route('**/api/xxt/portal', (route) =>
    route.fulfill({
      json: { connected: true, portalStatus: 'ok', portalMsg: '', scheduleAt, schedule: sched, today: '2026-10-22', todayLessons: sched.days['2026-10-22'], noticeCount: 0 },
    }),
  );
  await page.goto('/');
  await openModule(page, 'study');

  const tt = page.getByTestId('xxt-tt-card');
  await expect(tt).toBeVisible();
  await expect(tt).toContainText('2026-2027学年 第1学期 · 第5周');
  // 周三 10-21 的两个块 + 周四 10-22 一块（今天列）
  await expect(page.getByTestId('xxt-tt-2026-10-21-5')).toContainText('心理健康教育');
  await expect(page.getByTestId('xxt-tt-2026-10-21-5')).toContainText('职教202');
  await expect(page.getByTestId('xxt-tt-2026-10-21-7')).toContainText('实训与职业能力等级');
  await expect(page.getByTestId('xxt-tt-2026-10-22-3')).toContainText('高等数学');
  // 今天列=周四（周一为 0 → 3）
  await expect(page.getByTestId('xxt-tt-day-3')).toHaveClass(/tt-col-today/);
  await expect(page.getByTestId('xxt-tt-foot')).toContainText('今天：第3节 高等数学@职教207');

  // 手动刷新：第一下真发 POST，回来给 toast
  await page.getByTestId('xxt-tt-refresh').click();
  await expect.poll(() => refreshCalls.length, { timeout: 5000 }).toBe(1);
  await expect(page.getByTestId('xxt-tt-toast')).toContainText('课表已刷新', { timeout: 5000 });
});

test('本周课表：课表还没拉到时给引导而不是白屏', async ({ page, request }) => {
  await resetData(request);
  await page.route('**/api/xxt/portal', (route) =>
    route.fulfill({ json: { connected: true, portalStatus: 'error', portalMsg: '', scheduleAt: 0, schedule: null, today: '2026-10-22', todayLessons: [], noticeCount: 0 } }),
  );
  await page.goto('/');
  await openModule(page, 'study');
  await expect(page.getByTestId('xxt-tt-empty')).toContainText('立即刷新');
});

test('v1.78 学习通连接体检：一键诊断展示 Cookie / 1882 课表门户 / 作业空间三通道状态', async ({ page, request }) => {
  await resetData(request);
  await page.route('**/api/xxt/status', (route) =>
    route.fulfill({
      json: {
        status: 'synced',
        connected: true,
        lastSyncAt: Date.now(),
        syncMsg: '已连接',
        seen: 5,
        loginBusy: false,
        syncing: false,
      },
    }),
  );
  await page.route('**/api/xxt/diagnose', (route) =>
    route.fulfill({
      json: {
        ok: true,
        overall: 'healthy',
        verdict: '✅ 学习通课表门户与课程空间双通道均连通正常，可直接点击「立即同步一次」。',
        checks: [
          { id: 'cookie', label: '本地登录凭证', status: 'ok', detail: '包含 UID 等 18 项凭证' },
          { id: 'portal', label: '1882 课表与公告门户', status: 'ok', detail: '连通正常（第17周）' },
          { id: 'space', label: '学习通课程与作业空间', status: 'ok', detail: '课程空间已连通' },
        ],
      },
    }),
  );
  await page.goto('/');
  await openModule(page, 'study');
  const btn = page.getByTestId('xxt-diagnose-btn');
  await btn.scrollIntoViewIfNeeded();
  await expect(btn).toBeVisible();
  await btn.click();
  const panel = page.getByTestId('xxt-diagnose-panel');
  await expect(panel).toBeVisible({ timeout: 5000 });
  await expect(panel).toContainText('1882 课表与公告门户');
  await expect(panel).toContainText('双通道均连通正常');
});
