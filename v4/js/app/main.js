/* T计划 v4 界面 · main：总渲染与启动：render()、全局事件、拖放文件、启动。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, addFiles, change, closeBento, closeDialog, closeFan, closePanel, commit, fan, h, icon,
    openSettings, openSettingsDialog, renderChat, renderDock, renderHome, renderList, renderMoney,
    renderRail, renderReview, renderWeek, studio, timetable, toast, today, ui } = app;
  Object.assign(app, { render, showListWidth });
  function render() {
    studio.applyAppearance();
    if (ui.mode === 'home') ui.space = null; // the workbench is about everything, not one space
    else if (ui.mode !== 'review') closeBento(true);
    renderRail();
    renderList();
    $('#shell').classList.toggle('timetable-mode', ui.mode === 'timetable' || ui.mode === 'week' || ui.mode === 'home' || ui.mode === 'review' || ui.mode === 'money');
    if (ui.mode === 'timetable') timetable.render(); else if (ui.mode === 'money') renderMoney(); else if (ui.mode === 'review') renderReview(); else if (ui.mode === 'week') renderWeek(); else if (ui.mode === 'home') renderHome(); else renderChat();
    renderDock();
    if ($('#panel').open && app.panelDraft) openSettingsDialog(app.panelDraft); // keep the open settings panel in step with the data
  }
  $('#openSettings').addEventListener('click', () => openSettings());
  $('#panel').addEventListener('click', (e) => { if (e.target === e.currentTarget) closePanel(); });
  $('#panel').addEventListener('close', () => { app.panelDraft = null; });
  $('#dialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeDialog(); });

  /* Space icons grow smoothly as the pointer approaches, largest under the pointer, like a dock. */
  const rail = $('#rail');
  const REACH = 120;
  rail.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const horizontal = getComputedStyle(rail).flexDirection === 'row';
    rail.classList.add('magnify');
    for (const item of rail.querySelectorAll('.rail-item')) {
      const box = item.getBoundingClientRect();
      const distance = horizontal ? Math.abs(e.clientX - (box.left + box.width / 2)) : Math.abs(e.clientY - (box.top + 24));
      const near = Math.max(0, 1 - distance / REACH);
      item.style.setProperty('--near', (0.5 - 0.5 * Math.cos(Math.PI * near)).toFixed(3));
    }
  });
  rail.addEventListener('scroll', () => { if (Date.now() - (fan.at || 0) > 400) closeFan(true); }); // a scroll that brought the group into view is not a reason to close it
  rail.addEventListener('pointerleave', () => {
    rail.classList.remove('magnify');
    for (const item of rail.querySelectorAll('.rail-item')) item.style.setProperty('--near', '0');
  });

  /* The task column can be dragged wider or narrower. Dragging it very narrow closes it; double-click restores the default. */
  const LIST = app.LIST = { min: 220, max: 640, standard: 320, closeBelow: 150 };
  const shell = $('#shell');
  const splitter = $('#splitter');
  function showListWidth(width) {
    shell.style.setProperty('--list-w', width + 'px');
    shell.classList.toggle('list-closed', width === 0);
    splitter.setAttribute('aria-valuenow', String(width));
  }
  function fitListWidth(raw) {
    if (raw < LIST.closeBelow) return 0;
    return Math.round(Math.min(LIST.max, Math.max(LIST.min, raw), shell.clientWidth - ($(".rail-col").offsetWidth || 96) - 420));
  }
  const saveListWidth = (width) => { if (width !== app.state.settings.prefs.listWidth) change((s) => { s.settings.prefs.listWidth = width; }); };
  splitter.setAttribute('aria-valuemin', '0');
  splitter.setAttribute('aria-valuemax', String(LIST.max));
  splitter.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    splitter.setPointerCapture(e.pointerId);
    const left = $('.list-col').getBoundingClientRect().left;
    let width = app.state.settings.prefs.listWidth;
    const move = (ev) => { width = fitListWidth(ev.clientX - left); showListWidth(width); };
    const stop = () => {
      splitter.removeEventListener('pointermove', move);
      splitter.classList.remove('dragging');
      document.body.classList.remove('resizing');
      saveListWidth(width);
    };
    splitter.classList.add('dragging');
    document.body.classList.add('resizing');
    splitter.addEventListener('pointermove', move);
    splitter.addEventListener('pointerup', stop, { once: true });
    splitter.addEventListener('pointercancel', stop, { once: true });
  });
  splitter.addEventListener('dblclick', () => { showListWidth(LIST.standard); saveListWidth(LIST.standard); });
  splitter.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 60 : 20;
    const current = app.state.settings.prefs.listWidth;
    let next = null;
    if (e.key === 'ArrowLeft') next = current <= LIST.min ? 0 : fitListWidth(current - step);
    else if (e.key === 'ArrowRight') next = current === 0 ? LIST.min : fitListWidth(current + step);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = fitListWidth(LIST.max);
    else if (e.key === 'Enter') next = current === 0 ? LIST.standard : 0;
    if (next === null) return;
    e.preventDefault();
    showListWidth(next);
    saveListWidth(next);
    splitter.focus();
  });
  showListWidth(Number.isFinite(app.state.settings.prefs.listWidth) ? app.state.settings.prefs.listWidth : LIST.standard);

  /* Files can be dropped anywhere in the window. */
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { dragDepth++; document.body.classList.add('dragging'); } });
  window.addEventListener('dragleave', (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('dragging');
    addFiles(e.dataTransfer.files);
  });

  const onboarding = app.onboarding = window.TPlanOnboarding({ getState: () => app.state, commit, h, icon, toast });
  /* Repeat rules fill in the coming week when the app opens, and again when the date changes. */
  let repeatDay = null;
  function refreshRepeats() {
    repeatDay = today();
    if (!app.state.repeats.length) return;
    const made = C.materializeRepeats(app.state, repeatDay);
    if (made.changed && commit(made.state) && made.removed) toast(made.removed + ' 个没开始做的重复任务已被新的一次替换');
  }
  refreshRepeats();
  setInterval(() => { if (today() !== repeatDay) refreshRepeats(); }, 60000);

  render();
  if (C.needsOnboarding(app.state)) onboarding.open(true);
})(window.TPlanApp);
