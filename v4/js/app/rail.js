/* T计划 v4 界面 · rail：左侧导航：视图和分区头像组。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, change, h, icon, replaceContent, ui } = app;
  Object.assign(app, { closeFan, renderRail });
  /* ---------- rail: the views, and the spaces as an avatar group ----------
     A group is either a plain column of items or an avatar group: round avatars overlapping to the
     right, each covering a third of the one before, at most four circles, the last one "+N" when
     there are more. A click fans the avatars out to the right one after another, 40 ms apart, with
     the names fading in below; another click gathers them back from right to left. The fanned row
     floats above the page, since the rail is too narrow for it. The arrow beside a group's name
     switches it between the two forms; that choice and the narrow rail are kept in the preferences. */
  const spaceType = (sp) => (C.SPACE_TYPES.some((x) => x.id === sp.type) ? sp.type : 'study');
  function setRailPref(mutate) { change((s) => { s.settings.prefs.railFolded = { ...(s.settings.prefs.railFolded || {}) }; mutate(s.settings.prefs); }); }
  const FAN = { size: 44, gap: 14, pad: 10, step: 40, move: 260 };
  const fan = app.fan = /** @type {{ key: any, el: any, timer: any, at?: number }} */ ({ key: null, el: null, timer: null });
  const fanAnchor = () => (fan.key ? /** @type {HTMLElement | null} */ (document.querySelector('.rail-stack[data-fan="' + fan.key + '"]')) : null);
  function closeFan(now) {
    if (!fan.el) return;
    const el = fan.el, count = el.querySelectorAll('.rail-fan-item').length;
    const finish = () => { el.remove(); if (fan.el === el) { const a = fanAnchor(); if (a) { a.classList.remove('fanned'); a.setAttribute('aria-expanded', 'false'); } fan.el = null; fan.key = null; } };
    clearTimeout(fan.timer);
    if (now || matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
    if (el.classList.contains('closing')) return;
    el.classList.remove('open');
    el.classList.add('closing');
    fan.timer = setTimeout(finish, FAN.move + (count - 1) * FAN.step + 40);
  }
  function openFan(key, name, items, anchor) {
    closeFan(true);
    const faces = anchor.querySelector('.rail-stack-faces').getBoundingClientRect();
    const small = anchor.querySelector('.avatar').getBoundingClientRect().width;
    const railBox = $('#rail').getBoundingClientRect();
    const n = items.length, shown = n > 4 ? 3 : n;
    // The row opens beside the rail (below it when the rail lies along the top), so the group itself stays
    // where it was and a second click on it gathers the row back.
    const sideways = getComputedStyle($('#rail')).flexDirection !== 'row';
    const width = 2 * FAN.pad + items.length * FAN.size + (items.length - 1) * FAN.gap;
    const left = sideways ? railBox.right + 6 : Math.max(8, Math.min(faces.left - FAN.pad, innerWidth - width - 8)); // pulled left when the row would run off the window
    const top = sideways ? Math.max(8, Math.min(innerHeight - 96, faces.top - FAN.pad - (FAN.size - small) / 2)) : railBox.bottom + 6;
    const pileX = faces.left + (faces.width - (small + (Math.min(n, 4) - 1) * small * (2 / 3))) / 2, pileY = faces.top + (faces.height - small) / 2;
    const el = h('div', { class: 'rail-fan', role: 'group', 'aria-label': name + '，共 ' + n + ' 项',
      style: 'left:' + left + 'px;top:' + top + 'px;max-width:' + Math.max(160, innerWidth - left - 8) + 'px;--scale:' + (small / FAN.size).toFixed(4) + ';--dy:' + (pileY - top - FAN.pad).toFixed(1) + 'px' });
    items.forEach((x, i) => {
      const slot = Math.min(i, n > 4 ? 3 : i); // where it sits in the pile; the ones behind "+N" share its place
      const dx = pileX + slot * small * (2 / 3) - (left + FAN.pad + i * (FAN.size + FAN.gap));
      el.append(h('button', { class: 'rail-fan-item' + (x.active ? ' active' : '') + (i >= shown ? ' extra' : ''), style: '--dx:' + dx.toFixed(1) + 'px;--i:' + i + ';--r:' + (n - 1 - i), title: x.title || x.label, 'aria-label': x.label, 'aria-current': x.active ? 'page' : null,
        onclick: () => { closeFan(); x.onclick(); } },
        h('span', { class: 'avatar' + (x.ink ? ' ink' : ''), style: 'background:' + x.color }, x.face), h('span', { class: 'rail-fan-name' }, x.label)));
    });
    if (n > 4) el.append(h('span', { class: 'rail-fan-more', 'aria-hidden': 'true', style: 'left:' + (pileX + 3 * small * (2 / 3) - left).toFixed(1) + 'px;top:' + (pileY - top).toFixed(1) + 'px;width:' + small + 'px;height:' + small + 'px' }, '+' + (n - 3)));
    document.body.append(el);
    fan.key = key; fan.el = el; fan.at = Date.now();
    anchor.classList.add('fanned');
    anchor.setAttribute('aria-expanded', 'true');
    if (el.scrollWidth > el.clientWidth + 1) el.classList.add('wide'); // too many for the window: the row scrolls sideways
    el.getBoundingClientRect(); // the piled-up starting position is laid out before the spread begins
    el.classList.add('open');
  }
  document.addEventListener('pointerdown', (e) => { if (fan.el && !fan.el.contains(e.target) && !(e.target instanceof Element && e.target.closest('.rail-stack'))) closeFan(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && fan.el && !document.querySelector('dialog[open]')) { const a = fanAnchor(); closeFan(); if (a) a.focus(); } });
  window.addEventListener('resize', () => closeFan(true));
  function renderRail() {
    const prefs = app.state.settings.prefs;
    const folded = prefs.railFolded || {};
    const compact = !!prefs.railCompact;
    $('#shell').classList.toggle('rail-compact', compact);
    const go = (mode, spaceId) => () => { ui.mode = mode; if (spaceId !== undefined) ui.space = spaceId; app.render(); };
    const views = [
      { label: '工作台', title: '工作台：今天、本周和各个分区的概况', color: 'var(--ink)', face: '台', ink: true, active: ui.mode === 'home' || (ui.mode === 'planner' && ui.space === null), onclick: go('home') },
      { label: '课表', title: '课表', color: '#567897', face: '课', active: ui.mode === 'timetable', onclick: go('timetable') },
      { label: '本周', title: '本周安排：七天的任务、周重点和可投入时间', color: '#8a6f5a', face: '周', active: ui.mode === 'week', onclick: go('week') },
      { label: '收支', title: '收支：收入、支出、余额走势和存钱罐', color: '#b0564a', face: '收', active: ui.mode === 'money', onclick: go('money') },
      { label: '回看', title: '回看：一段时间的回顾、时间去向和记录', color: '#7a8496', face: 'bars', active: ui.mode === 'review', onclick: go('review') },
    ].map((x) => ({ ...x, face: x.face === 'bars' ? icon('bars') : x.face }));
    // Spaces of the same kind sit next to each other.
    const order = C.SPACE_TYPES.map((x) => x.id);
    const spaces = [...app.state.spaces].sort((a, b) => order.indexOf(spaceType(a)) - order.indexOf(spaceType(b))).map((sp) => ({
      label: sp.name, title: sp.name + ' · ' + C.SPACE_TYPES.find((x) => x.id === spaceType(sp)).name, color: sp.color, face: sp.name.slice(0, 1), active: ui.mode === 'planner' && ui.space === sp.id, onclick: go('planner', sp.id) }));
    const item = (x) => h('button', { class: 'rail-item' + (x.active ? ' active' : ''), title: x.title || x.label, 'aria-label': x.label, 'aria-current': x.active ? 'page' : null, onclick: x.onclick },
      h('span', { class: 'avatar' + (x.ink ? ' ink' : ''), style: 'background:' + x.color }, x.face.cloneNode ? x.face.cloneNode(true) : x.face), h('span', { class: 'rail-label' }, x.label));
    const group = (key, name, items, pileByDefault) => {
      const piled = folded[key] === undefined ? pileByDefault : !!folded[key];
      const active = items.some((x) => x.active);
      // The current page comes first, so it stays visible in the pile and leads the fanned row.
      const sorted = [...items].sort((a, b) => Number(b.active) - Number(a.active)).map((x) => ({ ...x, face: x.face.cloneNode ? x.face.cloneNode(true) : x.face }));
      const n = sorted.length, faces = n > 4 ? sorted.slice(0, 3) : sorted;
      const head = h('button', { class: 'rail-group-head', 'aria-pressed': String(piled), title: piled ? '把「' + name + '」排成一列' : '把「' + name + '」叠成头像组', onclick: () => { closeFan(true); setRailPref((p) => { p.railFolded[key] = !piled; }); } },
        h('span', { class: 'rail-group-name' }, name), icon('chev'));
      const pile = () => {
        const el = h('button', { class: 'rail-item rail-stack' + (active ? ' active' : '') + (fan.key === key && fan.el ? ' fanned' : ''), 'data-fan': key, 'aria-expanded': String(fan.key === key && !!fan.el),
          title: name + '：' + items.map((x) => x.label).join('、'), 'aria-label': name + '，共 ' + n + ' 项，点一下展开' + (active ? '；当前页面在里面' : ''),
          onclick: () => { if (fan.key === key && fan.el) closeFan(); else openFan(key, name, sorted, el); } },
        h('span', { class: 'rail-stack-faces' }, faces.map((x) => h('span', { class: 'avatar' + (x.ink ? ' ink' : ''), style: 'background:' + x.color }, x.face.cloneNode ? x.face.cloneNode(true) : x.face)),
          n > 4 ? h('span', { class: 'avatar more' }, '+' + (n - 3)) : null),
        h('span', { class: 'rail-stack-close', 'aria-hidden': 'true' }, icon('close')),
        h('span', { class: 'rail-label' }, name + ' · ' + n));
        return el;
      };
      return h('div', { class: 'rail-group' + (piled ? ' folded' : ''), role: 'group', 'aria-label': name }, head, piled ? pile() : items.map(item));
    };
    replaceContent($('#rail'),
      h('button', { class: 'rail-toggle', 'aria-pressed': String(compact), title: compact ? '展开导航（显示名称）' : '收起导航（只显示头像）', 'aria-label': compact ? '展开导航' : '收起导航',
        onclick: () => { closeFan(true); setRailPref((p) => { p.railCompact = !compact; }); } }, icon('sidebar')),
      group('views', '视图', views, false),
      spaces.length ? group('spaces', '分区', spaces, true) : null,
      h('button', { class: 'rail-item', title: '新分区', 'aria-label': '新分区', onclick: () => app.openSpaceDialog(null) },
        h('span', { class: 'avatar dashed' }, icon('plus')), h('span', { class: 'rail-label' }, '新分区')),
      h('button', { class: 'rail-manage', title: '管理分区：新建、改名或删除', 'aria-label': '管理分区', onclick: app.openSpaceManager }, icon('gear'), h('span', {}, '管理分区')),
    );
  }
})(window.TPlanApp);
