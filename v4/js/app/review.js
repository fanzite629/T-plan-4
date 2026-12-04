/* T计划 v4 界面 · review：回看页。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, dateLabel, dayAccordion, h, icon, minutesLabel, modelName, plainDate, replaceContent, send,
    shortTime, space, today, trajectoryCard, ui } = app;
  Object.assign(app, { renderReview });
  /* The review is a page of its own: one week at a time, facts on the left, the user's own words on the right. */
  /* ---------- the review page ----------
     Top to bottom: a recap in words, a few large figures, one chart that can be read as time or as
     finished tasks (or as a table), where the time went, a ranking of tasks, the recent weeks, then
     the longer view and the detailed records. Every sentence is put together from recorded facts. */
  let reviewPeriod = 'week'; // 'week' (moved by reviewOffset), 'month' (the last 30 days) or 'quarter' (the last 12 weeks)
  let reviewMetric = 'time'; // the chart shows recorded time or finished tasks
  let reviewTable = false;
  const hourLabel = (hour) => String(hour).padStart(2, '0') + ':00–' + String((hour + 1) % 24).padStart(2, '0') + ':00';
  function recapWords(r, word) {
    if (!r.total) return { title: word + '还没有留下记录', text: (r.done ? word + '勾选完成了 ' + r.done + ' 件事，但没有时间记录。' : '') + '用计时完成一段会自动记下；没开计时做的事可以补记。有了记录，这里会写出时间花在了哪里。' };
    const [a, b] = r.areas;
    const share = (x) => x.minutes / r.total;
    const title = a.id === null && (!b || share(a) >= 0.5) ? word + '花时间最多的是「' + r.tasks[0].title.slice(0, 16) + '」'
      : !b || share(a) >= 0.6 ? word + '的重心在「' + a.name + '」'
        : word + '主要在「' + a.name + '」和「' + b.name + '」之间';
    const diff = r.total - r.previous;
    const parts = [
      '一共记录了 ' + minutesLabel(r.total) + '，分在 ' + r.activeDays + ' 天、' + r.sessions + ' 段里' + (r.done ? '，完成了 ' + r.done + ' 件事' : '') + '。',
      r.previous ? '比之前同样长的一段' + (diff >= 0 ? '多 ' : '少 ') + minutesLabel(Math.abs(diff)) + '。' : '之前同样长的一段没有记录。',
      r.areas.length > 1 ? r.areas.slice(0, 3).map((x) => '「' + x.name + '」' + Math.round(share(x) * 100) + '%').join('、') + '。' : '',
      '用时最多的是「' + r.tasks[0].title + '」（' + minutesLabel(r.tasks[0].minutes) + '）' + (r.tasks[1] ? '，其次是「' + r.tasks[1].title + '」' : '') + '。',
      r.bestWeekday !== null && r.length > 1 ? '记录最多的是周' + '一二三四五六日'[r.bestWeekday] + (r.peakHour ? '，一天里集中在 ' + hourLabel(r.peakHour.hour) : '') + '。' : '',
    ];
    return { title, text: parts.filter(Boolean).join('') };
  }
  /* What the records say about how the user works, one short card each. */
  function profileCards() {
    const p = C.buildProfile(app.state, today());
    const prefs = app.state.settings.prefs;
    const cards = [['clock', '你说的节奏', '一次专注 ' + prefs.segment + ' 分钟' + (prefs.dailyMinutes ? '，每天可安排 ' + minutesLabel(prefs.dailyMinutes) : '') + (prefs.bestTime ? '，' + prefs.bestTime + '效率最高' : '') + '。']];
    if (p.actualVsPlanned) cards.push(['target', '估计准不准', '实际用时是计划的 ' + Math.round(p.actualVsPlanned * 100) + '%' + (p.actualVsPlanned > 1.15 ? '，你通常比计划慢，助手会把时间留多一些。' : p.actualVsPlanned < 0.85 ? '，你通常比计划快。' : '，估计比较准。')]);
    if (p.typicalFocusMinutes) cards.push(['brain', '一段专注多长', '记录里你真实的一段专注大约 ' + p.typicalFocusMinutes + ' 分钟' + (Math.abs(p.typicalFocusMinutes - prefs.segment) >= 10 ? '，和你说的 ' + prefs.segment + ' 分钟不太一样。' : '。')]);
    if (p.focusMinutesByTimeOfDay) {
      const [best, minutes] = Object.entries(p.focusMinutesByTimeOfDay).sort((a, b) => b[1] - a[1])[0];
      cards.push(['bars', '什么时候专注得多', '记录里你在' + best + '专注得最多（' + minutesLabel(minutes) + '）。']);
    }
    if (p.last14Days) cards.push(['check', '最近 14 天', '安排了 ' + p.last14Days.planned + ' 项，完成 ' + p.last14Days.done + ' 项。']);
    if (p.difficultyFeedback) cards.push(['note', '你的难度反馈', '太简单 ' + p.difficultyFeedback.easy + ' 次，正好 ' + p.difficultyFeedback.ok + ' 次，太难 ' + p.difficultyFeedback.hard + ' 次。']);
    if (p.sessionsRecorded < 3) cards.push(['plus', '记录还不够', '计时记录只有 ' + p.sessionsRecorded + ' 段。用计时完成 3 段以上，助手就能开始按你的真实速度调整。']);
    return cards;
  }
  function renderReview() {
    const t = today();
    const old = $('.review-scroll');
    const scrollAt = old ? old.scrollTop : 0;
    const thisMonday = C.weekStart(t);
    const start = reviewPeriod === 'week' ? C.addDays(thisMonday, app.reviewOffset * 7) : reviewPeriod === 'month' ? C.addDays(t, -29) : C.addDays(thisMonday, -77);
    const end = reviewPeriod === 'week' ? C.addDays(start, 6) : reviewPeriod === 'month' ? t : C.addDays(thisMonday, 6);
    const isWeek = reviewPeriod === 'week';
    const wk = !isWeek ? (reviewPeriod === 'month' ? '近 30 天' : '近 12 周') : app.reviewOffset ? '这一周' : '这周';
    const go = (n) => { app.reviewOffset = n; app.reviewDay = null; app.render(); };
    const goWeek = (date) => { reviewPeriod = 'week'; app.reviewOffset = Math.round(C.daysBetween(thisMonday, C.weekStart(date)) / 7); app.reviewDay = date; app.render(); };
    const earliest = [...app.state.sessions.map((x) => x.date), ...app.state.tasks.map((x) => x.date || C.todayISO(new Date(x.createdAt || Date.now())))].sort()[0] || t;
    const r = C.reviewSummary(app.state, start, end, { bucket: reviewPeriod === 'quarter' ? 'week' : 'day' });
    const sessions = app.state.sessions.filter((x) => x.date >= start && x.date <= end);
    const doneList = app.state.tasks.filter((x) => x.done && x.doneAt && C.todayISO(new Date(x.doneAt)) >= start && C.todayISO(new Date(x.doneAt)) <= end).sort((a, b) => b.doneAt - a.doneAt);
    const planned = app.state.tasks.filter((x) => x.date && x.date >= start && x.date <= end);
    const seg = (options, value, pick, label) => h('div', { class: 'segmented slim', role: 'tablist', 'aria-label': label }, options.map(([key, text]) =>
      h('button', { role: 'tab', 'aria-selected': String(value === key), class: value === key ? 'on' : '', onclick: () => pick(key) }, text)));

    // --- the recap in words
    const words = recapWords(r, wk);
    const assistantButton = () => (modelName() && r.total ? h('div', { class: 'row' }, h('button', { class: 'pill soft', title: '把这一段的记录交给助手，让它写一段总结和建议', onclick: () => { app.closeBento(true); ui.mode = 'planner'; ui.space = null; app.render(); send('请根据我 ' + plainDate(start) + ' 到 ' + plainDate(end) + ' 的时间记录和完成情况，写一段回顾：时间花在了哪里、和之前比有什么变化、下一步建议做什么。只根据记录说，不要猜。'); } }, icon('note'), '让助手写一段回顾')) : null);

    const diff = r.total - r.previous;

    // --- one chart, two readings, or a table
    const byTime = reviewMetric === 'time';
    const value = (x) => (byTime ? x.minutes : x.done);
    const rawTop = Math.max(byTime ? 60 : 4, ...r.series.map(value));
    const tick = byTime ? ([15, 30, 60, 120, 180, 240, 300, 600, 900, 1200, 1800, 3000].find((n) => rawTop / n <= 4) || 6000) : Math.ceil(rawTop / 4);
    const top = Math.ceil(rawTop / tick) * tick;
    const ticks = Array.from({ length: top / tick + 1 }, (_, i) => i * tick).reverse();
    const pct = (n) => ((n / top) * 100).toFixed(1) + '%';
    const n = r.series.length;
    const cols = 'grid-template-columns:repeat(' + n + ',minmax(0,1fr));gap:' + (n > 14 ? 3 : 6) + 'px';
    const rangeLabel = (x) => (x.from === x.to ? plainDate(x.from) + ' 周' + '日一二三四五六'[new Date(x.from + 'T12:00:00').getDay()] : plainDate(x.from) + ' – ' + plainDate(x.to));
    const tickLabel = (x, i) => (x.from !== x.to ? (i % 2 === (n - 1) % 2 ? Number(x.from.slice(5, 7)) + '/' + Number(x.from.slice(8)) : '')
      : n <= 7 ? '周' + '日一二三四五六'[new Date(x.from + 'T12:00:00').getDay()] : (n - 1 - i) % 5 === 0 ? Number(x.from.slice(5, 7)) + '/' + Number(x.from.slice(8)) : '');
    const peakValue = Math.max(...r.series.map(value));
    const chart = h('div', { class: 'viz-bars' },
      h('div', { class: 'viz-bars-axis', 'aria-hidden': 'true' }, ticks.map((v) => h('span', { style: 'bottom:' + pct(v) }, v ? (byTime ? shortTime(v) : String(v)) : '0'))),
      h('div', { class: 'viz-bars-plot', style: cols, role: 'group', 'aria-label': wk + (byTime ? '已记录的时间' : '完成的任务数') },
        ticks.map((v) => h('i', { class: 'viz-gridline' + (v ? '' : ' base'), style: 'bottom:' + pct(v), 'aria-hidden': 'true' })),
        r.series.map((x) => {
          const v = value(x), current = x.from <= t && t <= x.to;
          const text = rangeLabel(x) + '：' + (byTime ? (v ? '已记录 ' + minutesLabel(v) : '没有记录') : '完成 ' + v + ' 件');
          return h('button', { type: 'button', class: 'viz-week' + (current ? ' current' : '') + (v ? '' : ' empty'), title: text + (isWeek ? '' : '，点一下看这一周'), 'aria-label': text,
            onclick: () => { if (isWeek) { app.reviewDay = x.from; app.render(); } else goWeek(x.from); } },
          h('i', { style: 'height:' + (v ? pct(v) : '3px') }, v && (v === peakValue || current) ? h('span', { class: 'viz-week-value' }, byTime ? shortTime(v) : String(v)) : null));
        })),
      h('span', { class: 'viz-bars-corner' }),
      h('div', { class: 'viz-bars-labels', style: cols, 'aria-hidden': 'true' }, r.series.map((x, i) => h('span', { class: x.from <= t && t <= x.to ? 'current' : '' }, tickLabel(x, i)))));
    const table = h('div', { class: 'rc-table-wrap' }, h('table', { class: 'rc-table' },
      h('thead', {}, h('tr', {}, h('th', {}, reviewPeriod === 'quarter' ? '周' : '日期'), h('th', {}, '已记录'), h('th', {}, '完成'))),
      h('tbody', {}, [...r.series].reverse().filter((x) => x.from <= t).map((x) => h('tr', { class: x.minutes || x.done ? '' : 'none' }, h('td', {}, rangeLabel(x)), h('td', {}, x.minutes ? minutesLabel(x.minutes) : '—'), h('td', {}, x.done ? x.done + ' 件' : '—'))))));
    const chartCard = h('section', { class: 'card rc' },
      h('div', { class: 'card-head' }, h('h3', {}, reviewPeriod === 'quarter' ? '每一周' : '每一天'),
        h('div', { class: 'rc-tools' }, seg([['time', '时长'], ['done', '完成']], reviewMetric, (key) => { reviewMetric = key; app.render(); }, '看什么'),
          seg([[false, '图'], [true, '表']], reviewTable, (key) => { reviewTable = key; app.render(); }, '怎么看'))),
      reviewTable ? table : chart,
      h('p', { class: 'sub' }, reviewTable ? '只统计计时和补记；完成按勾选的那一天算。' : (isWeek ? '点一根柱子，下面展开那一天。' : '点一根柱子看那一周。') + '只统计计时和补记，时间长短不代表学习效果。'));

    // --- where the time went: one bar split by space, then a line for each
    const areaColor = (a) => a.color || 'var(--t3)';
    const share = (a) => (r.total ? (a.minutes / r.total) * 100 : 0);
    const whereCard = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, wk + '的时间花在了哪里'), r.total ? h('span', { class: 'sub' }, '共 ' + minutesLabel(r.total)) : null),
      r.areas.length ? [
        h('div', { class: 'rc-split', role: 'img', 'aria-label': r.areas.map((a) => a.name + ' ' + Math.round(share(a)) + '%').join('，') },
          r.areas.map((a) => h('i', { style: 'flex-grow:' + a.minutes + ';background:' + areaColor(a), title: a.name + ' · ' + minutesLabel(a.minutes) + ' · ' + Math.round(share(a)) + '%' }))),
        h('div', { class: 'rc-areas' }, r.areas.map((a) => h(a.id ? 'button' : 'div', { class: 'rc-area', title: a.id ? '打开「' + a.name + '」' : null, onclick: a.id ? () => { ui.mode = 'planner'; ui.space = a.id; app.render(); } : null },
          h('i', { style: 'background:' + areaColor(a) }),
          h('span', { class: 'rc-area-name' }, a.name), h('span', { class: 'rc-area-share' }, Math.round(share(a)) + '%'),
          h('small', {}, minutesLabel(a.minutes) + ' · ' + a.tasks.join('、'))))),
      ] : h('p', { class: 'empty' }, wk + '没有时间记录，所以还画不出分布。'));

    // --- which tasks took the time
    const rankCard = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, '任务用时排行'), h('span', { class: 'sub' }, '占' + wk + '已记录时间的比例')),
      r.tasks.length ? h('div', { class: 'rc-rank' }, h('div', { class: 'rc-rank-head' }, h('span', {}, '任务'), h('span', {}, '占比'), h('span', {}, '用时')),
        r.tasks.map((x) => {
          const task = x.taskId ? app.state.tasks.find((y) => y.id === x.taskId) : null;
          const sp = space(x.spaceId);
          return h(task ? 'button' : 'div', { class: 'rc-rank-row', title: task ? '打开这个任务' : '补记的时间，没有关联任务', onclick: task ? () => app.openTaskDialog(task) : null, style: '--share:' + share(x).toFixed(1) + '%' },
            h('span', { class: 'rc-rank-title' }, sp ? h('i', { class: 'dot', style: 'background:' + sp.color }) : null, h('span', {}, x.title), h('small', {}, x.sessions + ' 段' + (task && task.done ? ' · 已完成' : ''))),
            h('span', { class: 'rc-rank-share' }, share(x).toFixed(share(x) < 10 ? 1 : 0) + '%'), h('b', {}, minutesLabel(x.minutes)));
        })) : h('p', { class: 'empty' }, wk + '还没有可以排行的时间记录。'));

    // --- the recent weeks, each against what the user said they could put in
    const weeks = Array.from({ length: 6 }, (_, i) => C.addDays(thisMonday, -i * 7)).map((monday) => ({ monday, sum: C.weekSummary(app.state, monday) }));
    const weekTop = Math.max(60, ...weeks.map((w) => Math.max(w.sum.recorded, w.sum.capacity || 0)));
    const weeksCard = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, '最近几周'), h('span', { class: 'sub' }, '已记录 / 可投入')),
      h('div', { class: 'rc-weeks' }, weeks.map((w, i) => {
        const cap = w.sum.capacity, rec = w.sum.recorded;
        const on = isWeek && app.reviewOffset === -i;
        return h('button', { class: 'rc-week' + (on ? ' on' : ''), 'aria-current': on ? 'true' : null, title: '看这一周', onclick: () => goWeek(w.monday) },
          h('span', { class: 'rc-week-name' }, plainDate(w.monday) + ' – ' + plainDate(C.addDays(w.monday, 6)), i === 0 ? h('small', {}, '本周') : null),
          h('b', {}, cap ? Math.round((rec / cap) * 100) + '%' : minutesLabel(rec)),
          h('span', { class: 'rc-week-track' }, cap ? h('i', { class: 'cap', style: 'width:' + ((cap / weekTop) * 100).toFixed(1) + '%' }) : null, h('i', { class: 'rec', style: 'width:' + ((rec / weekTop) * 100).toFixed(1) + '%' })),
          h('small', { class: 'rc-week-note' }, minutesLabel(rec) + (cap ? ' / ' + minutesLabel(cap) : ' · 没有设可投入时间')));
      })),
      h('p', { class: 'sub' }, '百分比是已记录时间占那一周可投入时间的比例；可投入时间在「本周」页填写。'));

    // --- the detailed records under the summary
    const days = Array.from({ length: 7 }, (_, i) => C.addDays(start, i));
    const max = Math.max(60, ...days.map((d) => sessions.filter((x) => x.date === d).reduce((m, x) => m + x.actual, 0)));
    const shownSessions = [...sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.endedAt || 0) - (a.endedAt || 0));
    // --- the detail cards, each reached by growing a tile
    const sectionCard = (...children) => h('section', { class: 'card' }, children);
    const recapCard = sectionCard(h('h3', { class: 'rc-title' }, words.title), h('p', { class: 'rc-text' }, words.text), assistantButton());
    const dayCard = isWeek ? sectionCard(h('h3', {}, '这一周的每一天'), dayAccordion(days, sessions, max), h('p', { class: 'sub' }, '点一天展开。竖条的高度是那天已记录的时间。')) : null;
    const recordsCard = sectionCard(
      h('div', { class: 'card-head' }, h('h3', {}, '时间记录'), h('button', { type: 'button', class: 'pill soft', onclick: () => app.openSessionDialog(null, { date: t >= start && t <= end ? t : start }) }, icon('plus'), '补记一段')),
      shownSessions.length ? h('div', { class: 'session-list' }, shownSessions.slice(0, 60).map((x) => h('button', { type: 'button', class: 'session-row', title: '修改这条记录', onclick: () => app.openSessionDialog(x) },
        h('span', { class: 'session-when' }, dateLabel(x.date).split(' ')[0] + (x.startTime ? ' ' + x.startTime : '')),
        h('span', { class: 'session-what' }, x.step && x.step !== x.title ? x.title + ' · ' + x.step : x.title,
          x.note || x.stuck ? h('small', {}, [x.note, x.stuck ? '卡在：' + x.stuck : ''].filter(Boolean).join('　')) : null),
        h('span', { class: 'sub' }, [x.manual ? '补记' : x.edited ? '改过' : '', x.partial ? '没做完这一段' : ''].filter(Boolean).join(' · ')),
        h('b', {}, minutesLabel(x.actual)))),
      shownSessions.length > 60 ? h('p', { class: 'sub' }, '只列出最近的 60 条，共 ' + shownSessions.length + ' 条。') : null)
        : h('p', { class: 'empty' }, wk + '还没有时间记录。用计时完成一段会自动记下；没开计时做的事可以补记。'));
    const doneCard = sectionCard(h('h3', {}, wk + '完成的事'),
      doneList.length ? h('ul', { class: 'plain' }, doneList.slice(0, 40).map((x) => h('li', {}, x.title, h('span', { class: 'sub' }, ' · ' + minutesLabel(x.minutes))))) : h('p', { class: 'empty' }, wk + '没有完成的任务。'));
    const reflectCard = sectionCard(
      h('div', { class: 'card-head' }, h('h3', {}, '反思'), h('button', { class: 'pill soft', onclick: () => app.openReflectionDialog(null) }, icon('plus'), '写一条')),
      app.state.reflections.length ? h('div', { class: 'reflections' }, [...app.state.reflections].reverse().slice(0, 30).map((x) => h('article', { class: 'reflection' },
        h('header', {}, h('strong', {}, dateLabel(x.date)), h('span', { class: 'sub' }, x.source === 'user' ? '自己写的' : '助手记录的'),
          h('span', { class: 'grow' }),
          h('button', { class: 'icon-btn small', 'aria-label': '修改这条反思', title: '修改', onclick: () => app.openReflectionDialog(x) }, icon('gear'))),
        h('p', { class: 'reflection-text' }, x.text))))
        : h('p', { class: 'empty' }, '还没有反思。可以把写在本子上的反思拍照拖进聊天框，助手会读出文字并记录在这里。'));
    const insights = profileCards();
    const notesCard = sectionCard(h('div', { class: 'card-head' }, h('h3', {}, '从记录里看到的'), h('span', { class: 'sub' }, '助手安排时参考这些')),
      h('div', { class: 'rc-notes' }, insights.map(([glyph, title, text]) => h('div', { class: 'rc-note' }, h('span', { class: 'rc-note-icon' }, icon(glyph)), h('div', {}, h('strong', {}, title), h('p', {}, text))))),
      h('div', { class: 'row' }, h('button', { class: 'pill soft', onclick: () => app.openSettings('memory') }, icon('note'), '查看和修改长期记忆（' + app.state.memory.length + ' 条）')));
    const habitsCard = app.state.habits.length && isWeek ? sectionCard(h('h3', {}, '习惯'),
      h('div', { class: 'habit-grid' }, app.state.habits.map((habit) => h('div', { class: 'habit-line' },
        h('span', { class: 'task-title' }, habit.title),
        h('span', { class: 'cells' }, days.map((d) => h('span', { class: 'cell' + (habit.log[d] ? ' on' : ''), title: dateLabel(d) }))),
        h('span', { class: 'sub' }, C.habitWeekCount(habit, days[0]) + ' / ' + habit.perWeek))))) : null;
    const stack = (...cards) => h('div', { class: 'bento-stack' }, cards);
    const details = { recap: recapCard, chart: stack(chartCard, dayCard), where: whereCard, rank: rankCard, weeks: weeksCard, growth: trajectoryCard(goWeek), records: recordsCard, done: doneCard, reflect: reflectCard, notes: notesCard, habits: habitsCard };

    // --- the tiles: the recap as the hero, then one thing per tile
    const [totalValue, totalUnit] = app.bigMinutes(r.total);
    const growth = C.trajectory(app.state, t);
    const cells = r.series.filter((x) => x.from <= t);
    const active = cells.filter((x) => x.minutes > 0).length;
    const habitDone = app.state.habits.reduce((a, x) => a + Math.min(x.perWeek, C.habitWeekCount(x, days[0])), 0), habitGoal = app.state.habits.reduce((a, x) => a + x.perWeek, 0);
    const lastReflection = app.state.reflections[app.state.reflections.length - 1];
    const tiles = [
      h('button', { class: 'bento-tile bt-hero bt-recap', 'data-bento': 'recap', title: '点开看完整的回顾', onclick: (e) => app.openBento('recap', e.currentTarget) },
        h('span', { class: 'bento-label' }, wk + '的回顾'), h('h3', { class: 'rc-title' }, words.title), h('p', { class: 'rc-text' }, words.text)),
      app.bentoNumber('total', 'accent', 'chart', '已记录的时间', totalValue, totalUnit, r.previous || r.total ? (diff >= 0 ? '比之前多 ' : '比之前少 ') + minutesLabel(Math.abs(diff)) : '点开看每一天'),
      app.bentoTile('days', 'bt-progress', 'chart', reviewPeriod === 'quarter' ? '有记录的周' : '有记录的天',
        h('b', { class: 'bento-count' }, active + '/' + cells.length),
        h('div', { class: 'bento-icons cells', style: '--cols:' + (cells.length <= 7 ? 7 : cells.length <= 12 ? 6 : 10) }, cells.map((x) => h('i', { class: x.minutes ? 'on' : '', title: rangeLabel(x) + '：' + (x.minutes ? minutesLabel(x.minutes) : '没有记录') })))),
      app.bentoNumber('weekday', 'plain', null, '记录最多的一天', r.bestWeekday === null ? '—' : '周' + '一二三四五六日'[r.bestWeekday], '', r.bestDay ? plainDate(r.bestDay.date) + ' · ' + minutesLabel(r.bestDay.minutes) : '还没有记录', true),
      app.bentoNumber('peak', 'plain', null, '高峰时段', r.peakHour ? String(r.peakHour.hour) : '—', r.peakHour ? '点' : '', r.peakHour ? hourLabel(r.peakHour.hour) + ' · ' + minutesLabel(r.peakHour.minutes) : r.total ? '补记没有填开始时间' : '还没有记录'),
      app.bentoNumber('done', 'dark', 'done', planned.length ? '完成 / 安排' : '完成的事', r.done + (planned.length ? '/' + planned.length : ''), planned.length ? '' : '件', r.activeDays + ' 天有记录 · ' + r.sessions + ' 段'),
      app.bentoTile('where', 'bt-strip', r.areas.length ? 'where' : null, '时间花在了哪里',
        r.areas.length ? [h('div', { class: 'rc-split' }, r.areas.map((a) => h('i', { style: 'flex-grow:' + a.minutes + ';background:' + areaColor(a) }))),
          h('div', { class: 'bento-legend' }, r.areas.slice(0, 3).map((a) => h('span', {}, h('i', { style: 'background:' + areaColor(a) }), a.name, h('b', {}, Math.round(share(a)) + '%'))))]
          : h('span', { class: 'bento-line' }, wk + '没有时间记录')),
      r.tasks.length ? app.bentoNumber('rank', 'plain', 'rank', '用时最多的任务', ...app.bigMinutes(r.tasks[0].minutes), r.tasks[0].title) : null,
      app.bentoTile('weeks', 'bt-strip', 'weeks', '最近 6 周 · 已记录 / 可投入',
        h('div', { class: 'bento-bars' }, [...weeks].reverse().map((w, i) => h('div', { class: i === 5 ? 'now' : '', title: plainDate(w.monday) + ' 那一周：' + minutesLabel(w.sum.recorded) },
          h('span', {}, h('i', { style: 'height:' + Math.max(w.sum.recorded ? 6 : 0, (w.sum.recorded / weekTop) * 100).toFixed(1) + '%' })),
          h('b', {}, w.sum.capacity ? Math.round((w.sum.recorded / w.sum.capacity) * 100) + '%' : shortTime(w.sum.recorded)),
          h('small', {}, i === 5 ? '本周' : Number(w.monday.slice(5, 7)) + '/' + Number(w.monday.slice(8))))))),
      app.bentoNumber('growth', 'plain', 'growth', '成长轨迹', String(growth.recordedDays), '天', '近 20 周有记录的天数'),
      app.bentoNumber('records', 'plain', 'records', '时间记录', String(r.sessions), '段', '点开查看、修改和补记'),
      app.bentoNumber('reflect', 'plain', 'reflect', '反思', String(app.state.reflections.length), '条', lastReflection ? lastReflection.text.replace(/\s+/g, ' ').slice(0, 40) : '点开写一条'),
      habitsCard ? app.bentoNumber('habits', 'plain', 'habits', '习惯打卡', habitDone + '/' + habitGoal, '', '这一周的打卡次数 / 目标') : null,
      app.bentoTile('notes', 'bt-strip', 'notes', '从记录里看到的',
        h('div', { class: 'bento-notes' }, insights.slice(0, 2).map(([, title, text]) => h('p', {}, h('b', {}, title + '：'), text)))),
    ];
    replaceContent($('#main'),
      h('header', { class: 'tt-header' }, h('div', {}, h('h2', {}, '回看'), h('p', { class: 'sub' }, plainDate(start) + ' – ' + plainDate(end) + (isWeek && !app.reviewOffset ? '（本周）' : '') + ' · 只显示已记录的事实，时间长短不代表学习效果。')),
        h('div', { class: 'tt-week-nav' },
          isWeek ? h('button', { type: 'button', class: 'btn ghost', disabled: start <= earliest, onclick: () => go(app.reviewOffset - 1) }, '‹ 上一周') : null,
          isWeek ? h('button', { type: 'button', class: 'btn ghost', disabled: app.reviewOffset >= 0, onclick: () => go(app.reviewOffset + 1) }, '下一周 ›') : null,
          seg([['week', isWeek && app.reviewOffset ? '这一周' : '本周'], ['month', '近 30 天'], ['quarter', '近 12 周']], reviewPeriod, (key) => { if (key === 'week' && isWeek) app.reviewOffset = 0; reviewPeriod = key; app.reviewDay = null; app.render(); }, '看多长一段'))),
      h('div', { class: 'review-scroll bento-page editorial-page' }, app.studio.reviewPanel(start, end), h('div', { class: 'bento review-stats' }, tiles.slice(1))));
    app.refreshBento(details);
    $('.review-scroll').scrollTop = scrollAt;
  }
})(window.TPlanApp);
