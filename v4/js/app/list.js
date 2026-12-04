/* T计划 v4 界面 · list：任务栏：任务行、批量操作、习惯、目标与今日概况。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, byWhen, change, commit, dateLabel, fill, h, icon, inTag, minutesLabel, plainDate,
    replaceContent, space, stepLines, tagChips, tagColor, tagList, tagsInUse, toast, today, toggleDone,
    tray, ui, undoable, visibleTasks, whenLabel } = app;
  Object.assign(app, { habitRow, openTagManager, renderList, taskRow, todayNumbers });
  /* ---------- moving tasks without opening them, one at a time or several together ---------- */
  let rowMenu = null; // the task whose "move to" choices are showing
  /** @returns {Array<[string, { date?: string }]>} */
  const whenChoices = () => { const t = today(); return [['今天', { date: t }], ['明天', { date: C.addDays(t, 1) }], ['后天', { date: C.addDays(t, 2) }], ['下周一', { date: C.addDays(C.weekStart(t), 7) }], ['不定日期', {}]]; };
  function moveTasks(ids, target, label) {
    try {
      let next = app.state;
      for (const id of ids) next = C.moveTask(next, id, target);
      return undoable(ids.length > 1 ? ids.length + ' 项已改到' + label : '已改到' + label, () => commit(next));
    } catch (error) { toast(error.message); return false; }
  }
  const endSelecting = () => { ui.selecting = false; ui.selected.clear(); };
  function batchBar(shownIds) {
    const ids = [...ui.selected].filter((id) => app.state.tasks.some((t) => t.id === id));
    const n = ids.length;
    const act = (label, run, cls) => h('button', { class: 'cat-chip' + (cls ? ' ' + cls : ''), disabled: !n, onclick: run }, label);
    return h('div', { class: 'batch-bar', role: 'toolbar', 'aria-label': '对选中的任务操作' },
      h('div', { class: 'batch-head' }, h('strong', {}, n ? '已选 ' + n + ' 项' : '点任务来选择'),
        h('button', { class: 'text-btn', onclick: () => { const all = shownIds.every((id) => ui.selected.has(id)); for (const id of shownIds) { if (all) ui.selected.delete(id); else ui.selected.add(id); } app.render(); } }, shownIds.length && shownIds.every((id) => ui.selected.has(id)) ? '全不选' : '全选'),
        h('button', { class: 'text-btn', onclick: () => { endSelecting(); app.render(); } }, '退出多选')),
      h('div', { class: 'cat-chips' },
        whenChoices().map(([label, target]) => act(label, () => { if (moveTasks(ids, target, label)) { endSelecting(); app.render(); } })),
        act('加标签…', () => openBatchTagDialog(ids)),
        act('完成', () => {
          let next = app.state;
          for (const id of ids) { const t = next.tasks.find((x) => x.id === id); if (t && !t.done && !(next.timer && next.timer.taskId === id)) next = C.toggleTask(next, id, Date.now()).state; }
          if (undoable(n + ' 项已标为完成', () => commit(next))) { endSelecting(); app.render(); }
        }),
        act('删除', () => { if (undoable(n + ' 项已删除', () => change((s) => { s.tasks = s.tasks.filter((x) => !ids.includes(x.id)); if (s.timer && ids.includes(s.timer.taskId)) s.timer = null; }))) { endSelecting(); app.render(); } }, 'danger')));
  }
  function openBatchTagDialog(ids) {
    const known = tagsInUse(() => true).map(([tag]) => tag);
    const box = h('input', { name: 'tags', maxLength: 90, placeholder: '例如 考试 作业（用空格分开）' });
    const form = app.openDialog('给 ' + ids.length + ' 项加标签', [
      h('label', { class: 'field' }, h('span', {}, '加上这些标签（原有的标签保留，每个任务最多 6 个）'), box,
        h('div', { class: 'tag-suggest' }, known.slice(0, 14).map((tag) => h('button', { type: 'button', class: 'utag', style: '--tag:' + tagColor(tag), onclick: () => { box.value = [...C.cleanTags(box.value), tag].join(' '); } }, '+ #' + tag)))),
    ], [h('span', { class: 'grow' }), app.cancelButton(), h('button', { class: 'btn dark', onclick: () => {
      const add = C.cleanTags(form.tags.value);
      if (!add.length) return toast('请写至少一个标签');
      if (undoable(ids.length + ' 项已加上 ' + add.map((x) => '#' + x).join(' '), () => change((s) => { for (const t of s.tasks) if (ids.includes(t.id)) t.tags = C.cleanTags([...(t.tags || []), ...add]); }))) { app.closeDialog(); endSelecting(); app.render(); }
    } }, '加上')]);
    box.focus();
  }
  /* Every tag in one place: rename (a name already in use merges the two) or remove from all tasks. */
  function openTagManager() {
    const counts = new Map();
    for (const t of app.state.tasks) for (const tag of t.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
    for (const r of app.state.repeats) for (const tag of r.tags) if (!counts.has(tag)) counts.set(tag, 0);
    const tags = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
    const rows = tags.map(([tag, n]) => {
      const box = h('input', { value: tag, maxLength: 12, 'aria-label': '「' + tag + '」的新名字', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); rename(); } } });
      const rename = () => {
        const to = C.cleanTags([box.value])[0];
        if (!to) return toast('标签名不能为空');
        if (to === tag) return;
        const merging = counts.has(to);
        try { const next = C.renameTag(app.state, tag, to); if (undoable(merging ? '#' + tag + ' 已并入 #' + to : '#' + tag + ' 已改名为 #' + to, () => commit(next))) { if (ui.tag === tag) ui.tag = to; app.render(); openTagManager(); } }
        catch (error) { toast(error.message); }
      };
      return h('div', { class: 'tagm-row' }, h('span', { class: 'utag', style: '--tag:' + tagColor(tag) }, '#' + tag), h('small', {}, n + ' 个任务'), box,
        h('button', { type: 'button', class: 'btn outline slim', onclick: rename }, '改名'),
        h('button', { type: 'button', class: 'icon-btn small', 'aria-label': '从所有任务上去掉 #' + tag, title: '从所有任务上去掉这个标签', onclick: () => { if (undoable('#' + tag + ' 已从 ' + n + ' 个任务上去掉', () => commit(C.deleteTag(app.state, tag)))) { app.render(); openTagManager(); } } }, icon('trash')));
    });
    app.openDialog('管理标签', [
      rows.length ? h('div', { class: 'tagm-list' }, rows) : h('p', { class: 'empty' }, '还没有标签。'),
      h('p', { class: 'sub' }, '改名会改到所有任务和重复任务上。改成一个已有的名字，两个标签就合并成一个。删除只是把标签去掉，任务还在。都可以撤销。'),
    ], [h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark', onclick: app.closeDialog }, '好')]);
  }
  const noteLinks = app.noteLinks = (text) => [...new Set(String(text || '').match(/https?:\/\/[^\s<>"'，。；、）)】]+/g) || [])].slice(0, 8);
  function taskRow(t, opts) {
    const sp = space(t.spaceId);
    const overdue = !t.done && t.date && t.date < today();
    const timing = app.state.timer && app.state.timer.taskId === t.id;
    const stepsDone = t.steps ? t.steps.filter((x) => x.done).length : 0;
    const selecting = !!(opts && opts.list) && ui.selecting;
    const picked = selecting && ui.selected.has(t.id);
    const pick = () => { if (picked) ui.selected.delete(t.id); else ui.selected.add(t.id); app.render(); };
    const menuOpen = !selecting && rowMenu === t.id && !t.done;
    const row = h('div', { class: 'task' + (t.done ? ' done' : '') + (timing ? ' timing' : '') + (picked ? ' picked' : '') },
      selecting ? h('button', { class: 'check select' + (picked ? ' on' : ''), role: 'checkbox', 'aria-checked': String(picked), 'aria-label': '选择：' + t.title, onclick: pick }, picked ? icon('check') : null)
        : h('button', { class: 'check', 'aria-label': t.done ? '标记为未完成' : '标记为完成', 'aria-pressed': String(t.done), onclick: () => toggleDone(t.id) }, t.done ? icon('check') : null),
      h('button', { class: 'task-body', onclick: selecting ? pick : () => app.openTaskDialog(t) },
        h('span', { class: 'task-title' }, t.title),
        t.next && !t.done ? h('span', { class: 'task-next' }, '继续：' + t.next) : null,
        h('span', { class: 'task-meta' },
          sp ? h('span', { class: 'dot', style: 'background:' + sp.color }) : null,
          sp && !ui.space ? h('span', { class: 'task-space' }, sp.name + ' ·') : null,
          h('span', { class: overdue ? 'overdue' : '' }, overdue ? '已过期 · ' + whenLabel(t) : whenLabel(t)),
          h('span', {}, '· ' + minutesLabel(t.minutes)),
          t.repeatId ? h('span', { class: 'task-repeat', title: '重复任务：' + C.repeatLabel((app.state.repeats.find((r) => r.id === t.repeatId) || {}).rule) }, icon('repeat')) : null,
          t.note ? h('span', { class: 'task-repeat', title: '备注：' + t.note.slice(0, 200) }, icon('note')) : null,
          t.steps ? h('span', {}, '· ' + stepsDone + '/' + t.steps.length + ' 段') : null),
        t.tags ? h('span', { class: 'task-tags' }, tagList(t.tags)) : null),
      !selecting && !t.done ? h('button', { class: 'play move' + (menuOpen ? ' on' : ''), 'aria-label': '改日期：' + t.title, 'aria-expanded': String(menuOpen), title: '改到哪一天', onclick: () => { rowMenu = menuOpen ? null : t.id; app.render(); } }, icon('cal')) : null,
      !selecting && !t.done && !app.state.timer ? h('button', { class: 'play', 'aria-label': '开始计时：' + t.title, title: '开始计时', onclick: () => app.beginTimer(t.id) }, icon('play')) : null);
    fill(row, t.id, t.done ? 1 : t.steps ? stepsDone / t.steps.length : 0, sp && sp.color);
    const next = t.steps && t.steps.length >= 2 ? t.steps.find((x) => !x.done) : null;
    const base = !t.steps || t.steps.length < 2 ? row : h('div', { class: 'with-tray' }, row,
      tray('task:' + t.id, next ? '下一段：' + next.title + ' · ' + next.minutes + ' 分' : '全部 ' + t.steps.length + ' 段已完成', stepLines(t.steps)));
    if (!menuOpen) return base;
    return h('div', { class: 'task-wrap' }, base, h('div', { class: 'task-move', role: 'group', 'aria-label': '把「' + t.title + '」改到' },
      h('small', {}, '改到'), whenChoices().map(([label, target]) => h('button', { class: 'cat-chip', disabled: (target.date || null) === (t.date || null) && !t.week, onclick: () => { rowMenu = null; moveTasks([t.id], target, label); } }, label))));
  }
  const listRow = (t) => taskRow(t, { list: true });
  function habitRow(habit) {
    const t = today();
    const count = C.habitWeekCount(habit, t);
    const done = !!habit.log[t];
    const row = h('div', { class: 'habit' },
      h('button', {
        class: 'check round' + (done ? ' on' : ''), 'aria-label': '今天' + (done ? '已完成' : '未完成') + '：' + habit.title, 'aria-pressed': String(done),
        onclick: () => change((s) => { const x = s.habits.find((y) => y.id === habit.id); if (x.log[t]) delete x.log[t]; else x.log[t] = true; }),
      }, done ? icon('check') : null),
      h('button', { class: 'task-body', onclick: () => app.openHabitDialog(habit) },
        h('span', { class: 'task-title' }, habit.title),
        h('span', { class: 'task-meta' }, '本周 ' + count + ' / ' + habit.perWeek)));
    return fill(row, habit.id, count / habit.perWeek, (space(habit.spaceId) || {}).color);
  }
  function goalCard(goal, startOpen = false) {
    const tasks = app.state.tasks.filter((t) => t.goalId === goal.id);
    const done = tasks.filter((t) => t.done).length;
    const stages = goal.milestones.map((m, index) => {
      const mine = tasks.filter((t) => t.milestone === index);
      return { title: m.title, done: mine.filter((t) => t.done).length, total: mine.length };
    });
    const current = stages.find((m) => m.total === 0 || m.done < m.total);
    const card = h('div', { class: 'goal' },
      h('div', { class: 'goal-head' },
        h('strong', {}, goal.title),
        h('button', { class: 'icon-btn small', 'aria-label': '删除目标', title: '删除目标', onclick: () => {
          undoable('目标已删除，它的任务保留着', () => commit(C.normalize({ ...C.clone(app.state), goals: app.state.goals.filter((g) => g.id !== goal.id) })));
        } }, icon('trash'))),
      h('span', { class: 'task-meta' }, (goal.deadline ? '截止 ' + plainDate(goal.deadline) + ' · ' : '') + done + ' / ' + tasks.length + ' 项完成'));
    fill(card, goal.id, tasks.length ? done / tasks.length : 0, (space(goal.spaceId) || {}).color);
    return h('div', { class: 'with-tray' }, card,
      tray('goal:' + goal.id, current ? '现在：' + current.title + ' · ' + current.done + '/' + current.total : '全部阶段已完成',
        h('ol', { class: 'milestones' }, stages.map((m) => h('li', { class: m.total > 0 && m.done === m.total ? 'done' : '' }, h('span', {}, m.title), h('span', { class: 'sub' }, m.done + '/' + m.total)))), startOpen));
  }

  /* Today's key numbers, shown in the capsule and the pull-down panel. */
  function todayNumbers(inSpace) {
    const t = today();
    const week = C.weekStart(t);
    const dated = app.state.tasks.filter((x) => inSpace(x) && x.date === t);
    const sessions = app.state.sessions.filter((x) => inSpace(x));
    const minutes = (list) => list.reduce((n, x) => n + x.actual, 0);
    const habits = app.state.habits.filter(inSpace);
    const budget = ui.space ? null : C.planningPreferences(app.state.settings.prefs).dailyFocusMinutes; // future planning leaves the chosen amount of breathing room
    const planned = dated.reduce((a, x) => a + x.minutes, 0);
    return {
      planned, budget, over: budget && planned > budget ? planned - budget : 0,
      done: app.state.tasks.filter((x) => inSpace(x) && x.done && x.doneAt && C.todayISO(new Date(x.doneAt)) === t).length,
      focus: minutes(sessions.filter((x) => x.date === t)),
      rate: dated.length ? Math.round((dated.filter((x) => x.done).length / dated.length) * 100) : null,
      left: app.state.tasks.filter((x) => inSpace(x) && !x.done && x.date && x.date <= t),
      weekFocus: minutes(sessions.filter((x) => x.date >= week)),
      habitsDone: habits.filter((x) => x.log[t]).length, habits: habits.length,
      overdue: app.state.tasks.filter((x) => inSpace(x) && !x.done && x.date && x.date < t).length,
    };
  }
  /* The capsule opens into a panel by clicking it or by pulling it down; the list below is pushed down and dimmed. */
  function summary(n) {
    const short = (m) => (m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm');
    const cell = (value, label) => h('div', { class: 'sum-cell' }, h('strong', {}, value), h('span', { class: 'sub' }, label));
    const capsule = h('button', { class: 'capsule', 'aria-expanded': String(app.summaryOpen), title: '点一下或往下拉，展开今天的统计' },
      h('span', {}, icon('check'), n.done + ' 完成'), h('span', {}, icon('brain'), short(n.focus)), n.over ? h('span', { class: 'over' }, '超出 ' + short(n.over)) : h('span', {}, n.rate === null ? '今天无安排' : n.rate + '%'));
    const panel = h('div', { class: 'sum-panel' }, h('div', { class: 'sum-grid' },
      cell(String(n.left.length), '今天还剩（项）'), cell(minutesLabel(n.left.reduce((a, x) => a + x.minutes, 0)), '还需要的时间'),
      cell(minutesLabel(n.weekFocus), '本周专注'), cell(n.habits ? n.habitsDone + ' / ' + n.habits : '—', '今天的习惯'),
      cell(String(n.overdue), '已过期（项）'), cell(minutesLabel(n.planned) + (n.budget ? ' / ' + minutesLabel(n.budget) : ''), n.over ? '今天已安排，超出建议专注上限 ' + minutesLabel(n.over) : n.budget ? '今天已安排 / 建议专注上限' : '今天已安排')));
    const box = h('div', { class: 'summary' + (app.summaryOpen ? ' open' : ''), style: '--open:' + (app.summaryOpen ? 1 : 0) }, capsule, panel);
    const set = (value, dragging) => {
      box.style.setProperty('--open', String(value));
      box.classList.toggle('dragging', !!dragging);
      box.parentElement.style.setProperty('--dim', String(value));
    };
    const settle = (value) => {
      app.summaryOpen = value;
      box.classList.toggle('open', value);
      capsule.setAttribute('aria-expanded', String(value));
      set(value ? 1 : 0, false);
    };
    const drag = (e) => {
      if (e.button) return;
      const startY = e.clientY;
      const from = app.summaryOpen ? 1 : 0;
      const height = panel.firstElementChild.offsetHeight || 1;
      let moved = false;
      let value = from;
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const dy = ev.clientY - startY;
        if (Math.abs(dy) > 4) moved = true;
        value = Math.max(0, Math.min(1, from + dy / height));
        if (moved) set(value, true);
      };
      const stop = () => {
        target.removeEventListener('pointermove', move);
        settle(moved ? value > 0.4 : !app.summaryOpen);
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', stop, { once: true });
      target.addEventListener('pointercancel', stop, { once: true });
    };
    requestAnimationFrame(() => box.style.setProperty('--h', panel.firstElementChild.offsetHeight + 'px'));
    capsule.addEventListener('pointerdown', drag);
    panel.addEventListener('pointerdown', drag);
    capsule.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); settle(!app.summaryOpen); } });
    return box;
  }

  /* A habit with the whole week visible: any day up to today can be ticked. */
  function habitWeekRow(habit) {
    const t = today();
    const start = C.weekStart(t);
    const count = C.habitWeekCount(habit, t);
    const row = h('div', { class: 'habit week' },
      h('button', { class: 'task-body', onclick: () => app.openHabitDialog(habit) },
        h('span', { class: 'task-title' }, habit.title),
        h('span', { class: 'task-meta' }, '本周 ' + count + ' / ' + habit.perWeek)),
      h('div', { class: 'week-cells' }, Array.from({ length: 7 }, (_, i) => {
        const d = C.addDays(start, i);
        const on = !!habit.log[d];
        return h('button', {
          class: 'day-cell' + (on ? ' on' : '') + (d === t ? ' today' : ''), disabled: d > t, 'aria-pressed': String(on),
          'aria-label': habit.title + '，周' + '一二三四五六日'[i] + (on ? '，已完成' : '，未完成'), title: plainDate(d),
          onclick: () => change((s) => { const x = s.habits.find((y) => y.id === habit.id); if (x.log[d]) delete x.log[d]; else x.log[d] = true; }),
        }, '一二三四五六日'[i]);
      })));
    return fill(row, habit.id, count / habit.perWeek, (space(habit.spaceId) || {}).color);
  }
  /* A measurement: latest value, change since the first entry, a small trend line, and a box to log today's number. */
  function metricCard(metric) {
    const entries = metric.entries;
    const latest = entries[entries.length - 1];
    const unit = metric.unit ? ' ' + metric.unit : '';
    const delta = entries.length > 1 ? Math.round((latest.value - entries[0].value) * 100) / 100 : null;
    const input = h('input', { class: 'metric-input', type: 'number', step: 'any', inputMode: 'decimal', placeholder: '今天的' + metric.name, 'aria-label': '记录今天的' + metric.name,
      onkeydown: (e) => { if (e.key === 'Enter') log(); } });
    const log = () => {
      const value = Number(input.value);
      if (input.value.trim() === '' || !Number.isFinite(value)) return toast('请输入一个数字');
      change((s) => C.logMetric(s, { name: metric.name, value: Math.round(value * 100) / 100, spaceId: metric.spaceId, date: null }, Date.now()));
    };
    let line = null;
    if (entries.length > 1) {
      const values = entries.slice(-30).map((e) => e.value);
      const low = Math.min(...values);
      const span = Math.max(...values) - low || 1;
      const points = values.map((v, i) => ((i / (values.length - 1)) * 116 + 2).toFixed(1) + ',' + (26 - ((v - low) / span) * 24).toFixed(1)).join(' ');
      line = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      line.setAttribute('viewBox', '0 0 120 28');
      line.setAttribute('class', 'spark');
      line.setAttribute('role', 'img');
      line.setAttribute('aria-label', metric.name + '最近 ' + values.length + ' 次记录的变化');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      path.setAttribute('points', points);
      line.append(path);
    }
    return h('div', { class: 'metric' },
      h('div', { class: 'metric-head' },
        h('div', {}, h('span', { class: 'task-meta' }, metric.name + (latest ? ' · ' + dateLabel(latest.date) : '')),
          h('strong', { class: 'metric-value' }, latest ? latest.value + unit : '还没有记录')),
        line,
        h('button', { class: 'icon-btn small', 'aria-label': '删除记录项 ' + metric.name, title: '删除这个记录项', onclick: () => {
          undoable('「' + metric.name + '」和 ' + entries.length + ' 条记录已删除', () => change((s) => { s.metrics = s.metrics.filter((m) => m.id !== metric.id); }));
        } }, icon('trash'))),
      delta !== null ? h('span', { class: 'sub' }, '从 ' + plainDate(entries[0].date) + ' 的 ' + entries[0].value + unit + ' 到现在：' + (delta > 0 ? '+' : '') + delta + unit + '，共 ' + entries.length + ' 次记录') : null,
      h('div', { class: 'row tight' }, input, h('button', { class: 'btn outline slim', onclick: log }, '记录')));
  }
  function openMetricDialog() {
    const form = app.openDialog('新记录项', [
      app.field('记录什么（例如体重、睡眠）', h('input', { name: 'name', maxLength: 30, required: true })),
      app.field('单位（可以不填）', h('input', { name: 'unit', maxLength: 10, placeholder: 'kg、小时…' })),
    ], [
      h('span', { class: 'grow' }), app.cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        const name = form.name.value.trim();
        if (!name) return toast('请填写名称');
        if (app.state.metrics.some((m) => m.name === name && (m.spaceId || null) === ui.space)) return toast('已经有同名的记录项');
        if (change((s) => s.metrics.push({ id: C.uid('k'), name, unit: form.unit.value.trim(), spaceId: ui.space, entries: [] }))) app.closeDialog();
      } }, '保存'),
    ]);
    form.name.focus();
  }

  /* What each kind of space shows, and in which order. "all" is the overview across spaces. */
  const TABS = {
    all: [['today', '今天'], ['week', '本周'], ['later', '之后'], ['goals', '目标'], ['cards', '卡片'], ['done', '完成']],
    study: [['today', '今天'], ['week', '本周'], ['later', '之后'], ['cards', '卡片'], ['goals', '目标'], ['done', '完成']],
    project: [['goals', '目标'], ['today', '今天'], ['week', '本周'], ['later', '之后'], ['done', '完成']],
    habit: [['checkin', '打卡'], ['today', '任务'], ['goals', '目标']],
    life: [['todo', '待办'], ['done', '已完成']],
  };
  function renderList() {
    const current = space(ui.space);
    const type = current ? current.type : 'all';
    const tabs = TABS[type];
    const tab = tabs.some(([key]) => key === ui.tabs[type]) ? ui.tabs[type] : tabs[0][0];
    const inSpace = (x) => !ui.space || x.spaceId === ui.space;
    const habits = app.state.habits.filter(inSpace);
    const goals = app.state.goals.filter(inSpace);
    const metrics = app.state.metrics.filter((m) => (m.spaceId || null) === ui.space);
    const button = (cls, label, onclick) => h('button', { class: 'btn ' + cls, onclick }, icon('plus'), label);
    const emptyText = { today: '今天还没有安排。告诉助手你想做什么，或者拖一份课件进来。', week: '本周后面几天还没有安排。', later: '没有以后的任务或未定日期的任务。', todo: '没有待办的事。在上面写一件，按回车就加进来。', done: '还没有完成的事。' };
    let body;
    const query = ui.search.trim().toLowerCase();
    let shownTasks = []; // what the multi-select bar can act on
    if (query) {
      const tagQuery = query.replace(/^[#＃]/, '');
      const found = app.state.tasks.filter((x) => inSpace(x) && inTag(x) && (x.title.toLowerCase().includes(query) || (x.note || '').toLowerCase().includes(query) || (x.tags || []).some((tag) => tag.toLowerCase().includes(tagQuery)))).sort(byWhen).slice(0, 80);
      shownTasks = found;
      body = [h('h3', { class: 'group-title' }, '搜索到 ' + found.length + ' 项' + (current ? '（只在这个分区里）' : '')), found.length ? found.map(listRow) : h('p', { class: 'empty' }, '没有标题里包含「' + ui.search.trim() + '」的任务。')];
    } else if (tab === 'goals') {
      body = goals.length ? goals.map((g) => goalCard(g, type === 'project'))
        : h('p', { class: 'empty' }, type === 'project' ? '这个项目还没有目标。在聊天里说说这个项目要做成什么、什么时候要，助手会拆成阶段和任务。' : '还没有目标。在聊天里说「我想在 12 月底前学完单片机」，助手会拆成每周和每天的任务。');
    } else if (tab === 'cards') {
      body = app.cardsBody();
    } else if (tab === 'checkin') {
      body = [
        h('h3', { class: 'group-title' }, '本周打卡'),
        habits.length ? habits.map(habitWeekRow) : h('p', { class: 'empty' }, '还没有习惯。点下面的「新习惯」，或者在聊天里说「我想每周运动三次」。'),
        h('h3', { class: 'group-title' }, '数字记录'),
        metrics.length ? metrics.map(metricCard) : h('p', { class: 'empty' }, '体重、睡眠这类数字可以记在这里，看它怎么变化。点下面的「新记录项」，或者在聊天里说「今天体重 72 公斤」。'),
      ];
    } else {
      const tasks = visibleTasks(tab);
      shownTasks = tasks;
      const quick = tab === 'todo' ? h('input', { class: 'quick-add', placeholder: '写一件要办的事，按回车', maxLength: 150, 'aria-label': '添加待办',
        onkeydown: (e) => {
          if (e.key !== 'Enter' || e.isComposing || !e.target.value.trim()) return;
          const title = e.target.value.trim();
          change((s) => s.tasks.push({ id: C.uid('t'), title, date: null, minutes: C.planningPreferences(s.settings.prefs).segment, spaceId: ui.space, done: false, doneAt: null, createdAt: Date.now(), origin: 'user' }));
          const again = $('.quick-add');
          if (again) again.focus();
        } }) : null;
      body = [tab === 'today' && !ui.space ? app.timetable.daily(today()) : null, quick, tasks.length ? tasks.map(listRow) : h('p', { class: 'empty' }, emptyText[tab]),
        tab === 'today' && type !== 'habit' && habits.length ? [h('h3', { class: 'group-title' }, '习惯'), ...habits.map(habitRow)] : null];
    }
    const foot = tab === 'cards' && !query ? [button('outline', '新卡片', () => app.openCardDialog(null))] : type === 'habit' ? [button('outline', '新习惯', () => app.openHabitDialog(null)), button('ghost', '新记录项', openMetricDialog)]
      : type === 'life' ? [button('outline', '新建任务', () => app.openComposer('task'))]
        : type === 'project' ? [button('outline', '新建任务', () => app.openComposer('task'))]
          : [button('outline', '新建任务', () => app.openComposer('task')), button('ghost', '新习惯', () => app.openHabitDialog(null))];
    $('#list').style.setProperty('--dim', app.summaryOpen ? '1' : '0');
    replaceContent($('#list'),
      h('header', { class: 'list-head' },
        h('h2', {}, current ? current.name : '全部安排'),
        current ? null : h('button', { class: 'text-btn', title: '回到工作台', onclick: () => { ui.mode = 'home'; app.render(); } }, '‹ 工作台'),
        current ? h('button', { class: 'icon-btn', 'aria-label': '编辑分区', title: '编辑分区', onclick: () => app.openSpaceDialog(current) }, icon('gear')) : null),
      summary(todayNumbers(inSpace)),
      h('label', { class: 'list-search' }, icon('search'), h('input', { type: 'search', value: ui.search, placeholder: '搜索任务或 #标签（包括已完成的）', 'aria-label': '搜索任务', maxLength: 60,
        // The list is rebuilt on every keystroke, so focus is put back; an input method's unfinished text is left alone.
        oninput: (e) => { if (e.isComposing) return; app.searchFor(e.target.value); }, oncompositionend: (e) => app.searchFor(e.target.value) })),
      query ? '' : app.upNext(current),
      tagChips(inSpace),
      query ? '' : h('div', { class: 'segmented', role: 'tablist' }, tabs.map(([key, label]) =>
        h('button', { role: 'tab', 'aria-selected': String(tab === key), class: tab === key ? 'on' : '', onclick: () => { ui.tabs[type] = key; app.render(); } }, label))),
      h('div', { class: 'list-scroll' }, body),
      ui.selecting && shownTasks.length ? batchBar(shownTasks.map((x) => x.id))
        : h('div', { class: 'list-foot' }, foot, shownTasks.length > 1 ? h('button', { class: 'btn ghost', title: '选中几项一起改日期、加标签、完成或删除', onclick: () => { ui.selecting = true; ui.selected.clear(); rowMenu = null; app.render(); } }, '多选') : null));
    if (ui.selecting && !shownTasks.length) endSelecting();
  }
})(window.TPlanApp);
