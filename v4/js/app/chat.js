/* T计划 v4 界面 · chat：对话：消息、提议卡片、附件与发送。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, Agent, C, Files, STARTERS_BY_TYPE, answerOnboarding, answers, change, chatSession, commit,
    dateLabel, fileChip, fileStack, h, icon, inThread, minutesLabel, modelName, plainDate, platform,
    preferredStarters, replaceContent, say, space, timeLabel, toast, today, ui, undoable, whenLabel } = app;
  Object.assign(app, { addFiles, renderChat, send });
  /* ---------- chat ---------- */
  function taskSummary(a) {
    const sp = a.spaceId ? ' · ' + (space(a.spaceId) || {}).name : '';
    return whenLabel(a) + ' · ' + minutesLabel(a.minutes) + sp + (a.tags && a.tags.length ? ' · ' + a.tags.map((x) => '#' + x).join(' ') : '');
  }
  const stepList = (steps) => h('ol', { class: 'steps' }, steps.map((s, i) => h('li', {}, h('span', { class: 'num' }, i + 1 + '.'), h('span', { class: 'step-title' }, s.title), h('span', { class: 'sub' }, s.minutes + ' 分钟'))));
  /* The same list with controls: rename, change minutes, reorder, remove, add. */
  function editableSteps(message, index, a) {
    const steps = a.steps || [{ title: a.title, minutes: a.minutes }];
    const edit = (op) => { try { commit(C.editProposal(app.state, message.id, index, op)); } catch (error) { toast(error.message); } };
    const mini = (label, glyph, onclick, disabled) => h('button', { class: 'mini', 'aria-label': label, title: label, onclick, disabled }, icon(glyph));
    const isEditing = (i) => app.editing && app.editing.message === message.id && app.editing.action === index && app.editing.step === i;
    const titleInput = (s, i) => h('input', {
      class: 'step-input', value: s.title, maxLength: 100, 'aria-label': '第 ' + (i + 1) + ' 步的内容',
      onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { app.editing = null; app.render(); } },
      onblur: (e) => { if (!app.editing) return; app.editing = null; if (e.target.value.trim() && e.target.value.trim() !== s.title) edit({ kind: 'title', step: i, title: e.target.value }); else app.render(); },
    });
    return h('div', { class: 'steps-edit' },
      h('ol', { class: 'steps' }, steps.map((s, i) => h('li', {},
        h('span', { class: 'num' }, i + 1 + '.'),
        isEditing(i) ? titleInput(s, i) : h('button', { class: 'step-title editable', title: '点击修改', onclick: () => { app.editing = { message: message.id, action: index, step: i }; app.render(); } }, s.title),
        h('span', { class: 'step-tools' },
          mini('减少 5 分钟', 'minus', () => edit({ kind: 'minutes', step: i, delta: -5 }), s.minutes <= 5),
          h('span', { class: 'step-min' }, s.minutes + ' 分'),
          mini('增加 5 分钟', 'plus', () => edit({ kind: 'minutes', step: i, delta: 5 })),
          mini('上移', 'up', () => edit({ kind: 'move', step: i, dir: -1 }), i === 0),
          mini('删除这一步', 'close', () => edit({ kind: 'remove', step: i }), steps.length <= 1))))),
      h('div', { class: 'steps-foot' },
        h('button', { class: 'pill soft', onclick: () => edit({ kind: 'add' }) }, icon('plus'), '加一步'),
        h('span', { class: 'sub' }, '共 ' + minutesLabel(steps.reduce((n, s) => n + s.minutes, 0)) + ' · 点文字可以修改')));
  }
  function actionItem(a, index, message) {
    const name = (id) => (app.state.tasks.find((t) => t.id === id) || {}).title || '（任务已不存在）';
    const line = (kind, title, meta, extra) => h('li', {},
      h('div', { class: 'p-line' }, h('span', { class: 'tag t-' + a.type }, kind), h('span', { class: 'p-title' }, title), meta ? h('span', { class: 'sub' }, meta) : null), extra);
    if (a.type === 'add_task') return line('新任务', a.title, taskSummary(a), message.proposal.status === 'pending' ? editableSteps(message, index, a) : a.steps ? stepList(a.steps) : null);
    if (a.type === 'update_task') {
      const parts = [];
      if (a.title !== undefined) parts.push('改名为「' + a.title + '」');
      if (a.date !== undefined) parts.push('改到 ' + dateLabel(a.date));
      if (a.time !== undefined) parts.push(a.time ? '开始时间 ' + a.time : '去掉开始时间');
      if (a.minutes !== undefined) parts.push('时长 ' + minutesLabel(a.minutes));
      if (a.tags !== undefined) parts.push(a.tags.length ? '标签改为 ' + a.tags.map((x) => '#' + x).join(' ') : '去掉标签');
      return line('修改', name(a.taskId), parts.join(' · '));
    }
    if (a.type === 'complete_task') return line('完成', name(a.taskId));
    if (a.type === 'delete_task') return line('删除', name(a.taskId));
    if (a.type === 'add_repeat') return line('重复任务', a.title, C.repeatLabel(a.rule) + (a.time ? ' ' + a.time : '') + ' · ' + minutesLabel(a.minutes) + (a.spaceId ? ' · ' + (space(a.spaceId) || {}).name : '') + (a.tags.length ? ' · ' + a.tags.map((x) => '#' + x).join(' ') : ''),
      h('p', { class: 'sub' }, '接下来：' + (C.nextOccurrences(a.rule, today(), 3).map(dateLabel).join('、') || '结束日期之前一次也没有')));
    if (a.type === 'add_habit') return line('新习惯', a.title, '每周 ' + a.perWeek + ' 次');
    if (a.type === 'add_goal') {
      return line('新目标', a.title, a.deadline ? '截止 ' + plainDate(a.deadline) : '', h('div', { class: 'goal-plan' }, a.milestones.map((m) => h('div', { class: 'milestone' },
        h('div', { class: 'milestone-title' }, m.title, m.due ? h('span', { class: 'sub' }, ' · ' + plainDate(m.due) + ' 前') : null),
        h('ul', {}, m.tasks.map((t) => h('li', {}, h('span', {}, t.title), h('span', { class: 'sub' }, taskSummary(t) + (t.steps ? ' · ' + t.steps.length + ' 段' : '')))))))));
    }
    if (a.type === 'add_reflection') {
      const pending = message.proposal.status === 'pending';
      return line('反思', a.date ? dateLabel(a.date) : '今天', pending ? '可以先改正识别错的字' : '', pending
        ? h('textarea', { class: 'reflection-edit', rows: Math.min(12, a.text.split('\n').length + 2), maxLength: 4000, value: a.text, 'aria-label': '反思内容',
          onchange: (e) => { try { commit(C.editProposal(app.state, message.id, index, { kind: 'text', text: e.target.value })); } catch (error) { toast(error.message); } } })
        : h('p', { class: 'reflection-text' }, a.text));
    }
    if (a.type === 'log_money') return line({ in: '收入', out: '支出', saved: '忍住没花' }[a.kind], a.note || a.category, app.money(a.amount) + ' · ' + a.category + ' · ' + (a.date ? dateLabel(a.date) : '今天'));
    if (a.type === 'log_time') return line('补记', a.title, minutesLabel(a.minutes) + ' · ' + (a.date ? dateLabel(a.date) : '今天'));
    if (a.type === 'add_date') return line('日期', a.title, plainDate(a.date) + (a.time ? ' ' + a.time : '') + (a.place ? ' · ' + a.place : '') + ' · ' + (C.daysBetween(today(), a.date) >= 0 ? '还有 ' + C.daysBetween(today(), a.date) + ' 天' : '已经过去'));
    if (a.type === 'add_cards') return line('卡片', a.cards.length + ' 张复习卡片', a.spaceId ? (space(a.spaceId) || {}).name : '', h('ol', { class: 'card-preview' }, a.cards.map((c) => h('li', {}, h('span', {}, c.front), h('small', {}, c.back)))));
    if (a.type === 'log_metric') return line('记录', a.name + ' ' + a.value + (a.unit ? ' ' + a.unit : ''), a.date ? dateLabel(a.date) : '今天');
    return line('记住', a.text);
  }
  function proposalCard(message) {
    const p = message.proposal;
    const status = { pending: '等待你确认 · 还没有写入', accepted: '已确认并写入', dismissed: '已放弃' }[p.status];
    const canTime = p.startTimer && !app.state.timer && p.actions.some((a) => a.type === 'add_task');
    const resolve = (accept, withTimer) => {
      try {
        let next = C.resolveProposal(app.state, message.id, accept);
        if (accept && withTimer) {
          const created = next.messages.find((m) => m.id === message.id).proposal.created.map((id) => next.tasks.find((t) => t.id === id));
          const first = created.find((t) => t.steps) || created[0];
          if (first) next = C.startTimer(next, first.id, Date.now());
        }
        if (!accept || withTimer) { if (commit(next) && accept) { app.openFloating(); toast('已写入，计时开始'); } }
        else undoable('已写入', () => commit(next));
      } catch (error) { toast(error.message); }
    };
    return h('div', { class: 'proposal ' + p.status },
      h('div', { class: 'proposal-head' }, h('strong', {}, '提议 · ' + p.actions.length + ' 项'), h('span', { class: 'sub' }, (p.edited ? '你修改过 · ' : '') + status)),
      h('ul', { class: 'p-list' }, p.actions.map((a, i) => actionItem(a, i, message))),
      p.status === 'pending' ? h('div', { class: 'proposal-actions' },
        canTime ? h('button', { class: 'btn dark', onclick: () => resolve(true, true) }, icon('play'), '确认并开始计时') : null,
        h('button', { class: canTime ? 'btn outline slim' : 'btn dark', onclick: () => resolve(true, false) }, canTime ? '只确认' : '确认写入'),
        h('button', { class: 'btn ghost', onclick: () => resolve(false) }, '放弃')) : null);
  }
  function chooseOption(option) {
    if (ui.busy) return;
    if (option.pref) return answerOnboarding(option);
    if (option.go === 'timetable') { ui.mode = 'timetable'; return app.render(); }
    if (option.go === 'model') return app.openSettings('model');
    if (option.feel) {
      return change((s) => {
        const task = s.tasks.find((t) => t.id === option.feel.taskId);
        if (task) task.feel = option.feel.value;
        s.messages.push({ id: C.uid('msg'), role: 'user', text: option.label, at: Date.now(), spaceId: ui.space });
        say(s, { easy: '记下了。下次类似的内容我会安排得紧一些。', ok: '记下了，这个节奏适合你。', hard: '记下了。下次类似的内容我会拆得更小，时间留得更多。' }[option.feel.value]);
      });
    }
    send(option.label);
  }
  /* A form the assistant can ask with: pick options, optionally add a note, send once. */
  function questionCard(m, isLast) {
    const live = isLast && !m.answered && !ui.busy;
    if (!answers.has(m.id)) answers.set(m.id, { picks: m.questions.map(() => []), note: '' });
    const draft = answers.get(m.id);
    const ready = () => draft.picks.every((p) => p.length) || draft.note.trim();
    const submit = () => {
      if (!ready()) return toast('请先选择，或者写一句补充');
      const lines = m.questions.map((q, i) => (draft.picks[i].length ? q.question + ' ' + draft.picks[i].join('、') : null)).filter(Boolean);
      if (draft.note.trim()) lines.push(draft.note.trim());
      answers.delete(m.id);
      if (change((s) => { s.messages.find((x) => x.id === m.id).answered = true; })) send(lines.join('\n'));
    };
    return h('div', { class: 'ask' + (live ? '' : ' closed') },
      m.questions.map((q, i) => h('fieldset', { class: 'ask-q', disabled: !live },
        h('legend', {}, h('span', { class: 'num' }, i + 1 + '.'), q.question, q.multi ? h('span', { class: 'sub' }, ' 可多选') : null),
        h('div', { class: 'ask-options' }, q.options.map((option) => {
          const on = draft.picks[i].includes(option);
          return h('button', { class: 'pill pick' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => {
            draft.picks[i] = q.multi ? (on ? draft.picks[i].filter((x) => x !== option) : [...draft.picks[i], option]) : (on ? [] : [option]);
            app.render();
          } }, on ? icon('check') : null, option);
        })))),
      live ? h('div', { class: 'ask-foot' },
        h('input', { class: 'ask-note', placeholder: '想补充的话写在这里（可以不写）', maxLength: 300, value: draft.note,
          oninput: (e) => { draft.note = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) submit(); } }),
        h('button', { class: 'btn dark', onclick: submit }, '发送')) : h('span', { class: 'sub' }, m.answered ? '已回答' : '已跳过'));
  }
  function messageRow(m, isLast) {
    const mine = m.role === 'user';
    return h('div', { class: 'msg ' + (mine ? 'mine' : 'theirs') },
      h('div', { class: 'msg-meta' }, h('strong', {}, mine ? '你' : '规划助手'), h('span', {}, timeLabel(m.at)),
        m.source === 'local' && m.proposal ? h('span', { class: 'chip' }, '本地模式') : null,
        m.toolCalls ? h('span', { class: 'chip' }, '读取了 ' + m.toolCalls + ' 次资料') : null),
      m.attachments ? (m.attachments.length > 1 ? fileStack(m.id, m.attachments) : h('div', { class: 'files' }, m.attachments.map((f) => fileChip(f)))) : null,
      m.text ? h('div', { class: 'bubble' + (m.error ? ' error' : '') }, m.text) : null,
      !mine && m.text && !m.error ? h('div', { class: 'message-tools' },
        h('button', { onclick: () => app.studio.pin('chat', m.id, '对话 · ' + timeLabel(m.at), m.text) }, '放到工作室'),
        h('button', { onclick: () => app.studio.writePreview(today() + ' 对话整理', '> 来源：T计划助手回答，请核对内容。\n\n' + m.text) }, '保存到 Obsidian'),
        h('button', { onclick: () => app.studio.handoffDialog(m.text) }, '交接给助手')) : null,
      m.learned ? h('div', { class: 'learned' }, icon('brain'), '已记住：' + m.learned.join('；')) : null,
      m.proposal ? proposalCard(m) : null,
      m.questions ? questionCard(m, isLast) : null,
      isLast && m.options && !ui.busy ? h('div', { class: 'options' }, m.options.map((o) => h('button', { class: 'pill option', onclick: () => chooseOption(o) }, o.label))) : null);
  }
  function renderChat() {
    const model = modelName();
    const busyHere = ui.busy && ui.busySpace === ui.space;
    const thread = app.state.messages.filter(inThread);
    const last = thread.length - 1;
    const previous = $('#chatScroll');
    const offset = previous ? previous.scrollTop : 0;
    const chatKey = ui.space + ':' + thread.length + ':' + ui.busy + ':' + ui.busyText;
    const scroller = h('div', { class: 'chat-scroll', id: 'chatScroll' },
      thread.map((m, i) => messageRow(m, i === last)),
      !thread.length && !busyHere ? h('div', { class: 'welcome' },
        h('h3', {}, space(ui.space) ? '在「' + space(ui.space).name + '」里想推进什么？' : (app.state.settings.prefs.name ? app.state.settings.prefs.name + '，' : '') + '今天想推进什么？'),
        h('p', { class: 'sub' }, '告诉我你的任务、目标或者困难，也可以把课件、图片拖进来。我会先看你的安排和记录，再提出修改，你确认之后才会写入。'),
        h('div', { class: 'starters' }, (space(ui.space) ? STARTERS_BY_TYPE[space(ui.space).type] : preferredStarters()).map((text) => h('button', { class: 'pill soft', onclick: () => send(text) }, text)))) : null,
      busyHere ? h('div', { class: 'msg theirs' }, h('div', { class: 'bubble typing', role: 'status' }, h('i'), h('i'), h('i'), ui.busyText ? h('span', { class: 'sub' }, ui.busyText) : null)) : null);
    const input = h('textarea', {
      id: 'composer', rows: 2, maxLength: 4000, value: ui.draft,
      placeholder: model ? '说说你想做什么，或把课件、图片、代码文件拖进来' : '本地模式：例如「单片机 2小时」。连接模型后可以读课件',
      oninput: (e) => { ui.draft = e.target.value; updateSend(); },
      onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } },
      onpaste: (e) => { const files = [...(e.clipboardData ? e.clipboardData.files : [])]; if (files.length) { e.preventDefault(); addFiles(files); } },
    });
    const picker = h('input', { type: 'file', multiple: true, hidden: true, onchange: (e) => { addFiles(e.target.files); e.target.value = ''; } });
    const main = $('#main');
    const here = space(ui.space);
    replaceContent(main,
      h('header', { class: 'main-head' },
        h('div', {}, h('h2', {}, here ? here.name + ' · 规划助手' : '规划助手'), h('p', { class: 'sub' }, (here ? '这个分区自己的对话 · ' : '总对话 · ') + (model ? '模型：' + model : '本地模式，还没有连接 AI 模型'))),
        h('div', { class: 'head-actions' },
          h('button', { class: 'pill soft', onclick: () => app.openSettings('memory') }, icon('note'), h('span', {}, '记忆 ' + C.assistantState(app.state, ui.space).memory.length + ' 条')),
          !model ? h('button', { class: 'pill soft', onclick: () => app.openSettings('model') }, icon('plus'), h('span', {}, '连接模型')) : null)),
      scroller,
      h('div', { class: 'composer' },
        ui.attachments.length || ui.parsing ? h('div', { class: 'files' },
          ui.attachments.map((f) => fileChip(f, () => { ui.attachments = ui.attachments.filter((x) => x !== f); app.render(); })),
          ui.parsing ? h('span', { class: 'file-chip' }, '正在读取文件…') : null) : null,
        input,
        h('div', { class: 'composer-bar' },
          h('button', { class: 'icon-btn small', 'aria-label': '添加文件', title: '添加课件、图片或代码文件', onclick: () => picker.click() }, icon('clip')), picker,
          h('button', { class: 'pill soft connector-trigger', onclick: () => app.studio.openConnectorDialog() }, icon('pop'), '连接器'),
          h('span', { class: 'sub grow' }, ui.busy && !busyHere ? '另一段对话正在回答，完成后可发送' : here ? '新建的任务和目标会放进「' + here.name + '」' : '助手只会提议，你确认后才写入'),
          busyHere && ui.abort ? h('button', { class: 'send stop', 'aria-label': '停止回答', title: '停止回答', onclick: () => ui.abort.abort() }, icon('stop'))
            : h('button', { class: 'send', id: 'send', 'aria-label': '发送', onclick: () => send() }, icon('send')))),
      h('div', { class: 'drop-hint' }, icon('file'), '松开，把文件交给助手'));
    updateSend();
    scroller.scrollTop = previous && chatKey === app.lastChatKey ? offset : scroller.scrollHeight;
    app.lastChatKey = chatKey;
    const stepInput = main.querySelector('.step-input');
    if (stepInput) { stepInput.focus(); stepInput.select(); }
  }
  function updateSend() {
    const button = $('#send');
    if (button) button.disabled = ui.busy || ui.parsing > 0 || !(ui.draft.trim() || ui.attachments.length);
  }

  async function addFiles(fileList) {
    if (ui.mode === 'timetable') { app.timetable.openImport(fileList); return; }
    if (ui.mode === 'home' || ui.mode === 'week' || ui.mode === 'review' || ui.mode === 'money') { ui.mode = 'planner'; ui.space = null; } // files go to the general chat
    const files = [...fileList].slice(0, 6);
    if (!files.length) return;
    const session = chatSession(); // parsing may finish after the user switches space
    if (files.some((f) => /课表|课程表|timetable|schedule/i.test(f.name))) toast('这像是课表。聊天里只会当作资料读，不会排进日程', { label: '去课表导入', run: () => {
      session.attachments = session.attachments.filter((x) => !files.some((f) => f.name === x.name));
      ui.mode = 'timetable'; app.render(); app.timetable.openImport(files);
    } });
    session.parsing += files.length;
    app.render();
    for (const file of files) {
      try {
        const parsed = await Files.parseFile(file);
        if (!parsed.image) session.library.set(parsed.name, parsed);
        session.attachments = session.attachments.filter((x) => x.name !== parsed.name).concat(parsed);
      } catch (error) {
        toast(file.name + '：' + error.message);
      }
      session.parsing--;
      app.render();
    }
    const box = $('#composer');
    if (box) box.focus();
  }

  const TOOL_LABELS = {
    read_attachment: (a) => '正在读取 ' + (a.name || '附件') + '…',
    get_history: () => '正在查看你的记录…',
  };
  async function send(preset) {
    const attachments = preset ? [] : ui.attachments;
    const pictures = attachments.filter((f) => f.image);
    const text = (preset || ui.draft).trim() || (pictures.length ? '请读一下图片里的内容，并帮我记录下来。' : attachments.length ? '请根据这些文件帮我安排学习。' : '');
    if (!text || ui.busy) return;
    if (pictures.length) {
      if (!modelName()) return toast('读图片需要先连接 AI 模型');
      if (!platform.canSeeImages) return toast('桌面版暂时不能发送图片');
      if (app.state.settings.agent.vision === false) return toast('测试时这个模型不能识图。请在设置里换一个能识图的模型。');
    }
    const threadSpace = ui.space; // fixed now: the reply belongs to the conversation it was asked in, even if the user switches space meanwhile
    const library = new Map(chatSession(threadSpace).library);
    const context = C.buildContext(app.state, today(), text, threadSpace);
    if (threadSpace) { context.currentSpace = space(threadSpace).name; context.currentSpaceType = space(threadSpace).type; }
    const sent = { id: C.uid('msg'), role: 'user', text, at: Date.now(), spaceId: threadSpace };
    if (attachments.length) sent.attachments = attachments.map((f) => ({ name: f.name, kind: f.kind, units: f.units, ...(f.thumb ? { thumb: f.thumb } : {}) }));
    if (!change((s) => s.messages.push(sent))) return;
    if (!preset) { ui.draft = ''; ui.attachments = []; }
    const useModel = !!modelName();
    let answer;
    let error = null;
    let stopped = false;
    const control = useModel ? new AbortController() : null;
    ui.abort = control;
    ui.busy = true;
    ui.busySpace = threadSpace;
    ui.busyText = '';
    app.render();
    try {
      if (useModel) {
        answer = await Agent.run({
          context, attachments, library,
          signal: control.signal,
          chat: (system, user, images) => platform.chat(app.state.settings.agent, system, user, images, undefined, control.signal),
          tools: {
            get_history: (a) => C.history(app.state, today(), a.days, threadSpace),
          },
          onStep: (name, args) => { ui.busyText = (TOOL_LABELS[name] || (() => '正在查资料…'))(args); app.render(); },
        });
      } else {
        answer = C.localReply(text, today(), app.state.settings.prefs);
      }
    } catch (e) {
      if (e.name === 'AbortError') stopped = true; else error = e.message;
    }
    ui.busy = false;
    ui.abort = null;
    change((s) => {
      const now = Date.now();
      if (stopped) { s.messages.push({ id: C.uid('msg'), role: 'assistant', at: now, source: 'local', spaceId: threadSpace, text: '已停止这次回答，没有写入任何内容。' }); return; }
      const message = { id: C.uid('msg'), role: 'assistant', at: now, source: useModel ? 'ai' : 'local', spaceId: threadSpace, text: error || answer.reply };
      if (error) { message.error = true; s.messages.push(message); return; }
      // Inside a space, everything new goes to that space; the model's own choice only counts in the general chat.
      const withSpace = answer.actions.map((a) => (a && typeof a === 'object' && threadSpace ? { ...a, spaceId: threadSpace } : a));
      const checked = C.validateActions(C.assistantState(s, threadSpace), withSpace);
      // Memory notes are saved right away (they are easy to review and delete); everything else waits for confirmation.
      const notes = [...answer.memory, ...checked.actions.filter((a) => a.type === 'remember').map((a) => a.text)];
      const learned = notes.filter((note) => C.addMemory(s, note, now, message.source, threadSpace));
      if (learned.length) message.learned = learned;
      const actions = checked.actions.filter((a) => a.type !== 'remember');
      if (actions.length) message.proposal = { status: 'pending', source: message.source, actions, startTimer: answer.startTimer };
      if (checked.rejected.length) message.text += '\n（有 ' + checked.rejected.length + ' 项提议格式不对，已忽略。）';
      if (answer.questions.length) message.questions = answer.questions;
      else if (answer.options.length) message.options = answer.options.map((label) => ({ label }));
      if (answer.toolCalls) message.toolCalls = answer.toolCalls;
      s.messages.push(message);
      if (s.messages.length > 400) s.messages = s.messages.slice(-400);
    });
  }
})(window.TPlanApp);
