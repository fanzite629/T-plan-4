/* T计划 v4 界面 · timer：计时条、悬浮计时窗与提醒。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, askFeel, change, clock, commit, h, icon, openWrapUp, platform, stopTimerNow, toast, today } = app;
  Object.assign(app, { announce, beginTimer, finishCurrentStep, openFloating, renderDock, tick });
  /* ---------- timer dock and floating window ---------- */
  function beginTimer(taskId) {
    try { if (commit(C.startTimer(app.state, taskId, Date.now()))) openFloating(); }
    catch (error) { toast(error.message); }
  }
  /* A real always-on-top window where the browser supports it; otherwise the dock stays in the page. */
  async function openFloating() {
    if (platform.openFloating) { platform.openFloating(); tick(); return; }
    if (app.pip || !('documentPictureInPicture' in window)) return;
    try {
      const compact = app.state.settings.prefs.timerCompact;
      const win = await window.documentPictureInPicture.requestWindow({ width: compact ? 300 : 340, height: compact ? 84 : 250 });
      for (const link of document.querySelectorAll('link[rel=stylesheet]')) win.document.head.append(link.cloneNode());
      win.document.documentElement.className = 'light'; // the floating timer stays light whatever the system theme
      win.document.title = '计时';
      win.document.body.className = 'pip-body';
      win.addEventListener('pagehide', () => { app.pip = null; renderDock(); });
      app.pip = win;
      renderDock();
    } catch { /* the user or the browser declined; the in-page dock is still there */ }
  }
  function beep() {
    try {
      const audio = new AudioContext();
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = 880;
      gain.gain.setValueAtTime(0.15, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.8);
      tone.connect(gain).connect(audio.destination);
      tone.start();
      tone.stop(audio.currentTime + 0.8);
      tone.onended = () => audio.close();
    } catch { /* sound is optional */ }
  }
  function announce(event, title, text) {
    if (!C.shouldNotify(app.state.settings.prefs, event)) return;
    toast(title + '：' + text);
    if (platform.notify) { platform.notify(title, text); return; }
    beep();
    try { if (canNotify() && Notification.permission === 'granted') new Notification('T计划 · ' + title, { body: text }); } catch { /* in-window reminder remains available */ }
  }
  function finishCurrentStep() {
    const result = C.finishStep(app.state, Date.now());
    if (result.finishedTask) {
      askFeel(result.state, result.state.tasks.find((t) => t.id === result.finishedTask));
      if (app.pip) app.pip.close();
    }
    if (commit(result.state) && result.finishedTask && result.session) openWrapUp(result.finishedTask, result.session.id);
  }
  function renderDock() {
    const inPage = $('#dock');
    const view = C.timerView(app.state, Date.now());
    if (!view && platform.updateTimer) platform.updateTimer(null);
    if (!view) { inPage.hidden = true; inPage.replaceChildren(); return; }
    const button = (label, cls, onclick, glyph) => h('button', { class: 'btn ' + cls, onclick }, glyph ? icon(glyph) : null, label);
    const last = view.index === view.total - 1;
    const compact = app.state.settings.prefs.timerCompact;
    const setCompact = (value) => {
      if (app.pip) { try { app.pip.resizeTo(value ? 300 : 340, value ? 84 + (app.pip.outerHeight - app.pip.innerHeight) : 250 + (app.pip.outerHeight - app.pip.innerHeight)); } catch { /* size stays as the user left it */ } }
      change((s) => { s.settings.prefs.timerCompact = value; });
    };
    const iconButton = (label, glyph, onclick, cls) => h('button', { class: 'icon-btn small ' + (cls || ''), 'aria-label': label, title: label, onclick }, icon(glyph));
    const content = compact ? h('div', { class: 'dock-card compact' },
      h('div', { class: 'dock-row' },
        h('div', { class: 'dock-time', id: 'dockTime' }),
        h('div', { class: 'dock-titles' }, h('span', { class: 'sub' }, '第 ' + (view.index + 1) + '/' + view.total + ' 段'), h('strong', { class: 'dock-step', title: view.step.title }, view.step.title)),
        view.running ? iconButton('暂停', 'pause', () => commit(C.pauseTimer(app.state, Date.now()))) : iconButton('继续', 'play', () => commit(C.resumeTimer(app.state, Date.now()))),
        iconButton(last ? '完成' : '下一段', 'check', finishCurrentStep, 'solid'),
        iconButton('展开', 'grow', () => setCompact(false))),
      h('div', { class: 'dock-dots', 'aria-hidden': 'true' }, view.task.steps.map((s, i) => h('span', { class: s.done ? 'done' : i === view.index ? 'now' : '', style: 'flex:' + s.minutes }, i === view.index ? h('i', { id: 'dockFill' }) : null))))
    : h('div', { class: 'dock-card' },
      h('div', { class: 'dock-head' },
        h('div', { class: 'dock-titles' },
          h('span', { class: 'sub' }, view.task.title + ' · 第 ' + (view.index + 1) + '/' + view.total + ' 段'),
          h('strong', { class: 'dock-step' }, view.step.title),
          view.task.next ? h('span', { class: 'sub dock-next', title: view.task.next }, '上次停在：' + view.task.next) : null),
        h('div', { class: 'dock-corner' },
          iconButton('最小化', 'shrink', () => setCompact(true)),
          !app.pip && (platform.openFloating || 'documentPictureInPicture' in window) ? iconButton('打开悬浮窗', 'pop', openFloating) : null)),
      h('div', { class: 'dock-time', id: 'dockTime' }),
      h('div', { class: 'dock-dots', 'aria-hidden': 'true' }, view.task.steps.map((s, i) => h('span', { class: s.done ? 'done' : i === view.index ? 'now' : '', style: 'flex:' + s.minutes }, i === view.index ? h('i', { id: 'dockFill' }) : null))),
      h('div', { class: 'dock-actions' },
        view.running ? button('暂停', 'outline slim', () => commit(C.pauseTimer(app.state, Date.now())), 'pause') : button('继续', 'outline slim', () => commit(C.resumeTimer(app.state, Date.now())), 'play'),
        button(last ? '完成' : '下一段', 'dark', finishCurrentStep, 'check'),
        button('+5 分', 'ghost', () => commit(C.extendTimer(app.state, 5))),
        button('结束', 'ghost', stopTimerNow)));
    // A running timer must stay visible: if the task column is closed and there is no floating window, open the column.
    if (!app.pip && app.state.settings.prefs.listWidth === 0) app.showListWidth(app.LIST.min);
    if (app.pip) { app.pip.document.body.replaceChildren(content); inPage.hidden = true; inPage.replaceChildren(); }
    else { inPage.replaceChildren(content); inPage.hidden = false; }
    tick();
  }
  /* Runs twice a second: updates the clock text only, and announces the end of a step once. */
  function tick() {
    const view = C.timerView(app.state, Date.now());
    if (platform.updateTimer) platform.updateTimer(view ? { title: view.task.title, step: view.step.title, index: view.index, total: view.total, running: view.running, due: view.due, remainingMs: view.remainingMs, at: Date.now() } : null);
    if (!view) return;
    const doc = app.pip ? app.pip.document : document;
    for (const mirror of document.querySelectorAll('.clock-mirror')) { // the workbench shows the same clock
      mirror.textContent = view.due ? '+' + clock(view.remainingMs) : clock(view.remainingMs);
      mirror.classList.toggle('due', view.due);
    }
    const time = doc.getElementById('dockTime');
    if (!time) return;
    time.textContent = view.due ? '+' + clock(view.remainingMs) : clock(view.remainingMs);
    time.className = 'dock-time' + (view.due ? ' due' : '') + (view.running ? '' : ' paused');
    const fill = doc.getElementById('dockFill');
    if (fill) fill.style.width = Math.min(100, (view.elapsedMs / (view.step.minutes * 60000)) * 100) + '%';
    document.title = (view.due ? '到时间了 · ' : clock(view.remainingMs) + ' · ') + view.step.title;
    const key = view.task.id + ':' + view.index + ':' + view.step.minutes + ':' + app.state.timer.startedAt;
    if (view.due && view.running && app.dueNotified !== key) {
      app.dueNotified = key;
      const p = C.planningPreferences(app.state.settings.prefs);
      announce('end', '专注到时间了', '「' + view.step.title + '」' + (view.index < view.total - 1 ? '，建议休息 ' + p.breakMinutes + ' 分钟后再继续' : '，可以记录这一轮的收获'));
    }
  }
  setInterval(() => { if (app.state.timer) tick(); else if (document.title !== 'T计划') document.title = 'T计划'; }, 500);

  /* Reminders: a class or a task with a start time is announced once, a few minutes ahead.
     Always shown in the window with a sound; also as a system notification where that is allowed. */
  const reminded = new Set();
  const canNotify = app.canNotify = () => typeof Notification === 'function';
  function checkReminders() {
    if (!C.shouldNotify(app.state.settings.prefs, 'schedule')) return;
    const lead = Number(app.state.settings.prefs.remindMinutes) || 0;
    if (!lead) return;
    const now = new Date();
    const t = today();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const toMinutes = (clockTime) => Number(clockTime.slice(0, 2)) * 60 + Number(clockTime.slice(3));
    const due = [
      ...window.TPlanTimetable.events(app.state.schedule, t, t).map((e) => ({ key: 'c:' + e.courseId + ':' + t + ':' + e.startTime, start: e.startTime, text: '上课：' + e.title + (e.room ? '（' + e.room + '）' : '') })),
      ...app.state.tasks.filter((x) => !x.done && x.date === t && x.time && !(app.state.timer && app.state.timer.taskId === x.id)).map((x) => ({ key: 't:' + x.id + ':' + t + ':' + x.time, start: x.time, text: x.title })),
    ].filter((item) => { const ahead = toMinutes(item.start) - nowMinutes; return ahead >= 0 && ahead <= lead && !reminded.has(item.key); });
    if (!due.length) return;
    for (const item of due) reminded.add(item.key);
    const text = due.map((item) => item.start + ' ' + item.text).join('；');
    announce('schedule', '快到时间了', text);
  }
  setInterval(checkReminders, 30000);
  setTimeout(checkReminders, 1500);
  if (platform.onTimerCommand) platform.onTimerCommand((command) => {
    if (!app.state.timer) return;
    if (command === 'pause') commit(C.pauseTimer(app.state, Date.now()));
    else if (command === 'resume') commit(C.resumeTimer(app.state, Date.now()));
    else if (command === 'extend') commit(C.extendTimer(app.state, 5));
    else if (command === 'next') finishCurrentStep();
    else if (command === 'stop') stopTimerNow();
  });
})(window.TPlanApp);
