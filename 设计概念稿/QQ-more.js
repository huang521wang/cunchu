/* QQ 概念稿 · 本地扩展（不联网）：联系人 / 动态 */
(function () {
  const core = window.__qq;
  if (!core) return;
  const { state, saveState, renderAll, phones, conv, esc, $, $$ } = core;

  const I = {
    chat: '<svg viewBox="0 0 24 24"><rect x="4" y="4.5" width="16" height="12.5" rx="4"/><path d="M9 17.5v3l3.5-3"/></svg>',
    people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="9.5" r="3.2"/><path d="M4 19c.7-3.2 2.4-4.8 5-4.8s4.3 1.6 5 4.8"/><circle cx="16.6" cy="10" r="2.4"/><path d="M15.4 14.8c1.8.3 3.1 1.6 3.6 4.2"/></svg>',
    planet: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5.8"/><path d="M4.2 14.2c4.6 2.6 11 2.6 15.6 0"/><path d="M4.2 9.8c4.6-2.6 11-2.6 15.6 0"/></svg>',
    person: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.6" r="3.6"/><path d="M5.4 19.5c.9-3.6 3.1-5.3 6.6-5.3s5.7 1.7 6.6 5.3"/></svg>',
  };
  const TAB_ICONS = { 消息: I.chat, 联系人: I.people, 动态: I.planet, 我的: I.person };
  const NOTES = {
    alan: '摄影搭子 · 常在图书馆',
    bread: '面包店的隐藏菜单都懂',
    game: '开黑常驻 · 段位不低',
    xiaozhi: '歌单互换中',
    market: '二手群 · 群主',
    mama: '妈妈',
  };

  if (!state.feed) {
    state.feed = [
      { id: 'f1', author: '开黑小队', bg: '#F0ECF6', time: '今天 21:47', text: '今晚五连胜，谁还敢说我们菜 😎', likes: 6, liked: false },
      { id: 'f2', author: '阿蓝', bg: '#EDF1F6', time: '今天 15:20', text: '在图书馆泡了一下午，效率超高，推荐三楼靠窗位 🌤', likes: 4, liked: true },
      { id: 'f3', author: '面包店同学', bg: '#F3EFE8', time: '昨天 20:05', text: '新品「海盐可可软欧」出炉啦，明天可以试吃～', likes: 9, liked: false },
    ];
    saveState();
  }

  const style = document.createElement('style');
  style.textContent = `
    .ext-head { font-size: 20px; font-weight: 600; letter-spacing: 0.2em; padding: 6px 18px 12px; }
    .feed-compose { display: flex; gap: 8px; margin: 0 16px 12px; }
    .feed-compose .search-input { flex: 1; background: #f5f7fb; border: 1px solid #eceff6; border-radius: 12px; padding: 10px 14px; }
    .btn-mini { border: 0; background: linear-gradient(135deg, #9db2d1, #6e8fbf); color: #fff; border-radius: 999px; padding: 0 16px; font: inherit; font-size: 12.5px; font-weight: 600; letter-spacing: 0.06em; cursor: pointer; }
    .feed { flex: 1; overflow-y: auto; padding: 0 14px 10px; display: flex; flex-direction: column; gap: 10px; }
    .post { background: #fff; border: 1px solid #f0f2f7; border-radius: 16px; padding: 12px 14px; }
    .post-top { display: flex; align-items: center; gap: 10px; }
    .post-top .avatar { width: 36px; height: 36px; font-size: 14px; }
    .post-top b { font-size: 13.5px; font-weight: 600; }
    .post-top .time { margin-left: auto; font-size: 11px; color: #b3b7c0; }
    .post-text { font-size: 13.5px; line-height: 1.8; margin: 9px 0 6px; color: #43485a; }
    .post-foot { display: flex; gap: 10px; align-items: center; font-size: 12px; }
    .like-btn { cursor: pointer; color: #5f7faf; background: #eef3fa; border-radius: 999px; padding: 3px 11px; user-select: none; }
    .like-btn.on { background: #e3ecf8; font-weight: 600; }
    .post-del { cursor: pointer; color: #b3b7c0; margin-left: auto; }
    .contact-note { font-size: 11.5px; color: #9a9fa9; margin-top: 3px; }
    .contact-tag { font-size: 10px; font-weight: 700; color: #6e8fbf; background: #f2f4f9; border: 1px solid #e4e9f2; border-radius: 999px; padding: 2px 8px; flex: 0 0 auto; }
  `;
  document.head.appendChild(style);

  const EXT_VIEWS = { 联系人: { type: 'contacts' }, 动态: { type: 'feed' } };
  const CORE_VIEWS = { 消息: { type: 'msg' }, 我的: { type: 'mine' } };

  const tabbar = (active) =>
    '<div class="tabbar">' +
    ['消息', '联系人', '动态', '我的']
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
      v.className = 'qq-view';
      v.setAttribute('data-ext-view', name);
      v.style.display = 'none';
      v.innerHTML = inner;
      sb.appendChild(v);
      return v;
    };
    p.contactsView = mk(
      'contacts',
      '<div class="ext-head">联系人</div>' +
        '<div class="qq-list" data-clist style="flex:1;overflow-y:auto;padding:0 10px"></div>' +
        tabbar('联系人'),
    );
    p.feedView = mk(
      'feed',
      '<div class="ext-head">动态</div>' +
        '<div class="feed-compose"><input class="search-input" data-fcom placeholder="分享点什么…（回车发布）"><button class="btn-mini" data-fpub>发布</button></div>' +
        '<div class="feed" data-feed></div>' +
        tabbar('动态'),
    );

    const publish = () => {
      const input = $('[data-fcom]', p.root);
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      state.feed.unshift({ id: 'f' + Date.now(), author: '我', bg: '#EDF1F6', time: '刚刚', text, likes: 0, liked: false });
      saveState();
      phones.forEach(renderExt);
    };
    $('[data-fpub]', p.root).addEventListener('click', publish);
    $('[data-fcom]', p.root).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') publish();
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

  function openChat(p, id) {
    const c = conv(id);
    if (c && c.unread) {
      c.unread = 0;
      saveState();
    }
    p.view = { type: 'chat', id: c.id };
    renderAll();
    renderExt(p);
  }

  function renderContacts(p) {
    const list = $('[data-clist]', p.root);
    list.innerHTML = state.convs
      .map(
        (c) =>
          '<div class="conv" data-copen="' + c.id + '">' +
          '<div class="avatar" style="background:' + c.bg + '">' + esc(c.name.charAt(0)) + (c.online ? '<span class="online"></span>' : '') + '</div>' +
          '<div class="conv-main">' +
          '<div class="conv-top"><b>' + esc(c.name) + '</b></div>' +
          '<div class="contact-note">' + esc(NOTES[c.id] || '') + '</div>' +
          '</div>' +
          (c.lvl === '群' ? '<span class="contact-tag">群聊</span>' : '') +
          '</div>',
      )
      .join('');
    $$('[data-copen]', list).forEach((row) => row.addEventListener('click', () => openChat(p, row.dataset.copen)));
  }

  function renderFeed(p) {
    const feed = $('[data-feed]', p.root);
    feed.innerHTML = state.feed
      .map(
        (m) =>
          '<div class="post">' +
          '<div class="post-top"><div class="avatar" style="background:' + m.bg + '">' + esc(m.author.charAt(0)) + '</div>' +
          '<b>' + esc(m.author) + '</b><span class="time">' + esc(m.time) + '</span></div>' +
          '<div class="post-text">' + esc(m.text) + '</div>' +
          '<div class="post-foot">' +
          '<span class="like-btn' + (m.liked ? ' on' : '') + '" data-like="' + m.id + '">赞 ' + m.likes + '</span>' +
          (m.author === '我' ? '<span class="post-del" data-mdel="' + m.id + '">删除</span>' : '') +
          '</div></div>',
      )
      .join('');
    $$('[data-like]', feed).forEach((btn) =>
      btn.addEventListener('click', () => {
        const m = state.feed.find((x) => x.id === btn.dataset.like);
        m.liked = !m.liked;
        m.likes += m.liked ? 1 : -1;
        saveState();
        phones.forEach(renderExt);
      }),
    );
    $$('[data-mdel]', feed).forEach((btn) =>
      btn.addEventListener('click', () => {
        state.feed = state.feed.filter((x) => x.id !== btn.dataset.mdel);
        saveState();
        phones.forEach(renderExt);
      }),
    );
  }

  function renderExt(p) {
    const t = p.view.type;
    p.contactsView.style.display = t === 'contacts' ? 'flex' : 'none';
    p.feedView.style.display = t === 'feed' ? 'flex' : 'none';
    if (t === 'contacts') renderContacts(p);
    if (t === 'feed') renderFeed(p);
    $$('.tab', p.root).forEach((tb) => {
      const label = tb.dataset.tab;
      const on =
        (t === 'msg' && label === '消息') ||
        (t === 'mine' && label === '我的') ||
        (t === 'contacts' && label === '联系人') ||
        (t === 'feed' && label === '动态');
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
