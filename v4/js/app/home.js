/* T计划 v4 界面 · home：工作台：便当格卡片。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, T, beginTimer, byWhen, cancelButton, change, clock, closeDialog, commit, dateLabel,
    finishCurrentStep, h, habitRow, icon, minutesLabel, modelName, money, nextClass, openComposer,
    openDateDialog, openDialog, openSessionDialog, openSettings, openSpaceDialog, openTaskDialog, plainDate,
    preferredStarters, replaceContent, send, shortTime, space, startReview, stopTimerNow, streaks, studio,
    taskRow, tick, timetable, today, todayNumbers, ui, undoable } = app;
  Object.assign(app, { closeBento, openBento, refreshBento, renderHome });
  /* The workbench tiles can be hidden and reordered; the hero always stays first. */
  const HOME_TILES = [['focus', '今天已记录'], ['tasks', '今天的事'], ['countdown', '倒计时'], ['route', '今天的路线'], ['free', '今天的空闲'], ['habits', '习惯开关', '有习惯时才出现'], ['week', '本周已记录'], ['streak', '连续记录'], ['assistant', '规划助手'], ['money', '余额'], ['remind', '提醒开关'], ['goals', '目标进度', '有目标时才出现'], ['cards', '复习卡片', '有卡片时才出现'], ['spaces', '分区']];
  function homeOrder() {
    const known = HOME_TILES.map(([key]) => key);
    const saved = app.state.settings.prefs.homeOrder.filter((key, i, all) => known.includes(key) && all.indexOf(key) === i);
    return [...saved, ...known.filter((key) => !saved.includes(key))];
  }
  function openHomeDialog() {
    const order = homeOrder(), hidden = app.state.settings.prefs.homeHidden;
    const save = (mutate) => { if (change((s) => mutate(s.settings.prefs))) openHomeDialog(); };
    const swap = (i, j) => save((p) => { const next = [...order]; [next[i], next[j]] = [next[j], next[i]]; p.homeOrder = next; });
    const rows = order.map((key, i) => {
      const [, name, note] = HOME_TILES.find(([k]) => k === key);
      const shown = !hidden.includes(key);
      return h('div', { class: 'homec-row' + (shown ? '' : ' off') },
        h('label', {}, h('input', { type: 'checkbox', checked: shown, onchange: () => save((p) => { p.homeHidden = shown ? [...hidden, key] : hidden.filter((x) => x !== key); p.homeOrder = order; }) }), h('span', {}, name), note ? h('small', {}, note) : null),
        h('button', { type: 'button', class: 'mini', 'aria-label': '把「' + name + '」上移', title: '上移', disabled: i === 0, onclick: () => swap(i, i - 1) }, icon('up')),
        h('button', { type: 'button', class: 'mini down', 'aria-label': '把「' + name + '」下移', title: '下移', disabled: i === order.length - 1, onclick: () => swap(i, i + 1) }, icon('up')));
    });
    openDialog('自定义工作台', [
      h('p', { class: 'sub' }, '去掉勾选的卡片不显示；越靠上的排得越靠前。最上面的大卡固定在第一格。改动立即生效。'),
      h('div', { class: 'homec-list' }, rows),
    ], [
      h('button', { type: 'button', class: 'btn ghost', disabled: !hidden.length && !app.state.settings.prefs.homeOrder.length, onclick: () => save((p) => { p.homeHidden = []; p.homeOrder = []; }) }, '恢复默认'),
      h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark', onclick: closeDialog }, '好')]);
  }
  /* Late tasks are spread over the coming days instead of all landing on today. The plan is shown first. */
  function openSpreadDialog() {
    const t = today();
    const late = app.state.tasks.filter((x) => !x.done && x.date && x.date < t);
    const repeating = late.filter((x) => x.repeatId);
    const ids = late.filter((x) => !x.repeatId).map((x) => x.id);
    const daily = C.planningPreferences(app.state.settings.prefs).dailyFocusMinutes;
    const now = new Date();
    const free = C.freeSlots(app.state, t, { now: now.getHours() * 60 + now.getMinutes() }).free;
    const plan = C.spreadTasks(app.state, ids, t, { daily: daily || 120, todayFree: free });
    const rows = plan.moves.map((m) => h('li', { class: 'spread-row' + (m.over ? ' over' : '') },
      h('span', { class: 'spread-title' }, m.title, h('small', {}, minutesLabel(m.minutes) + ' · 原定 ' + plainDate(m.from) + (m.deadlineIn !== null ? ' · 所在分区 ' + m.deadlineIn + ' 天后有考试或截止，先排' : ''))),
      h('span', { class: 'spread-to' }, '→ ' + dateLabel(m.to)),
      m.over ? h('small', { class: 'cp-error' }, m.deadlineIn !== null && m.deadlineIn < 14 ? '考试或截止之前哪天都放不下，先放在它之前最空的一天，会超出这天可安排的时间' : '哪天都放不下，放在了最空的一天，会超出这天可安排的时间') : null));
    const days = plan.days.map((d) => h('span', { class: 'cp-pill' + (d.planned + d.added > d.daily ? ' over' : '') }, h('small', {}, dateLabel(d.date)), minutesLabel(d.planned + d.added) + ' / ' + minutesLabel(d.daily)));
    openDialog('重新安排过期的任务', [
      h('p', { class: 'sub' }, '每件事排到接下来两周里最早还有空的一天。每天按可安排 ' + minutesLabel(daily || 120) + ' 算' + (daily ? '' : '（还没设置，先按 2 小时，可以在设置里改）') + '，减去那天已经安排的；今天只算剩下的空闲时间（' + minutesLabel(free) + '）。所在分区快要考试或截止的先排。'),
      ids.length ? h('ol', { class: 'spread-list' }, rows) : h('p', { class: 'empty' }, '没有需要重新安排的任务。'),
      days.length ? h('div', { class: 'spread-days' }, h('small', {}, '排完以后这几天的计划时间 / 可安排时间'), h('div', { class: 'cp-pills' }, days)) : null,
      repeating.length ? h('p', { class: 'sub' }, '另有 ' + repeating.length + ' 个过期的是重复任务，不参与重排：下一次到来时，没开始做的会自动清掉。') : null,
      h('p', { class: 'sub' }, '移动后原来定的开始时间会去掉，免得和新一天的课冲突。'),
    ], [
      h('button', { type: 'button', class: 'btn ghost', disabled: !ids.length, title: '和以前一样，全部放到今天', onclick: () => {
        if (undoable(ids.length + ' 项已改到今天', () => change((s) => { for (const x of s.tasks) if (ids.includes(x.id)) { x.date = t; delete x.time; } }))) closeDialog();
      } }, '全部放到今天'),
      h('span', { class: 'grow' }), cancelButton(),
      h('button', { class: 'btn dark', disabled: !ids.length, onclick: () => { if (undoable(ids.length + ' 项已重新安排', () => commit(C.applySpread(app.state, plan.moves)))) closeDialog(); } }, '按这个安排'),
    ]);
  }

  /* ---------- the workbench: one page that answers "what now, what today, how is the week going" ----------
     Everything here is read from the same data as the other pages; nothing is stored for it. */
  function renderHome() {
    if (window.TPlanWorkspace.appearance(app.state).homeView === 'studio') {
      const old=$('.studio-page'), scroll=old?.scrollTop||0, draft=$('.studio-composer textarea')?.value||'';
      replaceContent($('#main'), studio.renderStudio()); $('.studio-page').scrollTop=scroll; $('.studio-composer textarea').value=draft; tick(); return;
    }
    const t = today();
    const now = new Date();
    const clockNow = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    const monday = C.weekStart(t);
    const all = () => true;
    const old = $('.home-scroll');
    const scrollAt = old ? old.scrollTop : 0;
    const typing = old ? old.querySelector('.home-ask input') : null;
    const kept = typing ? typing.value : '';
    const open = (mode, spaceId) => { ui.mode = mode; if (spaceId !== undefined) ui.space = spaceId; app.render(); };
    const ask = (text) => { ui.mode = 'planner'; ui.space = null; app.render(); send(text); };
    const card = (title, action, ...body) => h('section', { class: 'home-card' }, h('header', {}, h('h3', {}, title), action || null), body);
    const link = (label, onclick) => h('button', { class: 'text-btn', onclick }, label);

    // --- now: the running timer, or the one thing to start
    const view = C.timerView(app.state, Date.now());
    const lesson = nextClass(null);
    const todays = app.state.tasks.filter((x) => !x.done && x.date && x.date <= t);
    const overdue = todays.filter((x) => x.date < t);
    const pick = todays.filter((x) => x.date === t && x.time && x.time >= clockNow).sort((a, b) => a.time.localeCompare(b.time))[0]
      || todays.filter((x) => x.next).sort(byWhen)[0] || [...todays].sort((a, b) => Number(b.date === t) - Number(a.date === t) || byWhen(a, b))[0] || null;
    const lessonLine = lesson ? h('button', { class: 'home-lesson', onclick: () => timetable.details(lesson) },
      h('b', { class: lesson.running ? 'live' : '' }, lesson.running ? '正在上课' : lesson.date === t ? '下一节课 ' + lesson.startTime : '下一节课 ' + dateLabel(lesson.date).split(' ')[0] + ' ' + lesson.startTime),
      ' ' + lesson.title + (lesson.room ? ' · ' + lesson.room : '') + (lesson.running ? ' · 到 ' + lesson.endTime : '')) : null;
    const hero = view ? h('section', { class: 'home-hero timing' },
      h('div', { class: 'home-hero-main' }, h('span', { class: 'sub' }, (view.running ? '正在计时' : '已暂停') + ' · 第 ' + (view.index + 1) + '/' + view.total + ' 段'),
        h('strong', {}, view.task.title), view.step.title !== view.task.title ? h('span', {}, view.step.title) : null,
        view.task.next ? h('span', { class: 'sub' }, '上次停在：' + view.task.next) : null, lessonLine),
      h('div', { class: 'home-clock clock-mirror' }, clock(view.remainingMs)),
      h('div', { class: 'home-hero-actions' },
        view.running ? h('button', { class: 'btn outline slim', onclick: () => commit(C.pauseTimer(app.state, Date.now())) }, icon('pause'), '暂停') : h('button', { class: 'btn outline slim', onclick: () => commit(C.resumeTimer(app.state, Date.now())) }, icon('play'), '继续'),
        h('button', { class: 'btn dark', onclick: finishCurrentStep }, icon('check'), view.index === view.total - 1 ? '完成' : '下一段'),
        h('button', { class: 'btn ghost', onclick: stopTimerNow }, '结束')))
      : h('section', { class: 'home-hero' },
        h('div', { class: 'home-hero-main' }, h('span', { class: 'sub' }, pick ? (pick.date < t ? '有一件过期的事' : pick.time ? '接下来 ' + pick.time : '现在可以做') : '今天没有待办'),
          pick ? h('button', { class: 'home-pick', title: '打开任务', onclick: () => openTaskDialog(pick) }, pick.title) : h('strong', {}, '想推进点什么？'),
          pick ? h('span', { class: 'sub' }, minutesLabel(pick.minutes) + (pick.steps ? ' · ' + pick.steps.filter((x) => x.done).length + '/' + pick.steps.length + ' 段' : '') + (space(pick.spaceId) ? ' · ' + space(pick.spaceId).name : '')) : h('span', { class: 'sub' }, '在下面写一件事，或者让助手帮你安排。'),
          pick && pick.next ? h('span', { class: 'home-next' }, '从这里继续：' + pick.next) : null, lessonLine),
        h('div', { class: 'home-hero-actions' },
          pick ? h('button', { class: 'btn dark', onclick: () => beginTimer(pick.id) }, icon('play'), '开始计时') : h('button', { class: 'btn dark', onclick: () => ask('帮我规划今天') }, '让助手规划今天'),
          overdue.length ? h('button', { class: 'btn outline slim', title: '把过期没做完的任务分到接下来几天', onclick: openSpreadDialog }, icon('spread'), overdue.length + ' 项过期 → 重新安排') : null));

    // --- today
    const n = todayNumbers(all);
    const todayTasks = app.state.tasks.filter((x) => x.date && (x.date === t || (x.date < t && !x.done))).sort(byWhen);
    const budget = C.planningPreferences(app.state.settings.prefs).dailyFocusMinutes;
    const bar = (value, total, cls) => h('div', { class: 'home-bar ' + (cls || '') }, h('i', { style: 'width:' + Math.min(100, total ? (value / total) * 100 : 0).toFixed(1) + '%' }));
    const quick = h('input', { class: 'quick-add', placeholder: '加一件今天要做的事，按回车', maxLength: 150, 'aria-label': '添加今天的任务', onkeydown: (e) => {
      if (e.key !== 'Enter' || e.isComposing || !e.target.value.trim()) return;
      const title = e.target.value.trim();
      if (change((s) => s.tasks.push({ id: C.uid('t'), title, date: t, minutes: C.planningPreferences(s.settings.prefs).segment, spaceId: null, done: false, doneAt: null, createdAt: Date.now(), origin: 'user' }))) { const again = $('.home-today .quick-add'); if (again) again.focus(); }
    } });
    const todayCard = h('section', { class: 'home-card home-today' },
      h('header', {}, h('h3', {}, '今天 · ' + plainDate(t) + ' 周' + '日一二三四五六'[now.getDay()]), link('全部任务 ›', () => open('planner', null))),
      h('div', { class: 'home-figures' },
        h('div', {}, h('strong', {}, n.done + ' / ' + todayTasks.length), h('small', {}, '完成 / 今天的事')),
        h('div', {}, h('strong', {}, minutesLabel(n.focus)), h('small', {}, '今天已记录')),
        h('div', { class: n.over ? 'over' : '' }, h('strong', {}, minutesLabel(n.planned) + (budget ? ' / ' + minutesLabel(budget) : '')), h('small', {}, n.over ? '已安排，超出 ' + minutesLabel(n.over) : budget ? '已安排 / 建议专注上限' : '已安排'), budget ? bar(n.planned, budget, n.over ? 'over' : '') : null)),
      timetable.todayClasses(), todayTasks.length ? todayTasks.map(taskRow) : h('p', { class: 'empty' }, '今天还没有任务。'), quick);

    // --- the week
    const week = C.weekSummary(app.state, monday);
    const days = Array.from({ length: 7 }, (_, i) => C.addDays(monday, i));
    const perDay = days.map((d) => ({ d, planned: app.state.tasks.filter((x) => x.date === d).reduce((a, x) => a + x.minutes, 0), recorded: app.state.sessions.filter((x) => x.date === d).reduce((a, x) => a + x.actual, 0) }));
    const top = Math.max(60, ...perDay.map((x) => Math.max(x.planned, x.recorded)));
    const weekCard = card('本周', link('本周安排 ›', () => open('week')),
      week.focus ? h('ul', { class: 'home-focus' }, week.focus.split('\n').filter((x) => x.trim()).slice(0, 3).map((x) => h('li', {}, x))) : h('button', { class: 'home-hint', onclick: () => open('week') }, '还没有写这一周的重点，去写 1–3 件'),
      h('div', { class: 'home-week', role: 'img', 'aria-label': '本周每天的计划和已记录时长' }, perDay.map((x, i) => h('div', { class: 'home-day' + (x.d === t ? ' today' : ''), title: plainDate(x.d) + '：计划 ' + minutesLabel(x.planned) + '，已记录 ' + minutesLabel(x.recorded) },
        h('div', { class: 'home-day-bars' }, h('i', { class: 'plan', style: 'height:' + ((x.planned / top) * 100).toFixed(1) + '%' }), h('i', { class: 'done', style: 'height:' + ((x.recorded / top) * 100).toFixed(1) + '%' })),
        h('small', {}, '一二三四五六日'[i])))),
      h('p', { class: 'sub' }, '浅色是计划，深色是已记录。本周计划 ' + minutesLabel(week.planned) + (week.capacity != null ? ' / 可投入 ' + minutesLabel(week.capacity) : '') + '，已记录 ' + minutesLabel(week.recorded) + (week.unscheduled ? '，其中 ' + minutesLabel(week.unscheduled) + ' 还没定哪天' : '') + '。'),
      week.over ? h('p', { class: 'home-warn' }, '计划比可投入多 ' + minutesLabel(week.over) + '，考虑挪走或删减一些。') : null);

    // --- countdowns and cards
    const dates = C.upcomingDates(app.state, t).slice(0, 4);
    const datesCard = card('倒计时', link('+ 考试 / 截止日期', () => openComposer('date')),
      dates.length ? dates.map((d) => h('button', { class: 'next-row', onclick: () => { if (d.kind === 'goal') { ui.tabs.all = 'goals'; open('planner', null); } else openDateDialog(app.state.dates.find((x) => x.id === d.id)); } },
        h('b', { class: d.daysLeft <= 7 ? 'soon' : '' }, d.daysLeft === 0 ? '今天' : String(d.daysLeft), d.daysLeft === 0 ? null : h('small', {}, ' 天')),
        h('span', { class: 'next-text' }, d.title, h('small', {}, plainDate(d.date) + (d.time ? ' ' + d.time : '') + (d.place ? ' · ' + d.place : '') + (d.kind === 'goal' ? ' · 目标期限' : '') + (space(d.spaceId) ? ' · ' + space(d.spaceId).name : '')))))
        : h('p', { class: 'empty' }, '记下考试、报名或作业的截止日期，这里会倒数。'));
    const cards = C.cardStats(app.state, t);
    const cardsCard = cards.total ? card('复习卡片', link('全部卡片 ›', () => { ui.tabs.all = 'cards'; open('planner', null); }),
      h('div', { class: 'home-figures' },
        h('div', { class: cards.dueToday ? 'accent' : '' }, h('strong', {}, String(cards.dueToday)), h('small', {}, '今天到期')),
        h('div', {}, h('strong', {}, String(cards.total)), h('small', {}, '共有卡片')),
        h('div', {}, h('strong', {}, cards.recentAnswers ? cards.recentRemembered + ' / ' + cards.recentAnswers : '—'), h('small', {}, '近 14 天记住 / 回答'))),
      cards.dueToday ? h('button', { class: 'btn dark', onclick: () => { ui.space = null; startReview(); } }, '开始复习 ' + cards.dueToday + ' 张') : h('p', { class: 'sub' }, '今天没有到期的卡片。')) : null;

    // --- money at a glance
    const ms = C.moneySummary(app.state, t);
    const moneyCard = h('section', { class: 'home-card money' }, h('header', {}, h('h3', {}, '收支'), link('收支 ›', () => open('money'))),
      h('div', { class: 'home-figures' },
        h('div', {}, h('strong', {}, money(ms.balance)), h('small', {}, '余额')),
        h('div', {}, h('strong', {}, h('span', { class: 'amt in' }, '+' + money(ms.today.in)), ' ', h('span', { class: 'amt out' }, '−' + money(ms.today.out))), h('small', {}, '今天流入 / 流出')),
        h('div', { class: ms.budget && ms.budget.over ? 'over' : '' }, h('strong', {}, ms.budget ? money(ms.budget.left) : money(ms.piggy.total)), h('small', {}, ms.budget ? (ms.budget.over ? '生活费已超支' : '生活费还剩 · 日均 ' + money(ms.budget.perDay)) : '存钱罐'))),
      h('div', { class: 'row tight' }, h('button', { class: 'btn outline slim', onclick: () => openComposer('money') }, icon('plus'), '记一笔'), h('button', { class: 'btn ghost', onclick: () => openComposer('money', '忍住没买 ') }, '忍住了一次'),
        ms.budget ? h('span', { class: 'sub' }, '存钱罐 ' + money(ms.piggy.total)) : null));

    // --- habits, only when there are any
    const habitsCard = app.state.habits.length ? card('今天的习惯', h('span', { class: 'sub' }, app.state.habits.filter((x) => x.log[t]).length + ' / ' + app.state.habits.length), app.state.habits.map(habitRow)) : null;

    // --- spaces
    const spaceTile = (sp) => {
      const openTasks = app.state.tasks.filter((x) => x.spaceId === sp.id && !x.done);
      const due = C.dueCards(app.state, t, sp.id).length;
      const cls = sp.course ? nextClass(sp) : null;
      const date = C.upcomingDates(app.state, t, sp.id)[0];
      const lines = [openTasks.length ? openTasks.length + ' 项待办' : '没有待办', due ? due + ' 张卡片到期' : '', date ? date.title + ' 还有 ' + date.daysLeft + ' 天' : '',
        cls ? (cls.running ? '正在上课' : '下一节 ' + (cls.date === t ? '今天' : dateLabel(cls.date).split(' ')[0]) + ' ' + cls.startTime) : ''].filter(Boolean);
      return h('button', { class: 'home-space', onclick: () => open('planner', sp.id) }, h('span', { class: 'avatar', style: 'background:' + sp.color }, sp.name.slice(0, 1)),
        h('span', { class: 'home-space-text' }, h('strong', {}, sp.name), h('small', {}, lines.join(' · '))));
    };
    const spacesCard = card('分区', link('+ 新分区', () => openSpaceDialog(null)), h('div', { class: 'home-spaces' }, app.state.spaces.map(spaceTile)));

    // --- the last seven days: recorded time per day, the running streak and what got finished
    const last7 = Array.from({ length: 7 }, (_, i) => C.addDays(t, i - 6)).map((d) => ({ d, minutes: app.state.sessions.filter((x) => x.date === d).reduce((a, x) => a + x.actual, 0) }));
    const top7 = Math.max(30, ...last7.map((x) => x.minutes));
    const sum7 = last7.reduce((a, x) => a + x.minutes, 0);
    const heatDays = C.trajectory(app.state, t).heat;
    const run = streaks(heatDays, t);
    const recentDone = app.state.tasks.filter((x) => x.done && x.doneAt).sort((a, b) => b.doneAt - a.doneAt).slice(0, 4);
    const doneThisWeek = app.state.tasks.filter((x) => x.done && x.doneAt && C.todayISO(new Date(x.doneAt)) >= monday).length;
    const progressCard = card('最近 7 天', link('回看 ›', () => open('review')),
      h('div', { class: 'home-streak' },
        h('span', { class: 'home-streak-icon' + (run.current ? ' on' : '') }, icon('fire')),
        h('div', {}, h('strong', {}, run.current ? '连续 ' + run.current + ' 天有记录' : '还没有连续记录'), h('small', {}, '最长连续 ' + run.longest + ' 天 · 本周完成 ' + doneThisWeek + ' 项'))),
      h('div', { class: 'home-spark', role: 'img', 'aria-label': '最近 7 天每天已记录的时间，共 ' + minutesLabel(sum7) },
        last7.map((x) => h('div', { class: 'home-spark-day' + (x.d === t ? ' today' : ''), title: plainDate(x.d) + '：' + (x.minutes ? '已记录 ' + minutesLabel(x.minutes) : '没有记录') },
          h('span', { class: 'home-spark-value' }, x.minutes ? shortTime(x.minutes) : ''),
          h('div', { class: 'home-spark-track' }, h('i', { style: 'height:' + (x.minutes ? Math.max(6, (x.minutes / top7) * 100).toFixed(1) + '%' : '0') })),
          h('small', {}, x.d === t ? '今' : '日一二三四五六'[new Date(x.d + 'T12:00:00').getDay()])))),
      h('p', { class: 'sub' }, sum7 ? '7 天共记录 ' + minutesLabel(sum7) + '，平均每天 ' + minutesLabel(Math.round(sum7 / 7)) + '。' : '这 7 天还没有时间记录。开始一次计时，或者补记一段。'),
      recentDone.length ? h('div', { class: 'home-done' }, h('small', {}, '最近完成'), recentDone.map((x) => h('button', { class: 'home-done-row', onclick: () => openTaskDialog(x) },
        h('span', { class: 'home-done-check' }, icon('check')), h('span', { class: 'home-done-title' }, x.title), h('small', {}, dateLabel(C.todayISO(new Date(x.doneAt))).split(' ')[0])))) : null);

    // --- goals, only when there are any
    const goalRows = app.state.goals.map((g) => {
      const tasks = app.state.tasks.filter((x) => x.goalId === g.id);
      return { g, done: tasks.filter((x) => x.done).length, total: tasks.length };
    }).sort((a, b) => (a.g.deadline || '9999').localeCompare(b.g.deadline || '9999')).slice(0, 4);
    const goalsCard = goalRows.length ? card('目标进度', link('全部目标 ›', () => { ui.tabs.all = 'goals'; open('planner', null); }),
      goalRows.map(({ g, done, total }) => {
        const sp = space(g.spaceId);
        const left = g.deadline ? C.daysBetween(t, g.deadline) : null;
        return h('button', { class: 'home-goal', onclick: () => { ui.tabs[sp ? sp.type : 'all'] = 'goals'; open('planner', sp ? sp.id : null); } },
          h('span', { class: 'home-goal-top' }, h('span', { class: 'home-goal-title' }, sp ? h('i', { class: 'dot', style: 'background:' + sp.color }) : icon('target'), g.title),
            h('small', {}, total ? done + ' / ' + total : '还没有任务')),
          bar(done, total || 1, ''),
          left !== null ? h('small', { class: left < 0 ? 'overdue' : left <= 7 ? 'soon' : '' }, left < 0 ? '已过期限 ' + -left + ' 天' : left === 0 ? '今天到期' : '还有 ' + left + ' 天 · ' + plainDate(g.deadline)) : null);
      })) : null;

    // --- free time left today: the gaps between classes and timed tasks, with one-click placement
    const nowMinute = now.getHours() * 60 + now.getMinutes();
    const wholeDay = C.freeSlots(app.state, t);
    const ahead = C.freeSlots(app.state, t, { now: nowMinute });
    const toMinute = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
    const span = wholeDay.windowEnd - wholeDay.windowStart;
    const at = (m) => ((Math.max(0, Math.min(span, m - wholeDay.windowStart)) / span) * 100).toFixed(2) + '%';
    const wide = (a, b) => ((Math.max(0, Math.min(b, wholeDay.windowEnd) - Math.max(a, wholeDay.windowStart)) / span) * 100).toFixed(2) + '%';
    const makeTimeline = () => h('div', { class: 'free-line', role: 'img', 'aria-label': '今天 ' + wholeDay.from + '–' + wholeDay.to + '：' + wholeDay.busy.length + ' 段占用，空闲 ' + minutesLabel(wholeDay.free) },
      wholeDay.slots.map((x) => h('i', { class: 'free-seg open', style: 'left:' + at(toMinute(x.start)) + ';width:' + wide(toMinute(x.start), toMinute(x.end)) })),
      wholeDay.busy.map((b) => h('i', { class: 'free-seg ' + b.kind, title: (b.kind === 'class' ? '课：' : '任务：') + b.title, style: 'left:' + at(b.start) + ';width:' + wide(b.start, b.end) })),
      nowMinute > wholeDay.windowStart ? h('i', { class: 'free-past', style: 'width:' + at(nowMinute) }) : null,
      nowMinute > wholeDay.windowStart && nowMinute < wholeDay.windowEnd ? h('i', { class: 'free-now', style: 'left:' + at(nowMinute) }) : null);
    const makeTicks = () => h('div', { class: 'free-ticks', 'aria-hidden': 'true' }, [8, 12, 16, 20].map((hour) => h('span', { style: 'left:' + at(hour * 60) }, hour + ':00')));
    const loose = app.state.tasks.filter((x) => !x.done && x.date === t && !x.time).sort(byWhen);
    const makeSlots = (count) => { const used = new Set(); return ahead.slots.slice(0, count).map((x) => {
      const pick = loose.find((task) => !used.has(task.id) && task.minutes <= x.minutes);
      if (pick) used.add(pick.id);
      return h('div', { class: 'free-slot' },
        h('span', { class: 'free-time' }, x.start + '–' + x.end, h('small', {}, minutesLabel(x.minutes))),
        pick ? h('button', { class: 'free-put', title: '把开始时间定在 ' + x.start, onclick: () => undoable('「' + pick.title + '」排在 ' + x.start, () => change((s) => { const task = s.tasks.find((y) => y.id === pick.id); if (task) task.time = x.start; })) },
          icon('clock'), h('span', {}, '排入：' + pick.title), h('small', {}, minutesLabel(pick.minutes))) : h('span', { class: 'grow' }),
        h('button', { class: 'text-btn', title: '在这段时间加一件事', onclick: () => openComposer('task', '今天' + x.start + ' ') }, '+ 安排'));
    }); };
    const slotRows = makeSlots(4);
    const freeCard = h('section', { class: 'home-card home-free' },
      h('header', {}, h('h3', {}, '今天的空闲'), h('span', { class: 'sub' }, ahead.free ? '还有 ' + minutesLabel(ahead.free) : '')),
      h('div', { class: 'free-chart' }, makeTimeline(), makeTicks()),
      h('div', { class: 'free-key' }, h('span', {}, h('i', { class: 'class' }), '课'), h('span', {}, h('i', { class: 'task' }), '定了时间的任务'), h('span', {}, h('i', { class: 'open' }), '空闲')),
      slotRows.length ? slotRows : h('p', { class: 'empty' }, nowMinute >= wholeDay.windowEnd ? '今天 ' + wholeDay.to + ' 以前已经没有空闲了。' : '今天剩下的时间都排满了。'),
      ahead.slots.length > 4 ? h('p', { class: 'sub' }, '还有 ' + (ahead.slots.length - 4) + ' 段空闲') : null,
      h('p', { class: 'sub' }, '按 ' + wholeDay.from + '–' + wholeDay.to + ' 计算，至少 20 分钟才算一段。「排入」会把今天还没定时间的任务放进这一段。'));

    // --- assistant
    const lastReply = [...app.state.messages].reverse().find((m) => m.role === 'assistant' && (m.spaceId || null) === null && m.text);
    const pending = app.state.messages.filter((m) => m.proposal && m.proposal.status === 'pending').length;
    const askBox = h('input', { value: kept, maxLength: 4000, placeholder: modelName() ? '对助手说点什么，回车发送' : '本地模式：写「单片机 2小时」这样的一行，回车', 'aria-label': '对助手说',
      onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) ask(e.target.value.trim()); } });
    const assistantCard = card('规划助手', link('打开对话 ›', () => open('planner', null)),
      pending ? h('button', { class: 'home-warn as-button', onclick: () => open('planner', null) }, '有 ' + pending + ' 份提议在等你确认') : null,
      lastReply ? h('p', { class: 'home-reply' }, lastReply.text.slice(0, 160) + (lastReply.text.length > 160 ? '…' : '')) : h('p', { class: 'sub' }, modelName() ? '告诉我你的任务、目标或者困难，我先看你的安排和记录再提议。' : '还没有连接 AI 模型，现在只能把每一行变成任务。'),
      h('div', { class: 'home-ask' }, askBox, h('button', { class: 'send', 'aria-label': '发送', onclick: () => { if (askBox.value.trim()) ask(askBox.value.trim()); } }, icon('send'))),
      h('div', { class: 'starters' }, preferredStarters().map((text) => h('button', { class: 'pill soft', onclick: () => ask(text) }, text)),
        !modelName() ? h('button', { class: 'pill soft', onclick: () => openSettings('model') }, icon('plus'), '连接模型') : null));

    // --- the bento grid: one hero, then small tiles that each say one thing. A tile that has more behind it
    // grows in place into its detail card; the detail cards are the fuller cards built above.
    const hour = now.getHours();
    const hello = hour < 5 ? '夜深了' : hour < 11 ? '早上好' : hour < 13 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    const schedule = T.normalize(app.state.schedule).settings;
    const weekNo = T.dateOK(schedule.semesterStart) && monday >= schedule.semesterStart ? Math.round(C.daysBetween(schedule.semesterStart, monday) / 7) + 1 : 0;
    const details = { today: todayCard, free: freeCard, week: weekCard, progress: progressCard, dates: datesCard, money: moneyCard, goals: goalsCard, cards: cardsCard, spaces: spacesCard, habits: habitsCard };
    const tile = bentoTile, numberTile = bentoNumber;

    const [focusValue, focusUnit] = bigMinutes(n.focus);
    const firstDate = dates[0];
    const doneToday = todayTasks.filter((x) => x.done).length;
    const shownTasks = todayTasks.length > 10 ? todayTasks.slice(0, 9) : todayTasks;
    // Today's stops in order: classes and tasks with a start time, as one line across.
    const stops = [...T.events(app.state.schedule, t, t).map((e) => ({ title: e.title, start: e.startTime, end: e.endTime })),
      ...app.state.tasks.filter((x) => x.date === t && x.time).map((x) => ({ title: x.title, start: x.time, end: null, done: x.done }))].sort((a, b) => a.start.localeCompare(b.start));
    const nextStop = stops.findIndex((x) => x.start > clockNow);
    const window6 = stops.length <= 6 ? stops : stops.slice(Math.max(0, Math.min(stops.length - 6, (nextStop < 0 ? stops.length : nextStop) - 2))).slice(0, 6);
    const [weekValue, weekUnit] = bigMinutes(week.recorded);
    const remindOn = (Number(app.state.settings.prefs.remindMinutes) || 0) > 0;
    const goalDone = goalRows.reduce((a, x) => a + x.done, 0), goalTotal = goalRows.reduce((a, x) => a + x.total, 0);
    const tiles = {
      focus: numberTile('focus', 'accent', 'week', '今天已记录', focusValue, focusUnit, '本周 ' + minutesLabel(week.recorded) + (week.capacity ? ' / ' + minutesLabel(week.capacity) : '')),
      tasks: tile('tasks', 'bt-progress', 'today', '今天的事',
        h('b', { class: 'bento-count' }, doneToday + '/' + todayTasks.length),
        todayTasks.length ? h('div', { class: 'bento-icons', style: '--cols:' + Math.max(3, Math.min(5, todayTasks.length)) }, shownTasks.map((x) => h('i', { class: x.done ? 'on' : '', title: (x.done ? '已完成：' : '还没做：') + x.title }, x.done ? icon('check') : x.title.slice(0, 1))),
          todayTasks.length > 10 ? h('i', { class: 'more' }, '+' + (todayTasks.length - 9)) : null)
          : h('span', { class: 'bento-line' }, '今天还没有任务，点开加一件')),
      countdown: firstDate ? numberTile('countdown', 'dark', 'dates', '倒计时', firstDate.daysLeft === 0 ? '今天' : String(firstDate.daysLeft), firstDate.daysLeft === 0 ? '' : '天', firstDate.title)
        : numberTile('countdown', 'plain', () => openComposer('date'), '倒计时', '+', '', '记下考试或截止日期'),
      route: tile('route', 'bt-strip', 'free', '今天的路线',
        h('b', { class: 'bento-count' }, ahead.free ? '还空 ' + minutesLabel(ahead.free) : ''),
        window6.length ? h('div', { class: 'bento-route', role: 'img', 'aria-label': '今天的安排：' + window6.map((x) => x.start + ' ' + x.title).join('，') }, window6.map((x, i) => {
          const reached = x.start <= clockNow, through = reached && window6[i + 1] && window6[i + 1].start <= clockNow;
          return h('div', { class: 'stop' + (reached ? ' reached' : '') + (through ? ' through' : '') + (reached && !through ? ' here' : '') }, h('i', {}), h('b', {}, x.title), h('small', {}, x.start));
        })) : h('span', { class: 'bento-line' }, '今天没有课，也没有定了时间的任务')),
      free: (() => {
        const rows = makeSlots(2);
        return h('div', { class: 'bento-tile bt-free', 'data-bento': 'free' },
          h('span', { class: 'bento-label' }, '今天的空闲'),
          h('button', { class: 'bento-count link', title: '看全部空闲时段', onclick: (e) => openBento('free', e.currentTarget.closest('.bento-tile')) }, (ahead.slots.length > 2 ? '全部 ' + ahead.slots.length + ' 段' : '详细') + ' ›'),
          h('strong', { class: 'bento-free-total' }, ahead.free ? '还有 ' + minutesLabel(ahead.free) : '今天没有空闲了'),
          h('div', { class: 'free-chart' }, makeTimeline(), makeTicks()),
          rows.length ? rows : h('span', { class: 'bento-line' }, nowMinute >= wholeDay.windowEnd ? wholeDay.to + ' 以前已经没有空闲' : '剩下的时间都排满了'));
      })(),
      habits: app.state.habits.slice(0, 4).map((habit) => {
        const on = !!habit.log[t];
        return h('button', { class: 'bento-tile bt-toggle' + (on ? ' on' : ''), 'data-bento': 'habit', role: 'switch', 'aria-checked': String(on), title: on ? '点一下取消今天的打卡' : '点一下打卡',
          onclick: () => change((s) => { const x = s.habits.find((y) => y.id === habit.id); if (x.log[t]) delete x.log[t]; else x.log[t] = true; }) },
        h('span', { class: 'bento-switch' }, h('i', {})), h('strong', {}, habit.title), h('span', { class: 'bento-line' }, (on ? '今天已打卡' : '今天还没做') + ' · 本周 ' + C.habitWeekCount(habit, t) + '/' + habit.perWeek));
      }),
      week: numberTile('week', 'plain', 'week', '本周已记录', weekValue, weekUnit, week.focus ? week.focus.split('\n')[0] : '还没写这一周的重点'),
      streak: numberTile('streak', 'plain', 'progress', '连续记录', String(run.current), '天', '最长 ' + run.longest + ' 天 · 近 7 天 ' + minutesLabel(sum7)),
      assistant: tile('assistant', 'bt-strip bt-ask', null, '规划助手',
        pending ? h('button', { class: 'bento-count warn', onclick: () => open('planner', null) }, pending + ' 份提议待确认') : h('button', { class: 'bento-count link', onclick: () => open('planner', null) }, '打开对话 ›'),
        h('div', { class: 'home-ask' }, askBox, h('button', { class: 'send', 'aria-label': '发送', onclick: () => { if (askBox.value.trim()) ask(askBox.value.trim()); } }, icon('send'))),
        h('span', { class: 'bento-line' }, lastReply ? lastReply.text.replace(/\s+/g, ' ').slice(0, 60) : modelName() ? '告诉我你的任务、目标或者困难' : '本地模式：每一行变成一个任务')),
      money: numberTile('money', 'plain', 'money', '余额', money(ms.balance), '', '今天 +' + money(ms.today.in) + ' −' + money(ms.today.out)),
      remind: h('button', { class: 'bento-tile bt-toggle' + (remindOn ? ' on' : ''), 'data-bento': 'remind', role: 'switch', 'aria-checked': String(remindOn), title: remindOn ? '点一下关闭提醒' : '点一下打开提醒',
        onclick: () => change((s) => { s.settings.prefs.remindMinutes = remindOn ? 0 : 10; }) },
      h('span', { class: 'bento-switch' }, h('i', {})), h('strong', {}, '上课和任务提醒'), h('span', { class: 'bento-line' }, remindOn ? '开 · 提前 ' + app.state.settings.prefs.remindMinutes + ' 分钟' : '关')),
      goals: goalRows.length ? (goalTotal ? numberTile('goals', 'plain', 'goals', '目标进度', goalDone + '/' + goalTotal, '', goalRows[0].g.title) : numberTile('goals', 'plain', 'goals', '目标', String(app.state.goals.length), '个', goalRows[0].g.title + ' · 还没有任务')) : null,
      cards: cards.total ? numberTile('cards', cards.dueToday ? 'accent' : 'plain', 'cards', '复习卡片', String(cards.dueToday), '张', cards.dueToday ? '今天到期，点开复习' : '今天没有到期 · 共 ' + cards.total + ' 张') : null,
      spaces: tile('spaces', 'bt-strip', null, '分区',
        h('button', { class: 'bento-count link', onclick: (e) => openBento('spaces', e.currentTarget.closest('.bento-tile')) }, '全部 ›'),
        h('div', { class: 'bento-spaces' }, app.state.spaces.slice(0, 8).map((sp) => {
          const left = app.state.tasks.filter((x) => x.spaceId === sp.id && !x.done).length;
          return h('button', { title: sp.name + (left ? ' · ' + left + ' 项待办' : ''), onclick: () => open('planner', sp.id) }, h('span', { class: 'avatar', style: 'background:' + sp.color }, sp.name.slice(0, 1), left ? h('em', {}, String(left)) : null), h('small', {}, sp.name));
        }))),
    };
    hero.classList.add('bento-tile', 'bt-hero');
    hero.setAttribute('data-bento', 'hero');
    replaceContent($('#main'), h('div', { class: 'home-scroll bento-page' },
      h('header', { class: 'home-head' }, h('div', {}, h('h2', {}, (app.state.settings.prefs.name ? app.state.settings.prefs.name + '，' : '') + hello), h('p', { class: 'sub' }, plainDate(t) + ' 周' + '日一二三四五六'[now.getDay()] + (weekNo && (!schedule.weekCount || weekNo <= schedule.weekCount) ? ' · 第 ' + weekNo + ' 教学周' : ''))),
        h('div', { class: 'head-actions' }, studio.modeSwitch(), h('button', { class: 'pill soft', title: '快捷键：在任何页面按 N', onclick: () => openComposer('task') }, icon('plus'), h('span', {}, '新建任务')), h('button', { class: 'pill soft', onclick: () => openComposer('course') }, icon('plus'), h('span', {}, '添加课程')), h('button', { class: 'pill soft', onclick: () => openSessionDialog(null) }, icon('plus'), h('span', {}, '补记时间')),
          h('button', { class: 'pill soft', title: '选择工作台显示哪些卡片、按什么顺序', onclick: openHomeDialog }, icon('sliders'), h('span', {}, '自定义')))),
      app.state.settings.prefs.welcomeVersion !== 1 ? h('section', { class: 'welcome-banner' }, h('div', {}, h('strong', {}, '让 T计划 更懂您'), h('p', {}, '新增称呼与偏好设置，不会改变已有课表、任务和计时。')),
        h('button', { class: 'btn outline slim', onclick: () => app.onboarding.open(true) }, '设置使用偏好')) : null,
      h('div', { class: 'bento' }, hero, homeOrder().filter((key) => !app.state.settings.prefs.homeHidden.includes(key)).map((key) => tiles[key]))));
    refreshBento(details);
    $('.home-scroll').scrollTop = scrollAt;
    tick();
  }
  /* Tiles shared by the workbench and the review page. `opens` names the detail a tile grows into, or is a function to run. */
  const bentoTile = app.bentoTile = (key, cls, opens, label, ...children) => h(opens ? 'button' : 'div', { class: 'bento-tile ' + cls, 'data-bento': key, title: opens ? '点开看详细' : null,
    onclick: opens ? (e) => (typeof opens === 'function' ? opens() : openBento(opens, e.currentTarget)) : null }, label ? h('span', { class: 'bento-label' }, label) : null, children);
  const bigMinutes = app.bigMinutes = (m) => (m < 100 ? [String(m), '分钟'] : [String(Math.round(m / 6) / 10), '小时']);
  // A number tile holds one large number and one line of words, nothing else.
  const bentoNumber = app.bentoNumber = (key, cls, opens, label, value, unit, line, long = undefined) => bentoTile(key, 'bt-num bt-' + cls, opens, label,
    h('strong', { class: 'bento-num' + (long || String(value).length > 3 ? ' long' : '') }, value, unit ? h('small', {}, unit) : null), h('span', { class: 'bento-line' }, line));
  /* A tile grows from where it sits into a large panel in about 400 ms; its detail fades in, the rest of the
     page dims and stays put. Closing shrinks it back into its tile. The panel's content is rebuilt with the page. */
  const bento = { key: null, root: null, panel: null, body: null, details: null, timer: null };
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function refreshBento(details) {
    bento.details = details;
    if (!bento.key) return;
    const card = details[bento.key];
    if (!card) return closeBento(true);
    const at = bento.body.scrollTop;
    bento.body.replaceChildren(card);
    bento.body.scrollTop = at;
  }
  /** @param {string} key @param {HTMLElement} tileEl */
  function openBento(key, tileEl) {
    if (bento.key || !bento.details || !bento.details[key]) return;
    const from = tileEl.getBoundingClientRect(), area = $('#main').getBoundingClientRect();
    const width = Math.min(area.width - 32, 860), height = Math.min(area.height - 32, 760);
    const to = { left: area.left + (area.width - width) / 2, top: area.top + (area.height - height) / 2, width, height };
    const place = (r) => 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
    const body = h('div', { class: 'bento-detail' }, bento.details[key]);
    const panel = h('div', { class: 'bento-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': '详细', style: place(from) },
      h('button', { class: 'icon-btn bento-close', 'aria-label': '关闭', onclick: () => closeBento() }, icon('close')), body);
    const root = h('div', { class: 'bento-over', onclick: (e) => { if (e.target === root) closeBento(); } }, panel);
    document.body.append(root);
    Object.assign(bento, { key, root, panel, body });
    tileEl.classList.add('opened');
    panel.getBoundingClientRect(); // the starting box is laid out before it grows
    root.classList.add('open');
    panel.style.cssText = place(to);
    panel.querySelector('.bento-close').focus({ preventScroll: true });
  }
  function closeBento(now) {
    if (!bento.key) return;
    const { root, panel, key } = bento;
    const tileEl = /** @type {HTMLElement | null} */ (document.querySelector('.bento [data-bento="' + key + '"]') || document.querySelector('.bento-tile.opened'));
    const finish = () => { root.remove(); for (const el of document.querySelectorAll('.bento-tile.opened')) el.classList.remove('opened'); };
    clearTimeout(bento.timer);
    Object.assign(bento, { key: null, root: null, panel: null, body: null });
    if (now || calm() || !tileEl) return finish();
    const r = tileEl.getBoundingClientRect();
    root.classList.remove('open');
    panel.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
    bento.timer = setTimeout(finish, 420);
    if (tileEl.focus) tileEl.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bento.key && !document.querySelector('dialog[open]')) { e.preventDefault(); closeBento(); } });
  window.addEventListener('resize', () => closeBento(true));
  // The workbench shows the time of day (the class in progress, what comes next), so it is redrawn each minute when nothing is being typed.
  setInterval(() => { if (ui.mode === 'home' && !$('#dialog').open && !$('#panel').open && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) renderHome(); }, 60000);
})(window.TPlanApp);
