/* 学习通概念稿 · 本地扩展（不联网）：课程章节打卡 / 我的学习档案 */
(function () {
  const core = window.__cxx;
  if (!core) return;
  const { state, saveState, renderAll, phones, $, $$ } = core;

  const esc = (s) =>
    String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const I = {
    home: '<svg viewBox="0 0 24 24"><path d="M5 10.8l7-6 7 6"/><path d="M6.6 9.4V18c0 .8.7 1.5 1.5 1.5h7.8c.8 0 1.5-.7 1.5-1.5V9.4"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M4.5 6.6c2.5-1.3 5-1.3 7.5 0 2.5-1.3 5-1.3 7.5 0v10.8c-2.5-1.3-5-1.3-7.5 0-2.5-1.3-5-1.3-7.5 0z"/><path d="M12 6.6v10.8"/></svg>',
    sprout: '<svg viewBox="0 0 24 24"><path d="M12 20v-8.5"/><path d="M12 12.5c0-3.4 2.8-6.2 6.2-6.2 0 3.4-2.8 6.2-6.2 6.2z"/><path d="M12 14.5c-2.6 0-4.6-2.1-4.6-4.7 2.6 0 4.6 2.1 4.6 4.7z"/></svg>',
    person: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.6" r="3.6"/><path d="M5.4 19.5c.9-3.6 3.1-5.3 6.6-5.3s5.7 1.7 6.6 5.3"/></svg>',
  };
  const TAB_ICONS = { 首页: I.home, 课程: I.book, 打卡: I.sprout, 我的: I.person };

  if (!state.chapters) {
    state.chapters = {
      数据可视化: [
        { t: '第一章 · 认识数据', d: true },
        { t: '第二章 · 图表类型', d: true },
        { t: '第三章 · 交互图表', d: false },
        { t: '第四章 · 让数据讲故事', d: false },
        { t: '第五章 · 综合练习', d: false },
      ],
      大学英语: [
        { t: 'Unit 1 · 精读', d: true },
        { t: 'Unit 2 · 听力', d: false },
        { t: 'Unit 3 · 写作', d: false },
        { t: 'Unit 4 · 口语', d: false },
      ],
    };
    saveState();
  }

  const style = document.createElement('style');
  style.textContent = `
    .ext-head { font-size: 19px; font-weight: 600; letter-spacing: 0.12em; padding: 6px 20px 12px; color: #4a4247; }
    .course-block { margin: 0 14px 10px; background: #fff; border: 1px solid #f2eae6; border-radius: 18px; padding: 14px 16px; box-shadow: 0 6px 18px rgba(120, 95, 105, 0.05); }
    .course-block-head { display: flex; align-items: center; gap: 10px; }
    .course-block-head b { font-size: 14.5px; font-weight: 600; letter-spacing: 0.02em; }
    .course-block-head .pct { margin-left: auto; font-size: 12px; color: #a26a80; font-weight: 600; }
    .course-bar { height: 7px; border-radius: 999px; background: #f4e7e3; margin: 10px 0 12px; overflow: hidden; }
    .course-bar i { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #d8a3b4, #c48a9e); transition: width 0.3s ease; }
    .chapter { display: flex; align-items: center; gap: 10px; padding: 8px 2px; cursor: pointer; border-radius: 10px; }
    .chapter:hover { background: #fdf7f4; }
    .chapter .ck { width: 19px; height: 19px; border-radius: 7px; border: 2px solid #e3c3ce; flex: 0 0 auto; display: flex; align-items: center; justify-content: center; font-size: 11px; color: #fff; }
    .chapter.done .ck { background: linear-gradient(135deg, #d8a3b4, #c48a9e); border-color: transparent; }
    .chapter span.t { font-size: 13px; color: #4a4247; }
    .chapter.done span.t { color: #b3aca5; text-decoration: line-through; }
    .profile-card { margin: 6px 16px 12px; border-radius: 22px; padding: 20px; background: linear-gradient(135deg, #f7e7dc, #eed3c3); color: #7a4a3a; border: 1px solid rgba(255, 255, 255, 0.7); text-align: center; box-shadow: 0 16px 34px rgba(196, 138, 158, 0.2); }
    .profile-card .big { font-size: 26px; font-weight: 700; letter-spacing: 0.04em; }
    .profile-card .s { font-size: 12px; opacity: 0.85; margin-top: 6px; }
    .stat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 0 16px; }
    .stat-box { background: #fff; border: 1px solid #f2eae6; border-radius: 16px; padding: 14px; box-shadow: 0 6px 18px rgba(120, 95, 105, 0.05); }
    .stat-box .n { font-size: 20px; font-weight: 700; color: #c48a9e; letter-spacing: 0.02em; }
    .stat-box .l { font-size: 11.5px; color: #9a928c; margin-top: 4px; }
    .quote-line { text-align: center; font-size: 12px; color: #b3a9a4; padding: 16px 24px 0; line-height: 2; }
  `;
  document.head.appendChild(style);

  const EXT_VIEWS = { 课程: { type: 'courses' }, 我的: { type: 'profile' } };
  const CORE_VIEWS = { 首页: { type: 'home' }, 打卡: { type: 'checkin' } };

  const tabbar = (active) =>
    '<div class="tabbar">' +
    ['首页', '课程', '打卡', '我的']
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
      v.className = 'cx-view';
      v.setAttribute('data-ext-view', name);
      v.style.display = 'none';
      v.innerHTML = inner;
      sb.appendChild(v);
      return v;
    };
    p.coursesView = mk(
      'courses',
      '<div class="ext-head">我的课程</div><div style="flex:1;overflow-y:auto" data-cblocks></div>' + tabbar('课程'),
    );
    p.profileView = mk('profile', '<div data-pbody></div>' + tabbar('我的'));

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

  const pctOf = (name) => {
    const list = state.chapters[name] || [];
    if (!list.length) return 0;
    return Math.round((list.filter((c) => c.d).length / list.length) * 100);
  };

  function renderCourses(p) {
    const box = $('[data-cblocks]', p.root);
    box.innerHTML = Object.keys(state.chapters)
      .map((name) => {
        const list = state.chapters[name];
        const pct = pctOf(name);
        return (
          '<div class="course-block" data-course="' + esc(name) + '">' +
          '<div class="course-block-head"><b>' + esc(name) + '</b><span class="pct">' + pct + '%</span></div>' +
          '<div class="course-bar"><i style="width:' + pct + '%"></i></div>' +
          list
            .map(
              (c, i) =>
                '<div class="chapter' + (c.d ? ' done' : '') + '" data-ch="' + esc(name) + '|' + i + '">' +
                '<span class="ck">' + (c.d ? '✓' : '') + '</span><span class="t">' + esc(c.t) + '</span></div>',
            )
            .join('') +
          '</div>'
        );
      })
      .join('');
    $$('[data-ch]', box).forEach((row) =>
      row.addEventListener('click', () => {
        const [name, i] = row.dataset.ch.split('|');
        const c = state.chapters[name][Number(i)];
        c.d = !c.d;
        saveState();
        phones.forEach(renderExt);
        syncHomeCards();
      }),
    );
  }

  /* 首页课程卡的进度条跟着章节走 */
  function syncHomeCards() {
    phones.forEach((p) => {
      $$('.course', p.root).forEach((card) => {
        const name = ($('b', card) || {}).textContent;
        const bar = $('.p i', card);
        if (name && bar && state.chapters[name]) bar.style.width = pctOf(name) + '%';
      });
    });
  }

  function renderProfile(p) {
    const done = Object.values(state.chapters).reduce((s, l) => s + l.filter((c) => c.d).length, 0);
    const total = Object.values(state.chapters).reduce((s, l) => s + l.length, 0);
    const minutes = 40 + (state.done.video ? 30 : 0) + (state.done.hw ? 10 : 0) + (state.focusBonus || 0);
    const focusCount = Math.floor((state.focusBonus || 0) / 25);
    $('[data-pbody]', p.root).innerHTML =
      '<div class="profile-card"><div class="big">今天已学 ' + minutes + ' 分钟</div>' +
      '<div class="s">' + (minutes >= 60 ? '目标达成，辛苦啦 ✦' : '离今天的 60 分钟目标还差 ' + (60 - minutes) + ' 分钟') + '</div></div>' +
      '<div class="stat-grid">' +
      '<div class="stat-box"><div class="n">' + (state.done.checkin ? 6 : 5) + ' 天</div><div class="l">连续打卡</div></div>' +
      '<div class="stat-box"><div class="n">' + done + '/' + total + '</div><div class="l">完成章节</div></div>' +
      '<div class="stat-box"><div class="n">' + focusCount + ' 次</div><div class="l">专注完成</div></div>' +
      '<div class="stat-box"><div class="n">3</div><div class="l">收集徽章</div></div>' +
      '</div>' +
      '<div class="quote-line">"慢慢来，比较快。"<br>每一个打勾的章节，都是给未来的自己存的一颗糖。</div>';
  }

  function renderExt(p) {
    const t = p.view.type;
    p.coursesView.style.display = t === 'courses' ? 'flex' : 'none';
    p.profileView.style.display = t === 'profile' ? 'flex' : 'none';
    if (t === 'courses') renderCourses(p);
    if (t === 'profile') renderProfile(p);
    if (t === 'home') syncHomeCards();
    $$('.tab', p.root).forEach((tb) => {
      const label = tb.dataset.tab;
      const on =
        (t === 'home' && label === '首页') ||
        (t === 'checkin' && label === '打卡') ||
        (t === 'courses' && label === '课程') ||
        (t === 'profile' && label === '我的');
      if (label) tb.classList.toggle('on', on);
    });
    $$('.tab', p.root).forEach((tb) => {
      const ic = TAB_ICONS[tb.dataset.tab];
      const ti = $('.ti', tb);
      if (ic && ti && !ti.querySelector('svg')) ti.innerHTML = ic;
    });
  }

  phones.forEach(renderExt);
  syncHomeCards();
})();
