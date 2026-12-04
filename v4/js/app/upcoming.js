/* T计划 v4 界面 · upcoming：接下来：下一节课、考试与截止倒计时。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, change, dateLabel, h, plainDate, space, toast, today, ui, undoable } = app;
  Object.assign(app, { nextClass, openDateDialog, upNext });
  /* ---------- what is coming: the class now or next, exams and deadlines counted down, cards due ---------- */
  const T = app.T = window.TPlanTimetable;
  const courseTitles = app.courseTitles = () => [...new Set(T.normalize(app.state.schedule).courses.map((c) => c.title).filter(Boolean))];
  const spaceForCourse = app.spaceForCourse = (title) => app.state.spaces.find((x) => x.course === title) || app.state.spaces.find((x) => !x.course && x.name === title.slice(0, 20)) || null;
  /* The class in progress, or else the next one within a week. In a space tied to a course, only that course. */
  function nextClass(current) {
    if (current && !current.course) return null;
    const t = today();
    const now = new Date();
    const clockNow = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    const events = T.events(app.state.schedule, t, C.addDays(t, 7)).filter((e) => !current || e.title === current.course);
    const hit = events.find((e) => e.date > t || e.endTime > clockNow);
    return hit ? { ...hit, running: hit.date === t && hit.startTime <= clockNow } : null;
  }
  function upNext(current) {
    const t = today();
    const lesson = nextClass(current);
    const dates = C.upcomingDates(app.state, t, ui.space || undefined).slice(0, 3);
    const due = C.dueCards(app.state, t, ui.space).length;
    const days = (n) => (n === 0 ? h('b', { class: 'soon' }, '今天') : h('b', { class: n <= 7 ? 'soon' : '' }, String(n), h('small', {}, ' 天')));
    const rows = [
      lesson ? h('button', { class: 'next-row', onclick: () => app.timetable.details(lesson), title: '查看这节课' },
        h('b', { class: lesson.running ? 'live' : '' }, lesson.running ? '上课中' : lesson.date === t ? lesson.startTime : dateLabel(lesson.date).split(' ')[0]),
        h('span', { class: 'next-text' }, lesson.title, h('small', {}, (lesson.running ? '到 ' + lesson.endTime : lesson.date === t ? '下一节 · 到 ' + lesson.endTime : lesson.startTime + '–' + lesson.endTime) + (lesson.room ? ' · ' + lesson.room : '')))) : null,
      ...dates.map((d) => h('button', { class: 'next-row', title: d.kind === 'goal' ? '这是一个目标的期限' : '修改这个日期',
        onclick: () => { if (d.kind === 'goal') { ui.tabs[current ? current.type : 'all'] = 'goals'; app.render(); } else openDateDialog(app.state.dates.find((x) => x.id === d.id)); } },
        days(d.daysLeft), h('span', { class: 'next-text' }, d.title, h('small', {}, plainDate(d.date) + (d.time ? ' ' + d.time : '') + (d.place ? ' · ' + d.place : '') + (d.kind === 'goal' ? ' · 目标期限' : ''))))),
      due ? h('button', { class: 'next-row', onclick: () => app.startReview(), title: '开始复习' }, h('b', { class: 'soon' }, String(due), h('small', {}, ' 张')), h('span', { class: 'next-text' }, '复习卡片到期', h('small', {}, '点这里开始复习'))) : null,
    ].filter(Boolean);
    return h('section', { class: 'up-next', id: 'upNext', 'aria-label': '接下来' },
      h('div', { class: 'up-next-head' }, h('span', {}, '接下来'), h('button', { class: 'text-btn', onclick: () => app.openComposer('date') }, '+ 考试 / 截止日期')),
      rows.length ? rows : h('p', { class: 'sub' }, '记下考试或截止日期，这里会显示倒计时。'));
  }
  // The clock moves on without any change to the data, so this one block is refreshed on its own.
  setInterval(() => { const old = $('#upNext'); if (old && !ui.search.trim()) old.replaceWith(upNext(space(ui.space))); }, 60000);

  function openDateDialog(item, preset = {}) {
    const form = app.openDialog(item ? '修改日期' : '考试 / 截止日期', [
      app.field('是什么（例如 操作系统期末考试、六级报名截止）', h('input', { name: 'title', maxLength: 80, required: true, value: item ? item.title : preset.title || '' })),
      h('div', { class: 'row' },
        app.field('日期', h('input', { name: 'date', type: 'date', required: true, value: item ? item.date : '' })),
        app.field('时间（可以留空）', h('input', { name: 'time', type: 'time', value: item ? item.time || '' : '' }))),
      app.whenHelp(() => form, { kind: 'deadline', time: true }),
      app.field('地点（可以留空）', h('input', { name: 'place', maxLength: 40, value: item ? item.place || '' : '' })),
      app.field('分区', app.spaceSelect(item ? item.spaceId : preset.spaceId !== undefined ? preset.spaceId : ui.space)),
    ], [
      item ? h('button', { type: 'button', class: 'btn danger', onclick: () => { undoable('日期已删除', () => change((s) => { s.dates = s.dates.filter((x) => x.id !== item.id); })); app.closeDialog(); } }, '删除') : null,
      h('span', { class: 'grow' }), app.cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        const title = form.title.value.replace(/\s+/g, ' ').trim();
        if (!title) return toast('请填写名称');
        if (!C.validDate(form.date.value)) return toast('请选择日期');
        const values = { title, date: form.date.value, place: form.place.value.trim(), spaceId: form.space.value || null };
        const ok = change((s) => {
          const target = item ? s.dates.find((x) => x.id === item.id) : { id: C.uid('d'), createdAt: Date.now() };
          Object.assign(target, values);
          if (C.validTime(form.time.value)) target.time = form.time.value; else delete target.time;
          if (!item) s.dates.push(target);
        });
        if (ok) app.closeDialog();
      } }, '保存'),
    ]);
    form.title.focus();
  }
})(window.TPlanApp);
