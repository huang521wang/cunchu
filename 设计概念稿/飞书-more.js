/* 飞书概念稿 · 本地扩展（不联网）：文档（可新建/编辑保存）/ 我的状态 / 添加待办 */
(function () {
  const core = window.__fs;
  if (!core) return;
  const { state, saveState, renderAll, phones, esc, $, $$ } = core;

  const I = {
    chat: '<svg viewBox="0 0 24 24"><rect x="4" y="4.5" width="16" height="12.5" rx="4"/><path d="M9 17.5v3l3.5-3"/></svg>',
    calendar: '<svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14" rx="3.5"/><path d="M4 10.2h16M8.6 3.6v3M15.4 3.6v3"/></svg>',
    folder: '<svg viewBox="0 0 24 24"><path d="M4 7.6C4 6.2 5.1 5 6.6 5h3.2c.5 0 .9.2 1.2.5l1.1 1.4h5.3c1.5 0 2.6 1.2 2.6 2.6v7c0 1.4-1.1 2.6-2.6 2.6H6.6C5.1 19 4 17.9 4 16.4z"/></svg>',
    person: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.6" r="3.6"/><path d="M5.4 19.5c.9-3.6 3.1-5.3 6.6-5.3s5.7 1.7 6.6 5.3"/></svg>',
  };
  const TAB_ICONS = { 消息: I.chat, 日历: I.calendar, 文档: I.folder, 我的: I.person };

  if (!state.docs) {
    state.docs = [
      {
        id: 'd1',
        title: '需求文档 v2',
        tag: '文档',
        time: '今天 9:12',
        body: '目标：把改版范围收敛到三个页面。\n\n1. 首页信息层级重排\n2. 消息页加类型标签\n3. 日历页加专注时段',
      },
      {
        id: 'd2',
        title: '改版方案（评审稿）',
        tag: '方案',
        time: '昨天 18:40',
        body: '评审要点：\n- 颜色只保留一个主色\n- 悬浮卡的出现时机\n- 专注模式默认开启 2 小时',
      },
    ];
    saveState();
  }
  if (!state.status) state.status = '在线';

  const style = document.createElement('style');
  style.textContent = `
    .fs-ext-head { font-size: 20px; font-weight: 600; letter-spacing: 0.16em; padding: 4px 18px 12px; }
    .doc-new { display: flex; gap: 8px; margin: 0 16px 12px; }
    .doc-new .search-input { flex: 1; background: #f6f4f9; border: 1px solid #ece8f3; border-radius: 12px; padding: 10px 14px; }
    .btn-mini { border: 0; background: linear-gradient(135deg, #b0a6d4, #8b7eb5); color: #fff; border-radius: 999px; padding: 0 16px; font: inherit; font-size: 12.5px; font-weight: 600; letter-spacing: 0.06em; cursor: pointer; }
    .doc-list { flex: 1; overflow-y: auto; padding: 0 14px 10px; display: flex; flex-direction: column; gap: 8px; }
    .doc-row { background: #fff; border: 1px solid #f1eef6; border-radius: 14px; padding: 12px 14px; cursor: pointer; box-shadow: 0 6px 16px rgba(110, 100, 130, 0.05); }
    .doc-row:hover { border-color: #ddd5ee; }
    .doc-row .r1 { display: flex; align-items: center; gap: 8px; }
    .doc-row b { font-size: 13.5px; font-weight: 600; }
    .doc-tag { font-size: 10px; font-weight: 600; border-radius: 6px; padding: 2px 7px; background: #f2f0f8; color: #6f63a0; border: 1px solid #e7e2f2; }
    .doc-row .r2 { display: flex; margin-top: 6px; font-size: 11px; color: #a29dac; }
    .doc-del { margin-left: auto; color: #bdb7c6; cursor: pointer; }
    .doc-del:hover { color: #8b7eb5; }
    .doc-edit-head { display: flex; align-items: center; gap: 10px; padding: 2px 16px 12px; border-bottom: 1px solid #f1eef6; }
    .doc-edit-head .back { color: #8b7eb5; font-size: 19px; width: 30px; cursor: pointer; }
    .doc-edit-head .e-title { flex: 1; border: 0; outline: 0; font: inherit; font-size: 15px; font-weight: 600; color: #43485a; background: transparent; }
    .doc-body { flex: 1; margin: 12px 16px 14px; border: 1px solid #f1eef6; border-radius: 14px; padding: 12px 14px; font: inherit; font-size: 13.5px; line-height: 2; color: #4a4658; resize: none; outline: 0; background: #fff; }
    .doc-body:focus { border-color: #ddd5ee; }
    .me-card { text-align: center; padding: 26px 20px 16px; }
    .me-avatar { width: 72px; height: 72px; margin: 0 auto 12px; border-radius: 22px; background: linear-gradient(135deg, #b0a6d4, #8b7eb5); color: #fff; font-size: 28px; font-weight: 600; display: flex; align-items: center; justify-content: center; box-shadow: 0 14px 30px rgba(139, 126, 181, 0.26); }
    .me-name { font-size: 17px; font-weight: 600; letter-spacing: 0.1em; }
    .me-id { font-size: 12px; color: #a29dac; margin-top: 6px; }
    .status-box { margin: 6px 16px 0; background: #fff; border: 1px solid #f1eef6; border-radius: 16px; padding: 14px 16px; box-shadow: 0 6px 16px rgba(110, 100, 130, 0.05); }
    .status-box .t { font-size: 12px; color: #a29dac; margin-bottom: 10px; letter-spacing: 0.04em; }
    .status-chips { display: flex; gap: 8px; }
    .status-chip { flex: 1; text-align: center; padding: 10px 0; border-radius: 12px; background: #f6f4f9; font-size: 12.5px; color: #6e6878; cursor: pointer; border: 1.5px solid transparent; }
    .status-chip.on { background: #f1eefb; border-color: #b0a6d4; color: #6f63a0; font-weight: 600; }
    .status-hint { font-size: 11.5px; color: #a29dac; margin-top: 10px; line-height: 1.9; }
    .todo-add { margin: 0 16px 8px; }
    .todo-add .search-input { background: #f6f4f9; border: 1px solid #ece8f3; border-radius: 12px; padding: 9px 13px; font-size: 12.5px; }
  `;
  document.head.appendChild(style);

  const EXT_VIEWS = { 文档: { type: 'docs' }, 我的: { type: 'me' } };
  const CORE_VIEWS = { 消息: { type: 'msg' }, 日历: { type: 'day' } };

  const tabbar = (active) =>
    '<div class="tabbar">' +
    ['消息', '日历', '文档', '我的']
      .map(
        (l) =>
          '<div class="tab' + (l === active ? ' on' : '') + '" data-tab="' + l + '"><span class="ti"></span>' + l + '</div>',
      )
      .join('') +
    '</div>';

  phones.forEach((p) => {
    const sb = $('.screen-body', p.root);
    const mk = (name, inner) => {
      const v = document.createElement('div');
      v.className = 'fs-view';
      v.setAttribute('data-ext-view', name);
      v.style.display = 'none';
      v.innerHTML = inner;
      sb.appendChild(v);
      return v;
    };
    p.docsView = mk(
      'docs',
      '<div class="fs-ext-head">文档</div>' +
        '<div class="doc-new"><input class="search-input" data-dnew placeholder="新建文档标题…（回车）"><button class="btn-mini" data-dcreate>新建</button></div>' +
        '<div class="doc-list" data-dlist></div>' +
        tabbar('文档'),
    );
    p.docEditView = mk(
      'doc',
      '<div class="doc-edit-head"><span class="back" data-dback>‹</span><input class="e-title" data-etitle placeholder="标题"><span style="width:30px"></span></div>' +
        '<textarea class="doc-body" data-ebody placeholder="写点什么…（自动保存）"></textarea>',
    );
    p.meView = mk(
      'me',
      '<div class="me-card"><div class="me-avatar">珑</div><div class="me-name">阿珑</div><div class="me-id">飞书号：long_2026</div></div>' +
        '<div class="status-box"><div class="t">现在的状态（点一下切换）</div><div class="status-chips" data-schips>' +
        ['在线', '专注中', '休假']
          .map((s) => '<div class="status-chip" data-status="' + s + '">' + s + '</div>')
          .join('') +
        '</div><div class="status-hint" data-shint></div></div>' +
        tabbar('我的'),
    );

    /* 新建 / 打开 / 编辑保存 */
    const createDoc = () => {
      const input = $('[data-dnew]', p.root);
      const title = input.value.trim() || '无标题文档';
      input.value = '';
      const doc = { id: 'd' + Date.now(), title, tag: '文档', time: '刚刚', body: '' };
      state.docs.unshift(doc);
      saveState();
      openDoc(p, doc.id);
    };
    $('[data-dcreate]', p.root).addEventListener('click', createDoc);
    $('[data-dnew]', p.root).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') createDoc();
    });

    $('[data-dback]', p.root).addEventListener('click', () => {
      flushDoc(p);
      p.view = { type: 'docs', label: '文档' };
      renderAll();
      renderExt(p);
    });

    const queueSave = () => {
      if (p._saveTimer) clearTimeout(p._saveTimer);
      p._saveTimer = setTimeout(() => flushDoc(p), 400);
    };
    $('[data-etitle]', p.root).addEventListener('input', queueSave);
    $('[data-ebody]', p.root).addEventListener('input', queueSave);

    /* 状态切换 */
    $$('[data-status]', p.root).forEach((chip) =>
      chip.addEventListener('click', () => {
        state.status = chip.dataset.status;
        saveState();
        phones.forEach(renderExt);
      }),
    );

    /* 日历页：添加待办（插在待办列表上方，核心渲染不会冲掉它） */
    const dayView = $('[data-view="day"]', p.root);
    const addBox = document.createElement('div');
    addBox.className = 'todo-add';
    addBox.innerHTML = '<input class="search-input" data-tadd placeholder="＋ 添加待办…（回车）">';
    dayView.insertBefore(addBox, $('.todos', dayView));
    $('[data-tadd]', p.root).addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const text = e.target.value.trim();
      if (!text) return;
      e.target.value = '';
      state.todos.push({ text, done: false });
      saveState();
      renderAll();
      renderExt(p);
    });

    $$('.tab', p.root).forEach((t) =>
      t.addEventListener('click', () => {
        const label = t.dataset.tab;
        const ext = EXT_VIEWS[label];
        if (ext) {
          p.view = { type: ext.type, label };
          renderAll();
        } else if (CORE_VIEWS[label]) {
          p.view = { type: CORE_VIEWS[label].type };
          renderAll();
        }
        renderExt(p);
      }),
    );
  });

  function openDoc(p, id) {
    p.docId = id;
    p._docRendered = null;
    p.view = { type: 'doc', label: '文档' };
    renderAll();
    renderExt(p);
  }

  function flushDoc(p) {
    if (p._saveTimer) {
      clearTimeout(p._saveTimer);
      p._saveTimer = null;
    }
    const doc = state.docs.find((d) => d.id === p.docId);
    if (!doc) return;
    const titleEl = $('[data-etitle]', p.root);
    const bodyEl = $('[data-ebody]', p.root);
    if (titleEl && bodyEl && (titleEl.value !== doc.title || bodyEl.value !== doc.body)) {
      doc.title = titleEl.value.trim() || '无标题文档';
      doc.body = bodyEl.value;
      doc.time = '刚刚';
      saveState();
    }
  }

  function renderDocs(p) {
    const list = $('[data-dlist]', p.root);
    list.innerHTML =
      state.docs
        .map(
          (d) =>
            '<div class="doc-row" data-dopen="' + d.id + '">' +
            '<div class="r1"><b>' + esc(d.title) + '</b><span class="doc-tag">' + esc(d.tag) + '</span>' +
            '<span class="doc-del" data-ddel="' + d.id + '">✕</span></div>' +
            '<div class="r2"><span>' + esc(d.time) + ' · ' + esc((d.body || '').slice(0, 18) || '空文档') + '…</span></div>' +
            '</div>',
        )
        .join('') || '<div style="padding:20px 12px;color:#a29dac;font-size:12.5px;text-align:center">还没有文档，在上面新建一个吧</div>';
    $$('[data-dopen]', list).forEach((row) =>
      row.addEventListener('click', () => openDoc(p, row.dataset.dopen)),
    );
    $$('[data-ddel]', list).forEach((del) =>
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        state.docs = state.docs.filter((d) => d.id !== del.dataset.ddel);
        saveState();
        renderExt(p);
      }),
    );
  }

  function renderMe(p) {
    $$('[data-status]', p.root).forEach((chip) =>
      chip.classList.toggle('on', chip.dataset.status === state.status),
    );
    const hints = {
      在线: '消息会正常提醒，适合处理协作。',
      专注中: '消息已静音，日历里的"深度工作"时段正在生效。',
      休假: '自动回复已开启：今天休息，明天见 🌿',
    };
    const hint = $('[data-shint]', p.root);
    if (hint) hint.textContent = hints[state.status] || '';
  }

  function renderExt(p) {
    const t = p.view.type;
    p.docsView.style.display = t === 'docs' ? 'flex' : 'none';
    p.meView.style.display = t === 'me' ? 'flex' : 'none';
    p.docEditView.style.display = t === 'doc' ? 'flex' : 'none';
    if (t === 'docs') renderDocs(p);
    if (t === 'me') renderMe(p);
    if (t === 'doc') {
      const doc = state.docs.find((d) => d.id === p.docId);
      if (doc && p._docRendered !== doc.id) {
        $('[data-etitle]', p.root).value = doc.title;
        $('[data-ebody]', p.root).value = doc.body;
        p._docRendered = doc.id;
      }
    }
    $$('.tab', p.root).forEach((tb) => {
      const label = tb.dataset.tab;
      const on =
        (t === 'msg' && label === '消息') ||
        (t === 'day' && label === '日历') ||
        ((t === 'docs' || t === 'doc') && label === '文档') ||
        (t === 'me' && label === '我的');
      if (label) tb.classList.toggle('on', on);
    });
    $$('.tab', p.root).forEach((tb) => {
      const ic = TAB_ICONS[tb.dataset.tab];
      const ti = $('.ti', tb);
      if (ic && ti && !ti.querySelector('svg')) ti.innerHTML = ic;
    });
  }

  phones.forEach(renderExt);
})();
