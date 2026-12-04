/* T计划 v4 界面 · tasks：任务列表的基础：筛选、标签、完成与收尾。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { C, commit, dateLabel, h, icon, minutesLabel, plainDate, say, toast, today, ui } = app;
  Object.assign(app, { askFeel, openWrapUp, stopTimerNow, tagChips, tagColor, tagsInUse, toggleDone,
    visibleTasks });
  /* ---------- list: tasks, habits, goals ---------- */
  function visibleTasks(tab) {
    const t = today();
    const weekEnd = C.addDays(C.weekStart(t), 6);
    const mine = app.state.tasks.filter((x) => (!ui.space || x.spaceId === ui.space) && inTag(x));
    if (tab === 'done') return mine.filter((x) => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 60);
    return mine
      .filter((x) => {
        if (tab === 'todo') return !x.done;
        if (tab === 'today') return x.date && (x.date === t || (x.date < t && !x.done));
        const looseThisWeek = !x.date && x.week === C.weekStart(t);
        if (tab === 'week') return looseThisWeek || (x.date && x.date > t && x.date <= weekEnd);
        return (!x.date && !looseThisWeek) || x.date > weekEnd;
      })
      .sort(byWhen);
  }
  /* Tags are the user's own labels on tasks. A row of them above the tabs narrows every list to one tag. */
  const TAG_COLORS = ['#E8825A', '#5B8DEF', '#4FA37A', '#B079D6', '#D9A441', '#4BA3B5', '#D9667A', '#7A8496'];
  function tagColor(tag) { let n = 0; for (const ch of tag) n = (n * 31 + ch.codePointAt(0)) >>> 0; return TAG_COLORS[n % TAG_COLORS.length]; }
  const inTag = app.inTag = (x) => !ui.tag || (x.tags || []).includes(ui.tag);
  /* Every tag in use, most used first, counted over unfinished tasks in the current space. */
  function tagsInUse(scope) {
    const counts = new Map();
    for (const t of app.state.tasks) if (scope(t)) for (const tag of t.tags || []) counts.set(tag, (counts.get(tag) || 0) + (t.done ? 0 : 1));
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
  }
  function tagChips(scope) {
    const tags = tagsInUse(scope);
    if (ui.tag && !tags.some(([tag]) => tag === ui.tag)) ui.tag = null;
    if (!tags.length) return null;
    const chip = (tag, label, color, n) => {
      const on = (ui.tag || null) === tag;
      return h('button', { class: 'cat-chip' + (on ? ' on' : ''), 'aria-pressed': String(on), title: tag ? '只看带「#' + tag + '」的任务' : '不按标签筛选',
        onclick: () => { ui.tag = on ? null : tag; app.render(); } }, h('i', { style: 'background:' + color }), label, n ? h('small', {}, String(n)) : null);
    };
    return h('div', { class: 'cat-chips', role: 'toolbar', 'aria-label': '按标签筛选' }, chip(null, '全部', 'var(--ink)'), tags.map(([tag, n]) => chip(tag, '#' + tag, tagColor(tag), n)),
      h('button', { class: 'cat-chip ghost', title: '改名、合并或删除标签', onclick: app.openTagManager }, icon('edit'), '管理'));
  }
  const tagList = app.tagList = (tags) => (tags || []).map((tag) => h('span', { class: 'utag', style: '--tag:' + tagColor(tag) }, '#' + tag));
  const byWhen = app.byWhen = (a, b) => a.done - b.done || (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99:99').localeCompare(b.time || '99:99') || a.createdAt - b.createdAt;
  const whenLabel = app.whenLabel = (t) => (!t.date && t.week ? (t.week === C.weekStart(today()) ? '本周未定' : plainDate(t.week) + ' 那一周未定') : dateLabel(t.date) + (t.time ? ' ' + t.time : ''));
  /* After a task is finished with its timer, one click of feedback goes into the profile. */
  function askFeel(s, task) {
    const actual = s.sessions.filter((x) => x.taskId === task.id).reduce((n, x) => n + x.actual, 0);
    say(s, '完成了「' + task.title + '」。' + (actual ? '实际用时 ' + minutesLabel(actual) + '，计划 ' + minutesLabel(task.minutes) + '。' : '') + '\n感觉怎么样？点一下，我下次会安排得更合适。', {
      options: [['太简单', 'easy'], ['正好', 'ok'], ['太难', 'hard']].map(([label, value]) => ({ label, feel: { taskId: task.id, value } })),
    });
  }
  function toggleDone(taskId) {
    try {
      const result = C.toggleTask(app.state, taskId, Date.now());
      if (result.wasTiming) {
        askFeel(result.state, result.state.tasks.find((t) => t.id === taskId));
        if (app.pip) app.pip.close();
      }
      if (commit(result.state) && result.wasTiming && result.session) openWrapUp(taskId, result.session.id);
    } catch (error) { toast(error.message); }
  }
  /* When a sitting ends: what was done, where it got stuck, where to pick up. All optional, one screen. */
  function openWrapUp(taskId, sessionId) {
    const task = app.state.tasks.find((t) => t.id === taskId);
    const session = app.state.sessions.find((x) => x.id === sessionId);
    if (!task || !session) return;
    const form = app.openDialog('这一轮记一笔', [
      h('p', { class: 'sub' }, '「' + task.title + '」· 这一段 ' + minutesLabel(session.actual) + '。都可以不填。'),
      app.field('做了什么', h('textarea', { name: 'did', rows: 2, maxLength: 600, value: session.note || '' })),
      app.field('卡在哪 / 想法', h('textarea', { name: 'stuck', rows: 2, maxLength: 600, value: session.stuck || '' })),
      task.done ? null : app.field('下次从哪里继续', h('input', { name: 'next', maxLength: 300, value: task.next || '', placeholder: '例如：从第 3 章例 5 开始' })),
    ], [
      h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn ghost', onclick: app.closeDialog }, '跳过'),
      h('button', { class: 'btn dark', onclick: () => {
        try { if (commit(C.wrapUp(app.state, { taskId, sessionId, did: form.did.value, stuck: form.stuck.value, next: form.next ? form.next.value : '' }))) { app.closeDialog(); toast('已记下，在「回看」的时间记录里能看到'); } }
        catch (error) { toast(error.message); }
      } }, '保存'),
    ]);
    form.did.focus();
  }
  /* Stops the timer without finishing the step; a minute or more of work is recorded and can be written up. */
  function stopTimerNow() {
    const timer = app.state.timer;
    if (!timer) return;
    const before = app.state.sessions.length;
    if (app.pip) app.pip.close();
    if (!commit(C.stopTimer(app.state, Date.now()))) return;
    if (app.state.sessions.length > before) openWrapUp(timer.taskId, app.state.sessions[app.state.sessions.length - 1].id);
  }
  const stepLines = app.stepLines = (steps) => h('ol', { class: 'steps' }, steps.map((x, i) => h('li', { class: x.done ? 'done' : '' },
    h('span', { class: 'num' }, i + 1 + '.'), h('span', { class: 'step-title' }, x.title), h('span', { class: 'sub' }, x.minutes + ' 分'))));
})(window.TPlanApp);
