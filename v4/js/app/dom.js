/* T计划 v4 界面 · dom：DOM 工具：h()、图标、提示条、撤销。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, commit } = app;
  Object.assign(app, { h, icon, replaceContent, toast, undoable });
  /* ---------- DOM helpers (text is always set as text, never as HTML) ---------- */
  function replaceContent(el, ...children) {
    el.replaceChildren(...children.flat(Infinity).filter((child) => child != null && child !== false));
  }
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key === 'style') el.style.cssText = value;
      else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
      else if (key in el && key !== 'list') el[key] = value;
      else el.setAttribute(key, value);
    }
    for (const child of children.flat(Infinity)) if (child != null && child !== false) el.append(child);
    return el;
  }
  const ICONS = {
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    lock: 'M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4',
    gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7.4-3.5c0-.5 0-.9-.1-1.3l2-1.5-2-3.4-2.3.9c-.7-.6-1.5-1-2.3-1.3L14.3 3h-4l-.4 2.4c-.8.3-1.6.7-2.3 1.3l-2.3-.9-2 3.4 2 1.5a8 8 0 0 0 0 2.6l-2 1.5 2 3.4 2.3-.9c.7.6 1.5 1 2.3 1.3l.4 2.4h4l.4-2.4c.8-.3 1.6-.7 2.3-1.3l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.3Z',
    plus: 'M12 5v14M5 12h14',
    send: 'M12 19V5M5 12l7-7 7 7',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    brain: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5v4l3 2',
    clip: 'M20 11.5l-8.2 8.2a5 5 0 0 1-7-7L13 4.400a3.300 3.300 0 0 1 4.700 4.700l-8.200 8.200a1.700 1.700 0 0 1-2.400-2.400L14.600 7.500',
    play: 'M8 5.500v13l10.500-6.500Z',
    pause: 'M8 5v14M16 5v14',
    close: 'M6 6l12 12M18 6L6 18',
    pop: 'M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    file: 'M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7Zm0 0v4h4',
    bars: 'M5 19v-8M12 19V5M19 19v-5',
    chip: 'M8 8h8v8H8zM4 10h4M4 14h4M16 10h4M16 14h4M10 4v4M14 4v4M10 16v4M14 16v4',
    note: 'M7 4h10a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm2 5h6M9 13h6',
    data: 'M5 7c0-1.700 3.100-3 7-3s7 1.300 7 3-3.100 3-7 3-7-1.300-7-3Zm0 0v10c0 1.700 3.100 3 7 3s7-1.300 7-3V7M5 12c0 1.700 3.100 3 7 3s7-1.300 7-3',
    minus: 'M6 12h12',
    up: 'M6 14l6-6 6 6',
    shrink: 'M5 19h14',
    grow: 'M8 4H4v4M16 20h4v-4M4 4l6 6M20 20l-6-6',
    stop: 'M7 7h10v10H7z',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4',
    edit: 'M4 20h4L19 9l-4-4L4 16v4Zm10-14 4 4',
    cal: 'M5 6h14v14H5zM5 10.500h14M9 4v4M15 4v4',
    sliders: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
    chev: 'M7 10l5 5 5-5',
    repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4.5l3 2',
    spread: 'M4 7h9M4 12h6M4 17h12M17 5l3 3-3 3',
    sidebar: 'M4 5h16v14H4zM9.500 5v14M15 10l-2 2 2 2',
    fire: 'M12 21c-3.900 0-6.500-2.600-6.500-6.200 0-3.400 2.600-5.400 3.800-8.800 1.700 1.400 2.300 3.200 2.200 4.800 1.100-.6 1.900-1.900 2-3.400 2.400 1.900 5 4.600 5 7.700 0 3.400-2.700 5.900-6.500 5.900Z',
    target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  }
  let toastTimer;
  function hideToast() {
    const el = $('#toast');
    try { if (el.matches(':popover-open')) el.hidePopover(); } catch { /* not a popover here */ }
    el.hidden = true;
  }
  function toast(text, action) {
    const el = $('#toast');
    el.replaceChildren(h('span', {}, text), ...(action ? [h('button', { class: 'toast-action', onclick: () => { hideToast(); action.run(); } }, action.label)] : []));
    el.hidden = false;
    // Shown again as a popover so it sits above any open dialog instead of behind its backdrop.
    try { el.popover = 'manual'; if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } catch { /* older engines keep the plain fixed toast */ }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, action ? 9000 : 3200);
  }
  /* Runs a change and offers to take it back. The offer only holds while nothing else has changed since. */
  function undoable(label, apply) {
    const before = app.state;
    if (!apply()) return false;
    const after = app.state;
    toast(label, { label: '撤销', run: () => {
      if (app.state !== after) return toast('之后又有新的修改，不能撤销了');
      if (commit(before)) toast('已撤销');
    } });
    return true;
  }
})(window.TPlanApp);
