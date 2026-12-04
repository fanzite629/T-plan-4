/* T计划 v4 界面 · dialogs：任务、习惯、分区、反思、记录、记忆等对话框。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, change, chatSession, commit, courseTitles, dateLabel, h, icon, minutesLabel, noteLinks,
    openRepeatDialog, plainDate, space, stopRepeatFlow, tagColor, tagsInUse, toast, today, ui, undoable } = app;
  Object.assign(app, { openDialog, openHabitDialog, openMemoryDialog, openReflectionDialog,
    openSessionDialog, openSpaceDialog, openSpaceManager, openTaskDialog, probeImage, whenHelp });
  /* ---------- dialogs ---------- */
  /* Quicker ways to fill a date (and a start time): one-click choices, and a box that reads
     "明天下午3点 40分钟" the way it is written. `form` is looked up when used, as the dialog is built after this. */
  const DAY_CHIPS = {
    plan: [['今天', 0], ['明天', 1], ['后天', 2], ['周六', 'sat'], ['下周一', 'mon']],
    deadline: [['明天', 1], ['下周一', 'mon'], ['一周后', 7], ['两周后', 14], ['一个月后', 'month']],
    past: [['今天', 0], ['昨天', -1], ['前天', -2]],
  };
  function whenHelp(getForm, { kind = 'plan', time = false, minutes = false, optional = false } = {}) {
    const t = today();
    const note = h('span', { class: 'when-note sub', role: 'status' });
    const resolve = (offset) => {
      if (typeof offset === 'number') return C.addDays(t, offset);
      if (offset === 'mon') return C.addDays(C.weekStart(t), 7);
      if (offset === 'month') { const d = new Date(t + 'T12:00:00'); d.setMonth(d.getMonth() + 1); return C.todayISO(d); }
      const sat = C.addDays(C.weekStart(t), 5); // this week's Saturday, or the next one once it has passed
      return sat < t ? C.addDays(sat, 7) : sat;
    };
    const say = () => { const f = getForm(); note.textContent = (f.date.value ? '已填：' + dateLabel(f.date.value) + (dateLabel(f.date.value).includes('月') ? '' : '（' + plainDate(f.date.value) + '）') : '日期留空') + (time && f.time.value ? ' ' + f.time.value : ''); };
    const setDate = (value) => { getForm().date.value = value; if (!value && time) getForm().time.value = ''; say(); };
    const setTime = (value) => { const f = getForm(); f.time.value = value; if (value && !f.date.value) f.date.value = t; say(); };
    const chip = (label, onclick, title) => h('button', { type: 'button', class: 'when-chip', title: title || '', onclick }, label);
    const nowRounded = () => { const d = new Date(Date.now() + 4 * 60000); const m = d.getHours() * 60 + Math.floor(d.getMinutes() / 5) * 5; return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    const read = (box) => {
      const text = box.value.trim();
      if (!text) return;
      const f = getForm();
      const r = C.parseWhen(text, t);
      let date = r.date;
      if (kind === 'past') while (date && date > t) date = C.addDays(date, -7); // "周三" in a record means the one just gone
      if (!r.understood) { note.textContent = '没有认出日期或时间。可以写「明天下午3点」「下周一」「11/20 19:00」「三天后」。'; return; }
      if (date) f.date.value = date;
      if (time && r.time) f.time.value = r.time;
      if (minutes && r.minutes && f.minutes && !f.minutes.disabled) f.minutes.value = r.minutes;
      box.value = '';
      say();
      if (minutes && r.minutes && f.minutes && !f.minutes.disabled) note.textContent += ' · ' + minutesLabel(r.minutes);
      if (!time && r.time) note.textContent += '（这里不用填时间，只取了日期）';
    };
    return h('div', { class: 'when-help' },
      h('div', { class: 'when-row' },
        DAY_CHIPS[kind].map(([label, offset]) => chip(label, () => setDate(resolve(offset)), plainDate(resolve(offset)))),
        optional ? chip('不定日期', () => setDate(''), '先不排到哪一天') : null,
        time ? h('span', { class: 'when-sep', 'aria-hidden': 'true' }) : null,
        time && kind === 'plan' ? chip('现在', () => setTime(nowRounded()), '今天，从现在开始') : null,
        time ? [['上午 9 点', '09:00'], ['下午 2 点', '14:00'], ['晚上 7 点', '19:00']].map(([label, value]) => chip(label, () => setTime(value))) : null,
        time ? chip('不定时间', () => setTime(''), '只定日期，不定几点') : null),
      h('div', { class: 'when-row' },
        h('input', { class: 'when-quick', maxLength: 60, 'aria-label': '用文字写日期或时间', placeholder: time ? '也可以直接写：明天下午3点' + (minutes ? ' 40分钟' : '') + '，按回车' : '也可以直接写：' + (kind === 'past' ? '昨天、周三、11/12' : '下周一、12月20日、三天后') + '，按回车',
          onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); read(e.target); } }, onblur: (e) => read(e.target) }),
        note));
  }

  function openDialog(title, fields, buttons) {
    const dialog = $('#dialog');
    dialog.classList.remove('connector-dialog');
    const form = h('form', { method: 'dialog', onsubmit: (e) => e.preventDefault() }, h('h2', {}, title), ...fields, h('div', { class: 'dialog-actions' }, buttons));
    dialog.replaceChildren(form);
    if (!dialog.open) dialog.showModal();
    return form;
  }
  const closeDialog = app.closeDialog = () => $('#dialog').close();
  const field = app.field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);
  const spaceSelect = app.spaceSelect = (selected) => h('select', { name: 'space' }, h('option', { value: '' }, '不分区'),
    app.state.spaces.map((s) => h('option', { value: s.id, selected: s.id === selected }, s.name)));
  const cancelButton = app.cancelButton = () => h('button', { type: 'button', class: 'btn ghost', onclick: closeDialog }, '取消');

  /* `draft` carries what was typed so far when the dialog is rebuilt after a step edit. */
  function openTaskDialog(task, draft) {
    const v = draft || { title: task ? task.title : '', date: task ? task.date || '' : (space(ui.space) || {}).type === 'life' ? '' : today(), next: task ? task.next || '' : '', time: task ? task.time || '' : '', minutes: task ? task.minutes : C.planningPreferences(app.state.settings.prefs).segment, space: task ? task.spaceId || '' : ui.space || '', tags: task ? task.tags || [] : ui.tag ? [ui.tag] : [], note: task ? task.note || '' : '' };
    const typed = () => ({ next: form.next.value, title: form.title.value, date: form.date.value, time: form.time.value, minutes: form.minutes.value, space: form.space.value, tags: C.cleanTags(form.tags.value), note: form.note.value });
    // Tags already used elsewhere, offered with one click so the same word is not spelled two ways.
    const known = tagsInUse(() => true).map(([tag]) => tag);
    const tagBox = h('input', { name: 'tags', maxLength: 90, value: (v.tags || []).join(' '), placeholder: '例如 考试 作业（用空格分开）', oninput: () => drawSuggest() });
    const suggest = h('div', { class: 'tag-suggest' });
    const drawSuggest = () => {
      const have = C.cleanTags(tagBox.value);
      const rest = known.filter((tag) => !have.includes(tag)).slice(0, 12);
      suggest.replaceChildren(...rest.map((tag) => h('button', { type: 'button', class: 'utag', style: '--tag:' + tagColor(tag), title: '加上这个标签', onclick: () => { tagBox.value = [...C.cleanTags(tagBox.value), tag].join(' '); drawSuggest(); } }, '+ #' + tag)));
    };
    drawSuggest();
    // Links written in the note open with one click.
    const noteBox = h('textarea', { name: 'note', rows: 2, maxLength: 1000, value: v.note || '', placeholder: '要求、页码、链接…', oninput: () => drawLinks() });
    const links = h('div', { class: 'note-links' });
    const drawLinks = () => links.replaceChildren(...noteLinks(noteBox.value).map((url) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', title: url }, icon('pop'), url.replace(/^https?:\/\//, '').slice(0, 48))));
    drawLinks();
    const editStep = (op) => {
      try {
        if (!commit(C.editTaskSteps(app.state, task.id, op))) return;
        const fresh = app.state.tasks.find((x) => x.id === task.id);
        openTaskDialog(fresh, { ...typed(), minutes: fresh.minutes });
      } catch (error) { toast(error.message); }
    };
    const mini = (label, glyph, onclick, disabled) => h('button', { type: 'button', class: 'mini', 'aria-label': label, title: label, onclick, disabled }, icon(glyph));
    const steps = task && !task.done ? task.steps || [] : [];
    const firstOpen = steps.findIndex((x) => !x.done);
    const stepEditor = !task ? null : task.done ? (task.steps ? h('div', { class: 'field' }, h('span', {}, '分段'),
      h('ol', { class: 'steps boxed' }, task.steps.map((x) => h('li', { class: 'done' }, h('span', {}, x.title), h('span', { class: 'sub' }, x.minutes + ' 分钟'))))) : null)
      : h('div', { class: 'field' }, h('span', {}, steps.length ? '分段（计时按这个顺序进行，可以随时调整）' : '分段'),
        steps.length ? h('div', { class: 'steps-edit boxed' }, h('ol', { class: 'steps' }, steps.map((x, n) => h('li', { class: x.done ? 'done' : '' },
          h('span', { class: 'num' }, n + 1 + '.'),
          h('input', { class: 'step-input', value: x.title, maxLength: 100, 'aria-label': '第 ' + (n + 1) + ' 段的内容',
            onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } },
            onchange: (e) => { if (e.target.value.trim() && e.target.value.trim() !== x.title) editStep({ kind: 'title', step: n, title: e.target.value }); else e.target.value = x.title; } }),
          x.done ? h('span', { class: 'sub' }, x.minutes + ' 分 · 完成') : h('span', { class: 'step-tools' },
            mini('减少 5 分钟', 'minus', () => editStep({ kind: 'minutes', step: n, delta: -5 }), x.minutes <= 5),
            h('span', { class: 'step-min' }, x.minutes + ' 分'),
            mini('增加 5 分钟', 'plus', () => editStep({ kind: 'minutes', step: n, delta: 5 })),
            mini('上移', 'up', () => editStep({ kind: 'move', step: n, dir: -1 }), n <= firstOpen),
            mini('删除这一段', 'close', () => editStep({ kind: 'remove', step: n }), steps.length <= 1)))))) : null,
        h('div', { class: 'steps-foot' },
          h('button', { type: 'button', class: 'pill soft', onclick: () => editStep({ kind: 'add' }) }, icon('plus'), steps.length ? '加一段' : '拆成几段来计时'),
          steps.length ? h('span', { class: 'sub' }, '分段的修改立即保存') : null));
    const rule = task && task.repeatId ? app.state.repeats.find((r) => r.id === task.repeatId) : null;
    const form = openDialog(task ? '编辑任务' : '新建任务', [
      rule ? h('div', { class: 'repeat-note' }, icon('repeat'),
        h('span', {}, '重复任务（' + C.repeatLabel(rule.rule) + '）。这里改的只是 ' + plainDate(task.repeatDate) + ' 这一次。'),
        h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'text-btn', onclick: () => openRepeatDialog(rule) }, '改重复规则'),
        h('button', { type: 'button', class: 'text-btn', onclick: () => stopRepeatFlow(rule) }, '停止重复')) : null,
      field('要做什么', h('input', { name: 'title', maxLength: 150, required: true, value: v.title })),
      h('div', { class: 'row' },
        field('日期（可以留空）', h('input', { name: 'date', type: 'date', value: v.date })),
        field('开始时间（可以留空）', h('input', { name: 'time', type: 'time', value: v.time })),
        field('预计分钟', h('input', { name: 'minutes', type: 'number', min: 1, max: 1440, value: v.minutes, disabled: !!(task && task.steps), title: task && task.steps ? '有分段时，总时长是各段之和' : '' }))),
      whenHelp(() => form, { kind: 'plan', time: true, minutes: true, optional: true }),
      h('p', { class: 'sub' }, '填了开始时间的任务会和课程一起显示在课表的周视图里，并在开始前提醒。'),
      field('分区', h('select', { name: 'space' }, h('option', { value: '' }, '不分区'), app.state.spaces.map((x) => h('option', { value: x.id, selected: x.id === v.space }, x.name)))),
      h('label', { class: 'field' }, h('span', {}, '标签（可以不填，最多 6 个）'), tagBox, suggest),
      h('div', { class: 'field' }, h('label', { class: 'field' }, h('span', {}, '备注 / 链接（可以不填）'), noteBox), links),
      field('下次从哪里继续（可以留空，开始计时时会显示）', h('input', { name: 'next', maxLength: 300, value: v.next || '' })),
      stepEditor,
      task ? h('button', { type: 'button', class: 'btn outline slim', onclick: () => app.studio.pin('task', task.id, task.title, task.note) }, '放到工作室') : null,
      task ? h('div', { class: 'row' }, h('button', { type: 'button', class: 'pill soft', onclick: () => openSessionDialog(null, { taskId: task.id }) }, icon('plus'), '补记这个任务花的时间'),
        h('span', { class: 'sub' }, '已记录 ' + minutesLabel(app.state.sessions.filter((x) => x.taskId === task.id).reduce((n, x) => n + x.actual, 0)))) : null,
    ], [
      task ? h('button', { type: 'button', class: 'btn danger', onclick: () => { undoable('任务已删除', () => change((s) => { s.tasks = s.tasks.filter((x) => x.id !== task.id); if (s.timer && s.timer.taskId === task.id) s.timer = null; })); closeDialog(); } }, '删除') : null,
      h('span', { class: 'grow' }), cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        const title = form.title.value.trim();
        const minutes = Math.round(Number(form.minutes.value));
        if (!title) return toast('请填写任务内容');
        if (!(minutes >= 1 && minutes <= 1440)) return toast('预计分钟请填 1–1440');
        const date = C.validDate(form.date.value) ? form.date.value : null;
        const time = C.validTime(form.time.value) ? form.time.value : null;
        if (time && !date) return toast('填了开始时间，请同时选一个日期');
        const values = { title, minutes, date, spaceId: form.space.value || null };
        const ok = change((s) => {
          const target = task ? s.tasks.find((x) => x.id === task.id) : { id: C.uid('t'), done: false, doneAt: null, createdAt: Date.now(), origin: 'user' };
          Object.assign(target, values);
          if (target.steps) target.minutes = target.steps.reduce((n, x) => n + x.minutes, 0);
          if (time) target.time = time; else delete target.time;
          if (date) delete target.week;
          const tags = C.cleanTags(form.tags.value);
          if (tags.length) target.tags = tags; else delete target.tags;
          const note = form.note.value.replace(/\r/g, '').trim().slice(0, 1000);
          if (note) target.note = note; else delete target.note;
          const next = form.next.value.replace(/\s+/g, ' ').trim();
          if (next) target.next = next; else delete target.next;
          if (!task) s.tasks.push(target);
        });
        if (ok) closeDialog();
      } }, '保存'),
    ]);
    if (!draft) form.title.focus();
  }

  function openHabitDialog(habit) {
    const form = openDialog(habit ? '编辑习惯' : '新习惯', [
      field('习惯名称', h('input', { name: 'title', maxLength: 80, required: true, value: habit ? habit.title : '' })),
      h('div', { class: 'row' },
        field('每周几次', h('input', { name: 'perWeek', type: 'number', min: 1, max: 7, value: habit ? habit.perWeek : 3 })),
        field('分区', spaceSelect(habit ? habit.spaceId : ui.space))),
    ], [
      habit ? h('button', { type: 'button', class: 'btn danger', onclick: () => { undoable('习惯和打卡记录已删除', () => change((s) => { s.habits = s.habits.filter((x) => x.id !== habit.id); })); closeDialog(); } }, '删除') : null,
      h('span', { class: 'grow' }), cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        const title = form.title.value.trim();
        const perWeek = Math.round(Number(form.perWeek.value));
        if (!title) return toast('请填写习惯名称');
        if (!(perWeek >= 1 && perWeek <= 7)) return toast('每周次数请填 1–7');
        const values = { title, perWeek, spaceId: form.space.value || null };
        const ok = change((s) => {
          if (habit) Object.assign(s.habits.find((x) => x.id === habit.id), values);
          else s.habits.push({ id: C.uid('h'), ...values, log: {}, createdAt: Date.now() });
        });
        if (ok) closeDialog();
      } }, '保存'),
    ]);
    form.title.focus();
  }

  function openSpaceManager() {
    openDialog('管理分区', [
      h('p', { class: 'sub' }, '分区可以自由新建、改名、选择用途和颜色。自带分区也可以删除。'),
      ...app.state.spaces.map((sp) => h('div', { class: 'row' },
        h('span', { class: 'grow' }, sp.name, h('small', { class: 'sub' }, ' · ' + (C.SPACE_TYPES.find((t) => t.id === sp.type)?.name || '学习'))),
        h('button', { type: 'button', class: 'btn outline slim', 'aria-label': '编辑「' + sp.name + '」', onclick: () => openSpaceDialog(sp) }, '编辑'),
        h('button', { type: 'button', class: 'btn danger slim', 'aria-label': '删除「' + sp.name + '」', onclick: () => openDeleteSpaceDialog(sp) }, '删除'))),
      !app.state.spaces.length ? h('p', { class: 'empty' }, '还没有分区，按自己的需要创建一个。') : null,
    ], [h('button', { type: 'button', class: 'btn dark', onclick: () => openSpaceDialog(null) }, '+ 新分区'), h('span', { class: 'grow' }), cancelButton()]);
  }

  function openDeleteSpaceDialog(current) {
    if ((ui.busy && ui.busySpace === current.id) || chatSession(current.id).parsing) return toast('这个分区正在回答或读取附件，完成后再删除');
    const tasks = app.state.tasks.filter((t) => t.spaceId === current.id).length;
    openDialog('删除「' + current.name + '」？', [
      h('p', {}, '只删除分区，保留其中的内容。'),
      h('p', { class: 'sub' }, '其中 ' + tasks + ' 项任务，以及习惯、目标和记录会变成未分区；对话和记忆移到总对话。课表与进行中的计时不受影响。删除后可立即撤销。'),
    ], [cancelButton(), h('button', { type: 'button', class: 'btn danger', onclick: () => {
      if ((ui.busy && ui.busySpace === current.id) || chatSession(current.id).parsing) return toast('请等待这个分区的回答或附件读取完成');
      const previousSpace = ui.space;
      if (ui.space === current.id) ui.space = null;
      if (undoable('分区已删除，内容已保留为未分区，对话移到总对话', () => commit(C.deleteSpace(app.state, current.id)))) closeDialog();
      else { ui.space = previousSpace; app.render(); }
    } }, '确认删除分区')]);
  }

  function openSpaceDialog(current) {
    let color = current ? current.color : C.SPACE_COLORS[app.state.spaces.length % C.SPACE_COLORS.length];
    const swatches = h('div', { class: 'swatches' }, C.SPACE_COLORS.map((c) =>
      h('button', { type: 'button', class: 'swatch' + (c === color ? ' on' : ''), style: 'background:' + c, 'aria-label': '颜色 ' + c,
        onclick: (e) => { color = c; swatches.querySelectorAll('.swatch').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); } })));
    const form = openDialog(current ? '编辑分区' : '新分区', [
      field('名称（例如一门课、一个项目）', h('input', { name: 'name', maxLength: 20, required: true, value: current ? current.name : '' })),
      field('这个分区用来做什么', h('select', { name: 'type' }, C.SPACE_TYPES.map((t) => h('option', { value: t.id, selected: t.id === (current ? current.type : 'study') }, t.name + '：' + t.hint)))),
      courseTitles().length ? field('对应课表里的哪门课（可以不选）', h('select', { name: 'course' }, h('option', { value: '' }, '不对应'),
        courseTitles().map((title) => h('option', { value: title, selected: !!current && current.course === title }, title)))) : null,
      field('颜色', swatches),
    ], [
      current ? h('button', { type: 'button', class: 'btn danger', onclick: () => openDeleteSpaceDialog(current) }, '删除分区') : null,
      h('span', { class: 'grow' }), cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        const name = form.name.value.trim();
        if (!name) return toast('请填写分区名称');
        if (app.state.spaces.some((x) => x.name === name && x !== current)) return toast('已经有同名分区');
        const ok = change((s) => {
          const target = current ? s.spaces.find((x) => x.id === current.id) : { id: C.uid('space') };
          Object.assign(target, { name, color, type: form.type.value });
          if (form.course && form.course.value) target.course = form.course.value; else delete target.course;
          if (!current) s.spaces.push(target);
        });
        if (ok) { closeDialog(); if (!current) { ui.space = app.state.spaces[app.state.spaces.length - 1].id; ui.mode = 'planner'; app.render(); } }
      } }, '保存'),
    ]);
    form.name.focus();
  }

  function openReflectionDialog(current) {
    const form = openDialog(current ? '修改反思' : '写一条反思', [
      field('日期', h('input', { name: 'date', type: 'date', value: current ? current.date : today() })),
      whenHelp(() => form, { kind: 'past' }),
      field('内容', h('textarea', { name: 'text', rows: 8, maxLength: 4000, value: current ? current.text : '' })),
    ], [
      current ? h('button', { type: 'button', class: 'btn danger', onclick: () => { undoable('反思已删除', () => change((s) => { s.reflections = s.reflections.filter((x) => x.id !== current.id); })); closeDialog(); } }, '删除') : null,
      h('span', { class: 'grow' }), cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        const text = form.text.value.trim();
        const date = C.validDate(form.date.value) ? form.date.value : today();
        if (!text) return toast('请写一点内容');
        const ok = change((s) => {
          if (current) Object.assign(s.reflections.find((x) => x.id === current.id), { text, date });
          else s.reflections.push({ id: C.uid('r'), date, text, at: Date.now(), source: 'user', spaceId: ui.space });
        });
        if (ok) closeDialog();
      } }, '保存'),
    ]);
    form.text.focus();
  }

  /* Adds a time record by hand, or corrects a saved one. */
  function openSessionDialog(session, preset = {}) {
    const taskId = session ? session.taskId : preset.taskId || '';
    const choices = app.state.tasks.filter((x) => !x.done || x.id === taskId).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 80);
    const form = openDialog(session ? '修改时间记录' : '补记一段时间', [
      field('做了什么', h('input', { name: 'title', maxLength: 150, value: session ? session.title : '', placeholder: '选了任务可以不填' })),
      field('关联的任务（可以不选）', h('select', { name: 'task' }, h('option', { value: '' }, '不关联'), choices.map((x) => h('option', { value: x.id, selected: x.id === taskId }, x.title.slice(0, 40))))),
      h('div', { class: 'row' },
        field('日期', h('input', { name: 'date', type: 'date', max: today(), value: session ? session.date : preset.date || today() })),
        field('分钟', h('input', { name: 'minutes', type: 'number', min: 1, max: 1440, value: session ? session.actual : 30 })),
        field('开始时间（可以留空）', h('input', { name: 'time', type: 'time', value: session ? session.startTime || '' : '' }))),
      whenHelp(() => form, { kind: 'past', time: true, minutes: true }),
      field('备注（可以留空）', h('textarea', { name: 'note', rows: 2, maxLength: 600, value: session ? session.note || '' : '' })),
      session && !session.manual ? h('p', { class: 'sub' }, '这是计时产生的记录（计划 ' + session.planned + ' 分钟）。改过之后，它不再用来估计你的实际速度。') : null,
    ], [
      session ? h('button', { type: 'button', class: 'btn danger', onclick: () => { undoable('时间记录已删除', () => change((s) => { s.sessions = s.sessions.filter((x) => x.id !== session.id); })); closeDialog(); } }, '删除') : null,
      h('span', { class: 'grow' }), cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        const values = { title: form.title.value, taskId: form.task.value || null, date: form.date.value, minutes: form.minutes.value, startTime: form.time.value, note: form.note.value };
        if (values.date > today()) return toast('不能补记还没到的日期');
        try { if (commit(session ? C.updateSession(app.state, session.id, values) : C.addSession(app.state, values, Date.now()))) closeDialog(); }
        catch (error) { toast(error.message); }
      } }, '保存'),
    ]);
    (session ? form.minutes : form.title).focus();
  }

  function openMemoryDialog(memory) {
    const form = openDialog('修改这条记忆', [
      field('助手每次回答前都会读到这句话', h('textarea', { name: 'text', rows: 4, maxLength: 300, value: memory.text })),
    ], [
      h('span', { class: 'grow' }), cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        const text = form.text.value.replace(/\s+/g, ' ').trim();
        if (!text) return toast('请写一点内容，或者关掉后直接删除这条');
        if (app.state.memory.some((x) => x.text === text && x.id !== memory.id)) return toast('已经有一条相同的记忆');
        if (change((s) => { Object.assign(s.memory.find((x) => x.id === memory.id), { text, source: 'user' }); })) closeDialog();
      } }, '保存'),
    ]);
    form.text.focus();
  }

  /* A tiny picture with digits in it, used to check whether a model can read images. */
  function probeImage() {
    const canvas = document.createElement('canvas');
    canvas.width = 240; canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 240, 96);
    ctx.fillStyle = '#111'; ctx.font = 'bold 56px sans-serif'; ctx.textBaseline = 'middle';
    ctx.fillText('4 2 7', 36, 50);
    return { mediaType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.9).split(',')[1] };
  }
})(window.TPlanApp);
