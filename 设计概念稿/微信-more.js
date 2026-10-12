/* 微信概念稿 · 本地扩展（不联网）
   通讯录 / 朋友圈 / 我 / 聊天表情面板
   挂在主脚本暴露的 window.__wx 上，不改动原有逻辑 */
(function () {
  const core = window.__wx;
  if (!core) return;
  const { state, saveState, renderAll, phones, conv, esc, $, $$ } = core;

  const I = {
    chat: '<svg viewBox="0 0 24 24"><rect x="4" y="4.5" width="16" height="12.5" rx="4"/><path d="M9 17.5v3l3.5-3"/></svg>',
    people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="9.5" r="3.2"/><path d="M4 19c.7-3.2 2.4-4.8 5-4.8s4.3 1.6 5 4.8"/><circle cx="16.6" cy="10" r="2.4"/><path d="M15.4 14.8c1.8.3 3.1 1.6 3.6 4.2"/></svg>',
    compass: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M15 9l-1.8 4.2L9 15l1.8-4.2z"/></svg>',
    person: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.6" r="3.6"/><path d="M5.4 19.5c.9-3.6 3.1-5.3 6.6-5.3s5.7 1.7 6.6 5.3"/></svg>',
    smile: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M9.2 14.2c.8 1 1.8 1.5 3 1.5s2.2-.5 3-1.5"/><circle cx="9.4" cy="9.8" r="1" fill="currentColor" stroke="none"/><circle cx="14.6" cy="9.8" r="1" fill="currentColor" stroke="none"/></svg>',
  };
  const TAB_ICONS = { 微信: I.chat, 通讯录: I.people, 发现: I.compass, 我: I.person };
  const CONTACT_NOTES = {
    group: '一起做课程项目的小组',
    alan: '摄影搭子 · 图书馆常客',
    mama: '记得常给妈妈打电话',
    room: '大学室友 · 卧谈会主力',
    xiaozhi: '高中同学 · 歌单互换',
  };
  const EMOJIS = ['😊', '🥰', '😆', '🤔', '😴', '🥺', '🌸', '✨', '❤️', '👍', '🎉', '🍰', '🧋', '📚', '🎧', '🌙'];

  /* ---- 数据初始化（老数据自动补全） ---- */
  if (!state.moments) {
    state.moments = [
      { id: 'm1', author: '阿蓝', bg: '#EAEEF5', time: '今天 18:20', text: '今天的落日像是打翻的橘子汽水 🍊', likes: 3, liked: false },
      { id: 'm2', author: '小栀', bg: '#F5E9EE', time: '今天 12:05', text: '歌单更新了！最近单曲循环的一首，推荐给你 🎧', likes: 5, liked: true },
      { id: 'm3', author: '学习小组', bg: '#EDF1ED', time: '昨天 21:47', text: '第三章习题终于写完啦，撒花 🎉', likes: 2, liked: false },
    ];
    saveState();
  }

  /* ---- 样式 ---- */
  const style = document.createElement('style');
  style.textContent = `
    .ext-head { font-size: 20px; font-weight: 600; letter-spacing: 0.2em; padding: 6px 18px 12px; }
    .moment-compose { display: flex; gap: 8px; margin: 0 16px 12px; }
    .moment-compose .search-input { flex: 1; background: #f7f3f0; border: 1px solid #f0e9e5; border-radius: 12px; padding: 10px 14px; }
    .btn-mini { border: 0; background: linear-gradient(135deg, #7fae9e, #5e8b7a); color: #fff; border-radius: 999px; padding: 0 16px; font: inherit; font-size: 12.5px; font-weight: 600; letter-spacing: 0.06em; cursor: pointer; }
    .moment-feed { flex: 1; overflow-y: auto; padding: 0 14px 10px; display: flex; flex-direction: column; gap: 10px; }
    .moment { background: #fff; border: 1px solid #f1ebe7; border-radius: 16px; padding: 12px 14px; }
    .moment-top { display: flex; align-items: center; gap: 10px; }
    .moment-top .avatar { width: 36px; height: 36px; font-size: 14px; }
    .moment-top b { font-size: 13.5px; font-weight: 600; letter-spacing: 0.02em; }
    .moment-top .time { margin-left: auto; font-size: 11px; color: #b3a9ac; }
    .moment-text { font-size: 13.5px; line-height: 1.8; margin: 9px 0 6px; color: #4a4247; }
    .moment-foot { display: flex; gap: 10px; align-items: center; font-size: 12px; }
    .like-btn { cursor: pointer; color: #b0708a; background: #f8eff2; border-radius: 999px; padding: 3px 11px; user-select: none; }
    .like-btn.on { background: #f3e2e9; font-weight: 600; }
    .moment-del { cursor: pointer; color: #b3a9ac; margin-left: auto; }
    .contact-note { font-size: 11.5px; color: #9a9094; margin-top: 3px; }
    .mine-card { text-align: center; padding: 30px 20px 18px; }
    .mine-avatar { width: 76px; height: 76px; margin: 0 auto 12px; border-radius: 24px; background: linear-gradient(135deg, #9cc4b2, #6e9c8c); color: #fff; font-size: 30px; font-weight: 600; display: flex; align-items: center; justify-content: center; box-shadow: 0 14px 30px rgba(110, 156, 140, 0.26); }
    .mine-name { font-size: 18px; font-weight: 600; letter-spacing: 0.08em; }
    .mine-id { font-size: 12px; color: #9a9094; margin-top: 6px; }
    .mine-rows { margin: 14px 14px 0; background: #fff; border: 1px solid #f1ebe7; border-radius: 16px; overflow: hidden; }
    .mine-row { display: flex; align-items: center; padding: 13px 16px; font-size: 13.5px; color: #4a4247; border-bottom: 1px solid #f7f2ef; cursor: default; }
    .mine-row:last-child { border-bottom: 0; }
    .mine-row .chev { margin-left: auto; color: #c9bfc4; }
    .emoji-panel { display: none; grid-template-columns: repeat(8, 1fr); gap: 4px; padding: 10px 12px; background: #fff; border-top: 1px solid #f1ebe7; }
    .emoji-panel.open { display: grid; }
    .emoji-panel span { text-align: center; font-size: 19px; cursor: pointer; padding: 3px 0; border-radius: 8px; }
    .emoji-panel span:hover { background: #f7f3f0; }
  `;
  document.head.appendChild(style);

  const EXT_VIEWS = {
    通讯录: { type: 'contacts' },
    发现: { type: 'moments' },
    我: { type: 'mine' },
  };

  /* ---- 给每台手机创建扩展页面 ---- */
  const tabbar = (active) =>
    '<div class="tabbar">' +
    ['微信', '通讯录', '发现', '我']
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
      v.className = 'wx-view';
      v.setAttribute('data-ext-view', name);
      v.style.display = 'none';
      v.innerHTML = inner;
      sb.appendChild(v);
      return v;
    };

    p.contactsView = mk(
      'contacts',
      '<div class="ext-head">通讯录</div>' +
        '<div class="wx-search"><input class="search-input" data-cq placeholder="搜索联系人…"></div>' +
        '<div class="wx-list" data-clist></div>' +
        tabbar('通讯录'),
    );
    p.momentsView = mk(
      'moments',
      '<div class="ext-head">朋友圈</div>' +
        '<div class="moment-compose"><input class="search-input" data-mcom placeholder="分享今天的小心情…（回车发布）"><button class="btn-mini" data-mpub>发布</button></div>' +
        '<div class="moment-feed" data-mfeed></div>' +
        tabbar('发现'),
    );
    p.mineView = mk(
      'mine',
      '<div class="mine-card">' +
        '<div class="mine-avatar">珑</div>' +
        '<div class="mine-name">阿珑</div>' +
        '<div class="mine-id">微信号：long_2026</div>' +
        '</div>' +
        '<div class="mine-rows">' +
        ['收藏', '相册', '表情', '设置']
          .map((r) => '<div class="mine-row"><span>' + r + '</span><span class="chev">›</span></div>')
          .join('') +
        '</div>' +
        tabbar('我'),
    );

    /* 表情面板 */
    const chatView = $('[data-view="chat"]', p.root);
    const chatInput = $('.chat-input', chatView);
    const smiley = document.createElement('span');
    smiley.className = 'ic';
    smiley.setAttribute('data-smiley', '1');
    smiley.innerHTML = I.smile;
    chatInput.insertBefore(smiley, $('[data-send]', p.root));
    const panel = document.createElement('div');
    panel.className = 'emoji-panel';
    panel.innerHTML = EMOJIS.map((e) => '<span>' + e + '</span>').join('');
    chatView.insertBefore(panel, chatInput);
    smiley.addEventListener('click', () => panel.classList.toggle('open'));
    $$('span', panel).forEach((s) =>
      s.addEventListener('click', () => {
        const inp = $('[data-input]', p.root);
        inp.value += s.textContent;
        inp.focus();
      }),
    );

    /* 事件 */
    $('[data-cq]', p.root).addEventListener('input', (e) => {
      p.cquery = e.target.value;
      renderContacts(p);
    });
    const publish = () => {
      const input = $('[data-mcom]', p.root);
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      state.moments.unshift({
        id: 'm' + Date.now(),
        author: '我',
        bg: '#eaf3ee',
        time: '刚刚',
        text,
        likes: 0,
        liked: false,
      });
      saveState();
      phones.forEach(renderExt);
    };
    $('[data-mpub]', p.root).addEventListener('click', publish);
    $('[data-mcom]', p.root).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') publish();
    });

    /* 标签：核心标签的处理器先跑；这里兜住扩展页面里点回"微信"的情况，并补渲染 */
    const CORE_VIEWS = { 微信: { type: 'list' } };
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

  /* ---- 渲染 ---- */
  function openChat(p, id) {
    const c = conv(id);
    if (c && c.unread) {
      c.unread = 0;
      saveState();
    }
    p.view = { type: 'chat', id };
    renderAll();
    renderExt(p);
  }

  function renderContacts(p) {
    const q = (p.cquery || '').trim();
    const rows = state.convs.filter((c) => !q || c.name.includes(q) || (CONTACT_NOTES[c.id] || '').includes(q));
    const list = $('[data-clist]', p.root);
    list.innerHTML =
      rows
        .map(
          (c) =>
            '<div class="conv" data-copen="' + c.id + '">' +
            '<div class="avatar" style="background:' + c.bg + '">' + esc(c.name.charAt(0)) + '</div>' +
            '<div class="conv-main">' +
            '<div class="conv-top"><b>' + esc(c.name) + '</b></div>' +
            '<div class="contact-note">' + esc(CONTACT_NOTES[c.id] || '') + '</div>' +
            '</div></div>',
        )
        .join('') ||
      '<div style="padding:20px 12px;color:#a9b4ad;font-size:12.5px;text-align:center">没有找到这位联系人</div>';
    $$('[data-copen]', list).forEach((row) =>
      row.addEventListener('click', () => openChat(p, row.dataset.copen)),
    );
  }

  function renderMoments(p) {
    const feed = $('[data-mfeed]', p.root);
    feed.innerHTML = state.moments
      .map(
        (m) =>
          '<div class="moment" data-moment="' + m.id + '">' +
          '<div class="moment-top"><div class="avatar" style="background:' + m.bg + '">' + esc(m.author.charAt(0)) + '</div>' +
          '<b>' + esc(m.author === '我' ? '我' : m.author) + '</b><span class="time">' + esc(m.time) + '</span></div>' +
          '<div class="moment-text">' + esc(m.text) + '</div>' +
          '<div class="moment-foot">' +
          '<span class="like-btn' + (m.liked ? ' on' : '') + '" data-like="' + m.id + '">❤ ' + m.likes + '</span>' +
          (m.author === '我' ? '<span class="moment-del" data-mdel="' + m.id + '">删除</span>' : '') +
          '</div></div>',
      )
      .join('');
    $$('[data-like]', feed).forEach((btn) =>
      btn.addEventListener('click', () => {
        const m = state.moments.find((x) => x.id === btn.dataset.like);
        m.liked = !m.liked;
        m.likes += m.liked ? 1 : -1;
        saveState();
        phones.forEach(renderExt);
      }),
    );
    $$('[data-mdel]', feed).forEach((btn) =>
      btn.addEventListener('click', () => {
        state.moments = state.moments.filter((x) => x.id !== btn.dataset.mdel);
        saveState();
        phones.forEach(renderExt);
      }),
    );
  }

  function renderExt(p) {
    const t = p.view.type;
    p.contactsView.style.display = t === 'contacts' ? 'flex' : 'none';
    p.momentsView.style.display = t === 'moments' ? 'flex' : 'none';
    p.mineView.style.display = t === 'mine' ? 'flex' : 'none';
    if (t === 'contacts') renderContacts(p);
    if (t === 'moments') renderMoments(p);
    $$('.tab', p.root).forEach((tb) => {
      const label = tb.dataset.tab;
      const on =
        (t === 'list' && label === '微信') ||
        (t === 'contacts' && label === '通讯录') ||
        (t === 'moments' && label === '发现') ||
        (t === 'mine' && label === '我');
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
