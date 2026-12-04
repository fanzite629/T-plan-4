/* T计划 v4 界面 · week：本周安排。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, T, byWhen, change, commit, h, icon, minutesLabel, openTaskDialog, plainDate, replaceContent,
    space, timetable, toast, today, toggleDone, ui, undoable } = app;
  Object.assign(app, { renderWeek });
  /* ---------- the week page: seven days, the week's undated tasks, its focus and capacity ---------- */
  function renderWeek() {
    const t = today();
    const monday = ui.week || (ui.week = C.weekStart(t));
    const days = Array.from({ length: 7 }, (_, i) => C.addDays(monday, i));
    const sum = C.weekSummary(app.state, monday);
    const old = $('.wk-scroll');
    const scrollAt = old ? old.scrollTop : 0;
    const go = (date) => { ui.week = C.weekStart(date); app.render(); };
    const move = (id, target, label) => { try { const next = C.moveTask(app.state, id, target); undoable(label, () => commit(next)); } catch (error) { toast(error.message); } };
    const dayName = (d) => '周' + '一二三四五六日'[days.indexOf(d)];
    /* Anything that accepts a dragged task card. */
    const dropZone = (el, target, label) => {
      el.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('text/tplan-task')) { e.preventDefault(); el.classList.add('drop'); } });
      el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('drop'); });
      el.addEventListener('drop', (e) => { const id = e.dataTransfer.getData('text/tplan-task'); el.classList.remove('drop'); if (!id) return; e.preventDefault(); e.stopPropagation(); move(id, target, label); });
      return el;
    };
    const card = (task) => {
      const sp = space(task.spaceId);
      return h('div', { class: 'wk-card' + (task.done ? ' done' : ''), draggable: true, ondragstart: (e) => { e.dataTransfer.setData('text/tplan-task', task.id); e.dataTransfer.effectAllowed = 'move'; } },
        h('button', { class: 'check', 'aria-label': task.done ? '标记为未完成' : '标记为完成', 'aria-pressed': String(task.done), onclick: () => toggleDone(task.id) }, task.done ? icon('check') : null),
        h('button', { class: 'wk-title', title: '打开任务', onclick: () => openTaskDialog(task) }, h('span', {}, task.title),
          h('small', {}, sp ? h('i', { class: 'dot', style: 'background:' + sp.color }) : null, (task.time ? task.time + ' · ' : '') + minutesLabel(task.minutes))),
        h('select', { class: 'wk-move', 'aria-label': '把「' + task.title + '」改到哪一天', title: '改日期（也可以直接拖动）', onchange: (e) => {
          const v = e.target.value;
          if (v === 'week') move(task.id, { week: monday }, '已放到本周未定');
          else if (v === 'none') move(task.id, {}, '已改为不定日期');
          else if (v) move(task.id, { date: v }, '已改到 ' + dayName(v));
        } }, h('option', { value: '' }, '改日期'), days.map((d) => h('option', { value: d, disabled: d === task.date }, dayName(d) + ' ' + Number(d.slice(8)) + '日')),
          h('option', { value: 'week' }, '这一周，先不定哪天'), h('option', { value: 'none' }, '不属于这一周')));
    };
    const quickAdd = (fields, placeholder) => h('input', { class: 'wk-add', placeholder, maxLength: 150, 'aria-label': placeholder, onkeydown: (e) => {
      if (e.key !== 'Enter' || e.isComposing || !e.target.value.trim()) return;
      const title = e.target.value.trim();
      change((s) => s.tasks.push({ id: C.uid('t'), title, minutes: C.planningPreferences(s.settings.prefs).segment, spaceId: null, done: false, doneAt: null, createdAt: Date.now(), origin: 'user', date: null, ...fields }));
    } });
    const recordedOn = (d) => app.state.sessions.filter((x) => x.date === d).reduce((n, x) => n + x.actual, 0);
    const dayColumn = (d) => {
      const tasks = app.state.tasks.filter((x) => x.date === d).sort(byWhen);
      const classes = T.events(app.state.schedule, d, d);
      const planned = tasks.reduce((n, x) => n + x.minutes, 0);
      const recorded = recordedOn(d);
      return dropZone(h('section', { class: 'wk-day' + (d === t ? ' today' : '') + (d < t ? ' past' : ''), 'aria-label': dayName(d) },
        h('header', {}, h('strong', {}, dayName(d) + (d === t ? ' · 今天' : '')), h('small', {}, plainDate(d))),
        h('p', { class: 'wk-meta' }, tasks.length ? tasks.filter((x) => x.done).length + '/' + tasks.length + ' 项 · 计划 ' + minutesLabel(planned) : '没有任务', recorded ? ' · 已记录 ' + minutesLabel(recorded) : ''),
        classes.length ? h('div', { class: 'wk-classes' }, classes.map((e) => h('button', { class: 'wk-class', title: e.title + (e.room ? ' · ' + e.room : ''), onclick: () => timetable.details(e) }, e.startTime + ' ' + e.title))) : null,
        tasks.map(card), quickAdd({ date: d }, '加一件事，回车')), { date: d }, '已改到 ' + dayName(d));
    };
    const loose = app.state.tasks.filter((x) => !x.date && x.week === monday).sort(byWhen);
    const others = app.state.tasks.filter((x) => !x.date && !x.week && !x.done).sort(byWhen).slice(0, 60);
    const stat = (value, label, cls) => h('div', { class: 'wk-stat ' + (cls || '') }, h('strong', {}, value), h('small', {}, label));
    const saveFocus = (e) => { if (e.target.value.trim() !== sum.focus) try { commit(C.setWeekPlan(app.state, monday, { focus: e.target.value })); } catch (error) { toast(error.message); } };
    const saveCapacity = (e) => { try { commit(C.setWeekPlan(app.state, monday, { capacity: e.target.value.trim() === '' ? null : e.target.value })); } catch (error) { toast(error.message); e.target.value = sum.capacityIsDefault ? '' : sum.capacity; } };
    replaceContent($('#main'),
      h('header', { class: 'tt-header' }, h('div', {}, h('h2', {}, '本周安排'), h('p', { class: 'sub' }, '把任务拖到某一天，或用卡片上的「改日期」。计划时长和已记录时长是两回事，这里分开显示。')),
        h('div', { class: 'tt-week-nav' }, h('button', { class: 'btn ghost', onclick: () => go(C.addDays(monday, -7)) }, '‹ 上周'),
          h('strong', {}, plainDate(days[0]) + ' – ' + plainDate(days[6]) + (monday === C.weekStart(t) ? '（本周）' : '')),
          h('button', { class: 'btn ghost', onclick: () => go(C.addDays(monday, 7)) }, '下周 ›'),
          monday !== C.weekStart(t) ? h('button', { class: 'btn ghost', onclick: () => go(t) }, '回到本周') : null)),
      h('div', { class: 'wk-scroll' },
        h('section', { class: 'wk-top' },
          h('label', { class: 'field wk-focus' }, h('span', {}, '这一周的重点（建议 1–3 件，每行一件）'),
            h('textarea', { rows: 3, maxLength: 400, value: sum.focus, placeholder: '例如：\n操作系统复习到第 5 章\n交实验报告', onchange: saveFocus })),
          h('div', { class: 'field wk-side' }, h('span', {}, '这一周的时间'), h('div', { class: 'wk-stats' },
            h('label', { class: 'wk-stat edit' }, h('input', { type: 'number', min: 0, max: 10080, 'aria-label': '本周可投入分钟', value: sum.capacityIsDefault ? '' : sum.capacity, placeholder: sum.capacity != null ? String(sum.capacity) : '未设', onchange: saveCapacity }),
              h('small', {}, '本周可投入（分钟）' + (sum.capacityIsDefault && sum.capacity != null ? ' · 按每日建议专注 ' + C.planningPreferences(app.state.settings.prefs).dailyFocusMinutes + ' 分钟算' : sum.capacity == null ? ' · 点数字填写' : ''))),
            stat(minutesLabel(sum.scheduled), '已排到某一天'), stat(minutesLabel(sum.unscheduled), '本周未定'), stat(minutesLabel(sum.recorded), '已记录'),
            sum.over ? stat(minutesLabel(sum.over), '计划超出可投入', 'over') : stat(sum.capacity != null ? minutesLabel(Math.max(0, sum.capacity - sum.planned)) : '—', sum.capacity != null ? '还能再安排' : '没有设可投入时间')))),
        h('div', { class: 'wk-days' }, days.map(dayColumn)),
        dropZone(h('section', { class: 'wk-loose' },
          h('header', {}, h('strong', {}, '本周未定'), h('small', {}, '这一周要做、还没定哪天的事 · ' + loose.length + ' 项')),
          h('div', { class: 'wk-loose-cards' }, loose.map(card), quickAdd({ week: monday }, '加一件这周要做的事，回车'))), { week: monday }, '已放到本周未定'),
        others.length ? h('details', { class: 'wk-others' }, h('summary', {}, '其他没定日期的任务（' + others.length + '），可以拖到上面'), h('div', { class: 'wk-loose-cards' }, others.map(card))) : null));
    $('.wk-scroll').scrollTop = scrollAt;
  }
})(window.TPlanApp);
