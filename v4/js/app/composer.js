/* T计划 v4 界面 · composer：快速添加：一个聊天框添加课程、任务、日期和收支。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { C, T, commit, dateLabel, h, icon, minutesLabel, money, openDateDialog, openMoneyDialog,
    openRepeatList, openTaskDialog, plainDate, replaceContent, space, tagList, timetable, toast, today, ui,
    undoable } = app;
  Object.assign(app, { openComposer });
  /* ---------- quick add: one chat-style box for courses, tasks, dates and money ----------
     A line is typed from a template, read on the spot, and shown back as a card before anything
     is saved. Several lines at once become several cards. Nothing is written until "添加".
     N (or Ctrl+K) opens it from any page; Alt+1–4 switches what it adds. */
  const COMPOSER_MODES = [['course', '课程'], ['task', '任务'], ['date', '考试'], ['money', '记账']];
  const COMPOSER = {
    course: {
      title: '添加课程', noun: '门课', placeholder: '例如：自动控制原理 周四 1-2节 1-16周 @二东402 王老师',
      intro: '一行一门课，按下面的顺序写就行，顺序也可以打乱：\n课程名 · 星期 · 节次或钟点 · 周次 · @教室 · 某某老师\n周次不写就按整个学期；只上一次的课写具体日期。一次可以粘贴多行。',
      templates: [
        ['按节次', '自动控制原理 周四 1-2节 1-16周 @二东402 王老师'],
        ['按钟点', '传感器原理 周二 10:00-11:35 1-16周 @二中520'],
        ['单双周', '电路实验 周五 7-8节 2-16双周 @实验楼'],
        ['只上一次', '期中补课 ' + C.addDays(C.todayISO(), 4) + ' 14:00-15:35 @二东602'],
      ],
    },
    task: {
      title: '安排任务', noun: '项', placeholder: '例如：明天下午3点 复习单片机 40分钟 @学习 #考试',
      intro: '一行一件事，像发消息一样写：\n什么时候 · 做什么 · 多久 · @分区 · #标签\n开头写「每天」「每周四」「每周一三五」「每隔一天」「每月1号」就是重复任务，会自动排进接下来 7 天。时间和时长可以不写。',
      templates: [
        ['定时间', '明天下午3点 复习单片机 40分钟 #考试'],
        ['今天做', '今天 整理实验报告 30分钟 #作业'],
        ['每周重复', '每周四 交实验报告 30分钟 #作业'],
        ['每天重复', '每天晚上8点 背单词 20分钟 #英语'],
        ['不定日期', '买洗衣液 #生活'],
      ],
    },
    date: {
      title: '考试 / 截止', noun: '个日期', placeholder: '例如：操作系统期末考试 12月20日 9:00 @二东402',
      intro: '一行一个日期：是什么 · 哪天 · 几点（可以不写）· @地点（可以不写）\n名字里带上课程或分区的名字，会自动归到那个分区。倒计时显示在工作台和任务栏顶部。',
      templates: [
        ['考试', '操作系统期末考试 12月20日 9:00 @二东402'],
        ['作业截止', '实验报告截止 下周五 23:59'],
        ['报名', '六级报名截止 11月28日'],
      ],
    },
    money: {
      title: '记账', noun: '笔', placeholder: '例如：奶茶 15',
      intro: '一行一笔，写上金额就行：\n默认是支出；写「收到」「生活费」或开头写「+」是收入；写「忍住没买」放进存钱罐。\n可以带日期，例如「昨天 午饭 23」。类别是自动猜的（虚线框），记错了可以在收支页修改。',
      templates: [
        ['支出', '奶茶 15'],
        ['补记昨天', '昨天 打车 32'],
        ['收入', '收到生活费 1500'],
        ['忍住了', '忍住没买奶茶 15'],
      ],
    },
  };
  const composer = { mode: 'task', logs: { course: [], task: [], date: [], money: [] }, el: null };
  const pageMode = () => (ui.mode === 'timetable' ? 'course' : ui.mode === 'money' ? 'money' : 'task');
  function focusComposer() {
    const box = composer.el && composer.el.querySelector('.composer-input');
    if (!box) return;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }
  function switchComposer(mode) {
    composer.mode = mode;
    drawComposer(); // what was typed stays: it was probably meant for the kind just picked
    focusComposer();
  }
  function openComposer(mode, prefill = '') {
    composer.mode = mode || pageMode();
    if (!composer.el) {
      composer.el = h('dialog', { class: 'composer', 'aria-label': '快速添加' });
      composer.el.addEventListener('click', (e) => { if (e.target === composer.el) composer.el.close(); });
      composer.el.addEventListener('keydown', (e) => {
        if (!e.altKey || e.ctrlKey || e.metaKey || !/^Digit[1-4]$/.test(e.code)) return;
        e.preventDefault();
        switchComposer(COMPOSER_MODES[Number(e.code.slice(5)) - 1][0]);
      });
      document.body.append(composer.el);
    }
    drawComposer(prefill);
    if (!composer.el.open) composer.el.showModal();
    focusComposer();
  }
  // N anywhere outside a text box, or Ctrl+K (⌘K) even inside one, opens the box for the current page.
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || e.repeat) return;
    if ([...document.querySelectorAll('dialog[open]')].some((d) => d !== composer.el)) return;
    const editing = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
    const hot = ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k')
      || (!editing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n');
    if (!hot) return;
    e.preventDefault();
    if (composer.el && composer.el.open) focusComposer(); else openComposer(pageMode());
  });

  const fieldPill = (label, value, cls) => h('span', { class: 'cp-pill' + (cls ? ' ' + cls : '') }, h('small', {}, label), value);
  /* Reads the lines of one message into cards. Courses are checked against the timetable as it is now. */
  function readComposer(mode, text) {
    const lines = text.split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, 30);
    const t = today();
    if (mode === 'task') return lines.map((line) => { const r = C.parseTaskLine(app.state, line, t, ui.space); return { line, ...r, ok: !r.error }; });
    if (mode === 'date') return lines.map((line) => { const r = C.parseDateLine(app.state, line, t, ui.space); return { line, ...r, ok: !r.error }; });
    if (mode === 'money') return lines.map((line) => { const r = C.parseMoneyLine(line, t); return { line, ...r, ok: !r.error }; });
    const sched = T.normalize(app.state.schedule);
    const rows = lines.map((line) => T.fromLine(line, sched.settings));
    const p = T.preview(sched, rows);
    return rows.map((row, i) => {
      const r = p.records[i];
      const mine = T.expand(row, sched.settings);
      const clashes = r.errors.length ? [] : p.conflicts.filter((c) => mine.some((e) => T.key(e) === T.key(c.a)));
      return { line: lines[i], row, errors: r.errors, ok: !r.errors.length, value: r.value, count: r.occurrences, clashes };
    });
  }
  function courseCardView(item) {
    const v = item.value, row = item.row;
    const when = v.date ? plainDate(v.date) : v.weekday ? T.weekdayNames[v.weekday - 1] : null;
    return [
      h('strong', { class: 'cp-title' }, v.title || '（没有课程名）'),
      h('div', { class: 'cp-pills' },
        when ? fieldPill(v.date ? '日期' : '星期', when) : null,
        v.startTime ? fieldPill('时间', v.startTime + '–' + v.endTime + (row.periods ? '（第 ' + row.periods + ' 节）' : '')) : row.periods ? fieldPill('节次', '第 ' + row.periods + ' 节') : null,
        !v.date && row.weeks ? fieldPill('周次', row.weeks + ' 周' + (row.weeksDefaulted ? '（没写，按整个学期）' : ''), row.weeksDefaulted ? 'guess' : '') : null,
        v.room ? fieldPill('教室', v.room) : null, v.teacher ? fieldPill('教师', v.teacher) : null),
      item.errors.length ? h('p', { class: 'cp-error' }, item.errors.join('；'))
        : h('p', { class: 'cp-ok' }, '会排进 ' + item.count + ' 次课' + (item.clashes.length ? ' · 与已有安排有 ' + item.clashes.length + ' 处时间重叠' : '')),
    ];
  }
  const minutesPill = (minutes, given) => fieldPill('时长', minutesLabel(minutes) + (given ? '' : '（默认）'), given ? '' : 'guess');
  function taskCardView(item) {
    if (item.repeat) {
      const r = item.repeat, sp = space(r.spaceId);
      const next = C.nextOccurrences(r.rule, today(), 3);
      const now = C.nextOccurrences(r.rule, today(), 8).filter((d) => d <= C.addDays(today(), C.REPEAT_AHEAD)).length;
      return [
        h('strong', { class: 'cp-title' }, icon('repeat'), r.title),
        h('div', { class: 'cp-pills' },
          fieldPill('重复', C.repeatLabel(r.rule), 'key'),
          r.rule.start > today() ? fieldPill('开始', dateLabel(r.rule.start)) : null,
          r.time ? fieldPill('时间', r.time) : null,
          minutesPill(r.minutes, item.minutesGiven),
          sp ? fieldPill('分区', sp.name) : null, tagList(r.tags)),
        next.length ? h('p', { class: 'cp-ok' }, '接下来：' + next.map(dateLabel).join('、') + (now ? ' · 先排好 7 天内的 ' + now + ' 次，之后每天自动补上' : ' · 7 天内没有，到时候会自动排上'))
          : h('p', { class: 'cp-error' }, '结束日期之前一次也没有'),
        item.unknownSpace ? h('p', { class: 'cp-error' }, '没有叫「' + item.unknownSpace + '」的分区，先放在' + (sp ? '「' + sp.name + '」' : '不分区') + '。') : null,
      ];
    }
    const t = item.task, sp = space(t.spaceId);
    return [
      h('strong', { class: 'cp-title' }, t.title),
      h('div', { class: 'cp-pills' },
        fieldPill('日期', t.date ? dateLabel(t.date) : '未定日期', t.date ? '' : 'guess'),
        t.time ? fieldPill('开始', t.time) : null,
        minutesPill(t.minutes, item.minutesGiven),
        sp ? fieldPill('分区', sp.name) : null, tagList(t.tags)),
      item.unknownSpace ? h('p', { class: 'cp-error' }, '没有叫「' + item.unknownSpace + '」的分区，先放在' + (sp ? '「' + sp.name + '」' : '不分区') + '。') : null,
    ];
  }
  function dateCardView(item) {
    const d = item.item, sp = space(d.spaceId);
    return [
      h('strong', { class: 'cp-title' }, d.title),
      h('div', { class: 'cp-pills' },
        fieldPill('日期', dateLabel(d.date)), d.time ? fieldPill('时间', d.time) : null, d.place ? fieldPill('地点', d.place) : null,
        sp ? fieldPill('分区', sp.name + (item.spaceFromTitle ? '（按名字猜的）' : ''), item.spaceFromTitle ? 'guess' : '') : null),
      h('p', { class: 'cp-ok' }, item.daysLeft === 0 ? '就是今天' : '还有 ' + item.daysLeft + ' 天'),
    ];
  }
  const MONEY_KIND = { in: '收入', out: '支出', saved: '忍住没花' };
  function moneyCardView(item) {
    const e = item.entry;
    return [
      h('strong', { class: 'cp-title' }, e.note || e.category),
      h('div', { class: 'cp-pills' },
        fieldPill('类型', MONEY_KIND[e.kind], 'kind-' + e.kind),
        fieldPill('金额', h('span', { class: 'amt ' + (e.kind === 'saved' ? 'piggy' : e.kind) }, (e.kind === 'in' ? '+' : e.kind === 'out' ? '−' : '') + money(e.amount))),
        fieldPill('类别', e.category, 'guess'),
        fieldPill('日期', dateLabel(e.date))),
    ];
  }
  function cardView(mode, item) {
    if (mode === 'course') return courseCardView(item);
    if (!item.ok) return [h('strong', { class: 'cp-title' }, item.title || item.line), h('p', { class: 'cp-error' }, item.error)];
    return mode === 'task' ? taskCardView(item) : mode === 'date' ? dateCardView(item) : moneyCardView(item);
  }
  function addFromComposer(msg) {
    const mode = msg.mode;
    if (mode === 'course') {
      const items = readComposer('course', msg.items.map((x) => x.line).join('\n')); // the timetable may have changed since the card was shown
      const rows = items.filter((x) => x.ok).map((x) => x.row);
      if (!rows.length) return toast('没有能添加的课程');
      try {
        const next = C.clone(app.state);
        next.schedule = T.applyImport(app.state.schedule, rows, '快速添加');
        const count = T.preview(app.state.schedule, rows).added.length;
        if (undoable('已排进 ' + count + ' 次课', () => commit(next))) { msg.done = rows.length + ' 门课已加入课表，共 ' + count + ' 次课'; drawComposer(); }
      } catch (error) { toast(error.message); }
      return;
    }
    const ok = msg.items.filter((x) => x.ok);
    if (!ok.length) return toast('没有能添加的内容');
    let next = C.clone(app.state), label, done;
    try {
      if (mode === 'task') {
        const tasks = ok.filter((x) => x.task).map((x) => x.task);
        const rules = ok.filter((x) => x.repeat).map((x) => x.repeat);
        for (const t of tasks) next.tasks.push({ id: C.uid('t'), title: t.title, date: t.date, minutes: t.minutes, spaceId: t.spaceId, done: false, doneAt: null, createdAt: Date.now(), origin: 'user', ...(t.time ? { time: t.time } : {}), ...(t.tags.length ? { tags: t.tags } : {}) });
        for (const r of rules) next = C.addRepeat(next, r, today(), Date.now());
        const parts = [tasks.length ? tasks.length + ' 件事' : '', rules.length ? rules.length + ' 个重复任务' : ''].filter(Boolean).join('和 ');
        label = '已添加 ' + parts;
        done = parts + '已加入任务列表' + (rules.length ? '；重复任务已排进接下来 7 天' : '');
      } else if (mode === 'date') {
        for (const x of ok) next.dates.push({ id: C.uid('d'), createdAt: Date.now(), ...x.item });
        label = '已记下 ' + ok.length + ' 个日期';
        done = ok.length + ' 个日期已加入倒计时';
      } else {
        for (const x of ok) next = C.addMoney(next, x.entry, Date.now());
        label = '已记 ' + ok.length + ' 笔';
        done = ok.length + ' 笔已记入收支';
      }
    } catch (error) { return toast(error.message); }
    if (undoable(label, () => commit(next))) { msg.done = done; drawComposer(); }
  }
  function sendComposer(text) {
    const mode = composer.mode;
    if (!text.trim()) return;
    composer.logs[mode].push({ role: 'user', text }, { role: 'bot', mode, items: readComposer(mode, text), text });
    drawComposer('');
  }
  function drawComposer(prefill) {
    const mode = composer.mode, conf = COMPOSER[mode], log = composer.logs[mode];
    const sched = T.normalize(app.state.schedule).settings;
    const needsTerm = mode === 'course' && (!T.dateOK(sched.semesterStart) || !sched.periods.length);
    const old = composer.el.querySelector('.composer-input');
    const draft = prefill !== undefined && prefill !== null ? prefill : old ? old.value : '';
    const input = h('textarea', { class: 'composer-input', rows: 1, maxLength: 3000, value: draft, placeholder: conf.placeholder, 'aria-label': conf.title,
      oninput: () => { grow(); hint(); },
      onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendComposer(input.value); } } });
    const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(160, input.scrollHeight) + 'px'; };
    // A live reading of the line being typed, so a mistake shows before it is sent.
    const live = h('div', { class: 'composer-live', 'aria-live': 'polite' });
    const hint = () => {
      const line = input.value.split('\n').filter((x) => x.trim()).pop() || '';
      if (!line.trim()) return live.replaceChildren(h('span', { class: 'sub' }, '回车发送 · Shift+回车换行 · Alt+1–4 切换 · 在任何页面按 N 打开这里'));
      const item = readComposer(mode, line)[0];
      const pills = cardView(mode, item).find((n) => n && n.classList && n.classList.contains('cp-pills'));
      const error = item.ok ? null : mode === 'course' ? item.errors[0] : item.error;
      live.replaceChildren(...[h('span', { class: 'sub' }, '识别为：'), pills, error ? h('span', { class: 'cp-error' }, error) : null].filter(Boolean));
    };
    /* When finished, timed tasks have run long or short of their plans, the card offers a length that fits the record. */
    const estimateRow = (msg, item) => {
      if (msg.mode !== 'task' || !item.ok || item.kept) return null;
      const target = item.task || item.repeat;
      if (item.adjusted) return h('p', { class: 'cp-ok' }, '已按你的记录改成 ' + minutesLabel(target.minutes));
      const sug = C.suggestMinutes(app.state, target.minutes, target.spaceId);
      if (!sug) return null;
      const where = sug.scope === 'space' && space(target.spaceId) ? '「' + space(target.spaceId).name + '」里' : '';
      return h('div', { class: 'cp-estimate' }, icon('clock'),
        h('span', {}, '按你的记录，' + where + '用计时做完的 ' + sug.tasks + ' 个任务，实际用时大约是计划的 ' + sug.factor + ' 倍。这件事可能要 ' + minutesLabel(sug.minutes) + '。'),
        h('button', { class: 'btn outline slim', onclick: () => { target.minutes = sug.minutes; item.minutesGiven = true; item.adjusted = true; drawComposer(); } }, '改成 ' + minutesLabel(sug.minutes)),
        h('button', { class: 'text-btn', onclick: () => { item.kept = true; drawComposer(); } }, '不用'));
    };
    const bubble = (msg, i) => {
      if (msg.role === 'user') return h('div', { class: 'cp-msg me' }, h('div', { class: 'cp-bubble' }, msg.text));
      const good = msg.items.filter((x) => x.ok).length, noun = COMPOSER[msg.mode].noun;
      const clashes = msg.mode === 'course' && msg.items.some((x) => x.clashes && x.clashes.length);
      const single = msg.mode === 'task' && msg.items.length === 1 && msg.items[0].task ? msg.items[0].task : null;
      return h('div', { class: 'cp-msg bot' }, h('div', { class: 'cp-bubble' },
        h('p', {}, good === msg.items.length ? '读到了 ' + msg.items.length + ' ' + noun + '，看一下对不对：' : '有 ' + (msg.items.length - good) + ' 行没读懂，标红的地方可以改了再发：'),
        msg.items.map((item) => h('div', { class: 'cp-card' + (item.ok ? '' : ' bad') }, cardView(msg.mode, item), msg.done ? null : estimateRow(msg, item))),
        msg.done ? h('p', { class: 'cp-done' }, icon('check'), msg.done)
          : h('div', { class: 'cp-actions' },
            good ? h('button', { class: 'btn dark slim', onclick: () => addFromComposer(msg) }, clashes ? '仍然添加' : good === msg.items.length ? '添加' : '添加能读懂的 ' + good + ' ' + noun) : null,
            h('button', { class: 'btn outline slim', onclick: () => { log.splice(i - 1, 2); drawComposer(msg.text); focusComposer(); } }, '改一下'),
            single ? h('button', { class: 'btn ghost slim', title: '用完整的表单继续填写（分段、继续点等）', onclick: () => { composer.el.close(); openTaskDialog(null, { title: single.title, date: single.date || '', time: single.time || '', minutes: single.minutes, space: single.spaceId || '', next: '', tags: single.tags }); } }, '详细填写') : null)));
    };
    const links = {
      course: [['学期与节次', () => timetable.settings(() => drawComposer())], ['导入课表文件', () => { composer.el.close(); timetable.openImport(); }]],
      task: [['重复任务' + (app.state.repeats.length ? '（' + app.state.repeats.length + '）' : ''), () => openRepeatList()], ['用表单', () => { composer.el.close(); openTaskDialog(null); }]],
      date: [['用表单', () => { composer.el.close(); openDateDialog(null); }]],
      money: [['用表单', () => { composer.el.close(); openMoneyDialog(null); }]],
    }[mode];
    const switcher = h('div', { class: 'segmented slim composer-switch', role: 'tablist', 'aria-label': '添加什么' }, COMPOSER_MODES.map(([key, label], n) =>
      h('button', { role: 'tab', 'aria-selected': String(mode === key), class: mode === key ? 'on' : '', title: label + '（Alt+' + (n + 1) + '）', onclick: () => switchComposer(key) }, label)));
    const scroll = h('div', { class: 'composer-log' },
      h('div', { class: 'cp-msg bot' }, h('div', { class: 'cp-bubble intro' }, h('p', {}, conf.intro),
        needsTerm ? h('p', { class: 'cp-error' }, '还没有设置学期第 1 周和每节课的时间：按节次写的课需要它，按钟点写的课和具体日期的课不需要。', h('button', { class: 'text-btn', onclick: () => timetable.settings(() => drawComposer()) }, ' 去设置 ›')) : null)),
      log.map(bubble));
    replaceContent(composer.el,
      h('header', { class: 'composer-head' }, h('h2', {}, conf.title), switcher, h('span', { class: 'grow' }),
        log.length ? h('button', { class: 'text-btn', onclick: () => { composer.logs[mode] = []; drawComposer(); } }, '清空') : null,
        links.map(([label, run]) => h('button', { class: 'text-btn', onclick: run }, label)),
        h('button', { class: 'icon-btn', 'aria-label': '关闭', onclick: () => composer.el.close() }, icon('close'))),
      scroll,
      h('footer', { class: 'composer-foot' },
        h('div', { class: 'composer-templates' }, h('span', { class: 'sub' }, '模板'), conf.templates.map(([label, text]) =>
          h('button', { class: 'cp-template', title: text, onclick: () => { input.value = text; grow(); hint(); input.focus(); } }, h('b', {}, label), h('span', {}, text)))),
        h('div', { class: 'composer-box' }, input, h('button', { class: 'send', 'aria-label': '发送', onclick: () => sendComposer(input.value) }, icon('send'))),
        live));
    requestAnimationFrame(() => { grow(); scroll.scrollTop = scroll.scrollHeight; });
    hint();
  }
})(window.TPlanApp);
