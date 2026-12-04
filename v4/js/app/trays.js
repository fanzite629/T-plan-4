/* T计划 v4 界面 · trays：交互模式：填充动画、托盘、文件堆叠。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { h, icon } = app;
  Object.assign(app, { fileStack, fill, tray });
  /* ---------- interaction patterns ----------
     The page is rebuilt on every change, so anything that should animate between two renders
     remembers its previous value here. */
  const fills = new Map(); // progress shown as a background fill, by item id
  const trayState = new Map(); // peek trays the user has opened or closed, by key
  const openStacks = new Set(); // file stacks the user has fanned out
  app.summaryOpen = false;

  /* Progress as the item's own background: fills from the left, and glows once on reaching 100%. */
  function fill(el, key, value, color) {
    const target = Math.max(0, Math.min(1, value || 0));
    const from = fills.has(key) ? fills.get(key) : target;
    fills.set(key, target);
    el.classList.add('fillable');
    el.style.setProperty('--p', String(from));
    if (color) el.style.setProperty('--fill', 'color-mix(in srgb, ' + color + ' 20%, transparent)');
    if (from !== target) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.style.setProperty('--p', String(target));
        if (target >= 1) el.classList.add('glow');
      }));
    }
    return el;
  }

  /* A lighter tray tucked under an item. One line shows by default; a click slides the rest out
     while the item above stays where it is. */
  function tray(key, summary, body, startOpen = false) {
    const isOpen = () => (trayState.has(key) ? trayState.get(key) : startOpen);
    const open = isOpen();
    const el = h('div', { class: 'tray' + (open ? ' open' : '') });
    el.append(
      h('button', { class: 'tray-peek', 'aria-expanded': String(open), onclick: (e) => {
        const now = !isOpen();
        trayState.set(key, now);
        el.classList.toggle('open', now);
        e.currentTarget.setAttribute('aria-expanded', String(now));
      } }, h('span', { class: 'tray-summary' }, summary), icon('up')),
      h('div', { class: 'tray-body' }, h('div', { class: 'tray-inner' }, body)));
    return el;
  }

  /* Files of a sent message as overlapping circles. A click fans them out one after another with their names. */
  const FILE_COLORS = { PDF: '#E8825A', Word: '#5B8DEF', PPT: '#D9A441', Excel: '#4FA37A', 图片: '#B079D6', 文本: '#4BA3B5' };
  function fileStack(key, files) {
    const open = openStacks.has(key);
    const shown = Math.min(files.length, 4);
    const el = h('button', {
      class: 'stack' + (open ? ' open' : ''), 'aria-expanded': String(open), 'aria-label': files.length + ' 个文件：' + files.map((f) => f.name).join('、'),
      style: '--n:' + files.length,
      onclick: () => {
        const now = !openStacks.has(key);
        if (now) openStacks.add(key); else openStacks.delete(key);
        el.classList.toggle('open', now);
        el.setAttribute('aria-expanded', String(now));
      },
    });
    files.forEach((f, i) => el.append(h('span', { class: 'stack-item' + (i >= shown ? ' extra' : ''), style: '--i:' + i },
      f.thumb ? h('img', { class: 'stack-face', src: f.thumb, alt: '' })
        : h('span', { class: 'stack-face', style: 'background:' + (FILE_COLORS[f.kind] || '#8a8f9c') }, (f.name.split('.').pop() || f.kind).slice(0, 4).toUpperCase()),
      h('span', { class: 'stack-name' }, f.name))));
    if (files.length > shown) el.append(h('span', { class: 'stack-item more', style: '--i:' + shown }, h('span', { class: 'stack-face' }, '+' + (files.length - shown))));
    return el;
  }
})(window.TPlanApp);
