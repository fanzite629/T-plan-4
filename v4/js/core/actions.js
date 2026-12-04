/* T计划 v4 核心规则 · actions：助手提议的动作：校验、确认、修改。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { MAX_ACTIONS, cleanMinutes, cleanTags, cleanText, isObject, pickSpace, taskFields, todayISO, uid,
    validDate, validTime } = core;
  Object.assign(core, { applyAction, validateActions });
  /* ---------- assistant actions ----------
     The assistant can only propose these. Nothing changes until the user confirms the proposal. */
  function validateActions(state, rawActions) {
    const accepted = [];
    const rejected = [];
    const list = Array.isArray(rawActions) ? rawActions.slice(0, MAX_ACTIONS) : [];
    for (const raw of list) {
      try {
        accepted.push(validateAction(state, raw));
      } catch (error) {
        rejected.push(error.message);
      }
    }
    return { actions: accepted, rejected };
  }

  function validateAction(state, a) {
    if (!isObject(a)) throw new Error('操作格式无效');
    const existing = (id) => {
      const t = state.tasks.find((x) => x.id === id);
      if (!t) throw new Error('引用的任务不存在');
      return t;
    };
    switch (a.type) {
      case 'add_task':
        return { type: 'add_task', ...taskFields(state, a) };
      case 'update_task': {
        const t = existing(a.taskId);
        const out = { type: 'update_task', taskId: t.id };
        if (a.title !== undefined) {
          out.title = cleanText(a.title, 150);
          if (!out.title) throw new Error('任务标题不能为空');
        }
        if (a.date !== undefined) out.date = validDate(a.date) ? a.date : null;
        if (a.minutes !== undefined) out.minutes = cleanMinutes(a.minutes, t.minutes);
        if (a.time !== undefined) out.time = validTime(a.time) ? a.time : null;
        if (a.tags !== undefined) out.tags = cleanTags(a.tags);
        if (Object.keys(out).length === 2) throw new Error('修改任务时没有给出新内容');
        return out;
      }
      case 'complete_task':
        return { type: 'complete_task', taskId: existing(a.taskId).id };
      case 'delete_task':
        return { type: 'delete_task', taskId: existing(a.taskId).id };
      case 'add_repeat': {
        const title = cleanText(a.title, 150);
        if (!title) throw new Error('重复任务缺少内容');
        // A proposal is checked again when it is confirmed, and by then it carries the rule itself.
        const read = isObject(a.rule) ? { ruleRaw: a.rule } : core.takeRepeat(typeof a.repeat === 'string' ? a.repeat : '', todayISO());
        if (!read || read.error) throw new Error('重复任务的 repeat 要写成「每天」「每周四」「每周一三五」「工作日」「每隔一天」「每月1号」这样');
        const rule = core.cleanRule({ ...read.ruleRaw, ...(validDate(a.start) ? { start: a.start } : {}), ...(validDate(a.until) ? { until: a.until } : {}) }, todayISO());
        if (!rule) throw new Error('重复规则不完整');
        return { type: 'add_repeat', title, minutes: cleanMinutes(a.minutes, 30), spaceId: pickSpace(state, a), tags: cleanTags(a.tags), rule, ...(validTime(a.time) ? { time: a.time } : {}) };
      }
      case 'add_habit': {
        const title = cleanText(a.title, 80);
        if (!title) throw new Error('习惯缺少名称');
        const perWeek = Math.round(Number(a.perWeek));
        return { type: 'add_habit', title, perWeek: perWeek >= 1 && perWeek <= 7 ? perWeek : 7, spaceId: pickSpace(state, a) };
      }
      case 'add_goal': {
        const title = cleanText(a.title, 150);
        if (!title) throw new Error('目标缺少名称');
        const spaceId = pickSpace(state, a);
        let budget = 40;
        const milestones = (Array.isArray(a.milestones) ? a.milestones : []).slice(0, 12).map((m) => {
          const name = cleanText(isObject(m) ? m.title : '', 120);
          if (!name) throw new Error('目标的阶段缺少名称');
          const tasks = (Array.isArray(m.tasks) ? m.tasks : []).slice(0, Math.max(0, budget)).map((t) => {
            const fields = taskFields(state, t, '阶段任务');
            if (spaceId || !fields.spaceId) fields.spaceId = spaceId; // tasks of a goal live in the goal's space
            return fields;
          });
          budget -= tasks.length;
          return { title: name, due: validDate(m.due) ? m.due : null, tasks };
        });
        if (!milestones.length) throw new Error('目标至少需要一个阶段');
        return { type: 'add_goal', title, deadline: validDate(a.deadline) ? a.deadline : null, spaceId, milestones };
      }
      case 'log_metric': {
        const name = cleanText(a.name, 30);
        const value = Number(a.value);
        if (!name) throw new Error('记录缺少名称');
        if (!Number.isFinite(value) || Math.abs(value) > 1e7) throw new Error('记录的数值无效');
        return { type: 'log_metric', name, value: Math.round(value * 100) / 100, unit: cleanText(a.unit, 10), date: validDate(a.date) ? a.date : null, spaceId: pickSpace(state, a) };
      }
      case 'add_reflection': {
        // Line breaks are kept: a reflection is the user's own writing, often transcribed from a photo.
        const text = typeof a.text === 'string' ? a.text.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000) : '';
        if (!text) throw new Error('反思内容为空');
        return { type: 'add_reflection', text, date: validDate(a.date) ? a.date : null, spaceId: pickSpace(state, a) };
      }
      case 'remember': {
        const text = cleanText(a.text, 300);
        if (!text) throw new Error('记忆内容为空');
        return { type: 'remember', text };
      }
      case 'log_time': {
        const minutes = Math.round(Number(a.minutes));
        if (!(minutes >= 1 && minutes <= 1440)) throw new Error('补记的时间需要是 1–1440 分钟');
        const task = a.taskId ? existing(a.taskId) : null;
        const title = cleanText(a.title, 150) || (task ? task.title : '');
        if (!title) throw new Error('补记缺少内容');
        return { type: 'log_time', title, minutes, date: validDate(a.date) ? a.date : null, taskId: task ? task.id : null, spaceId: task ? task.spaceId : pickSpace(state, a) };
      }
      case 'log_money': {
        const f = core.moneyFields({ ...a, date: validDate(a.date) ? a.date : todayISO() });
        return { type: 'log_money', kind: f.kind, amount: f.amount, category: f.category, note: f.note, date: validDate(a.date) ? a.date : null };
      }
      case 'add_date': {
        const title = cleanText(a.title, 80);
        if (!title) throw new Error('重要日期缺少名称');
        if (!validDate(a.date)) throw new Error('重要日期缺少有效的日期');
        const out = { type: 'add_date', title, date: a.date, place: cleanText(a.place, 40), spaceId: pickSpace(state, a) };
        if (validTime(a.time)) out.time = a.time;
        return out;
      }
      case 'add_cards': {
        const cards = (Array.isArray(a.cards) ? a.cards : []).slice(0, core.MAX_CARDS_PER_ACTION).map((c) => ({ front: core.cardText(c && c.front, 300), back: core.cardText(c && c.back, 800) })).filter((c) => c.front && c.back);
        if (!cards.length) throw new Error('复习卡片需要同时有问题和答案');
        return { type: 'add_cards', cards, spaceId: pickSpace(state, a) };
      }
      default:
        throw new Error('不支持的操作类型');
    }
  }

  function newTask(fields, now, origin, extra) {
    const task = { id: uid('t'), title: fields.title, date: fields.date, minutes: fields.minutes, spaceId: fields.spaceId, done: false, doneAt: null, createdAt: now, origin, ...extra };
    if (fields.time) task.time = fields.time;
    if (fields.tags && fields.tags.length) task.tags = cleanTags(fields.tags);
    if (fields.steps) task.steps = fields.steps.map((x) => ({ title: x.title, minutes: x.minutes, done: false }));
    return task;
  }

  function applyAction(s, a, now, origin, created) {
    if (a.type === 'add_task') {
      const task = newTask(a, now, origin);
      s.tasks.push(task);
      created.push(task.id);
    } else if (a.type === 'update_task') {
      const t = s.tasks.find((x) => x.id === a.taskId);
      for (const key of ['title', 'date', 'minutes', 'time']) if (a[key] !== undefined) t[key] = a[key];
      if (!t.date || !t.time) delete t.time;
      if (a.tags !== undefined) { if (a.tags.length) t.tags = a.tags; else delete t.tags; }
    } else if (a.type === 'complete_task') {
      const t = s.tasks.find((x) => x.id === a.taskId);
      if (!t.done) { t.done = true; t.doneAt = now; }
    } else if (a.type === 'delete_task') {
      s.tasks = s.tasks.filter((x) => x.id !== a.taskId);
      if (s.timer && s.timer.taskId === a.taskId) s.timer = null;
    } else if (a.type === 'add_repeat') {
      s.repeats.push({ id: uid('r'), title: a.title, minutes: a.minutes, spaceId: a.spaceId, tags: a.tags, rule: a.rule, madeUntil: null, createdAt: now, ...(a.time ? { time: a.time } : {}) });
      const made = core.materializeRepeats(s, todayISO(new Date(now)), now).state;
      s.tasks = made.tasks; s.repeats = made.repeats;
    } else if (a.type === 'add_habit') {
      s.habits.push({ id: uid('h'), title: a.title, perWeek: a.perWeek, spaceId: a.spaceId, log: {}, createdAt: now });
    } else if (a.type === 'add_goal') {
      const goal = { id: uid('g'), title: a.title, deadline: a.deadline, spaceId: a.spaceId, createdAt: now, origin, milestones: a.milestones.map((m) => ({ title: m.title, due: m.due })) };
      s.goals.push(goal);
      a.milestones.forEach((m, index) => m.tasks.forEach((fields) => {
        const task = newTask(fields, now, origin, { goalId: goal.id, milestone: index });
        s.tasks.push(task);
        created.push(task.id);
      }));
    } else if (a.type === 'log_metric') {
      core.logMetric(s, a, now);
    } else if (a.type === 'add_reflection') {
      s.reflections.push({ id: uid('r'), date: a.date || todayISO(new Date(now)), text: a.text, at: now, source: origin, spaceId: a.spaceId || null });
    } else if (a.type === 'remember') {
      core.addMemory(s, a.text, now, origin);
    } else if (a.type === 'log_time') {
      s.sessions.push(core.manualSession(s, { title: a.title, minutes: a.minutes, date: a.date || todayISO(new Date(now)), taskId: a.taskId, spaceId: a.spaceId }, now));
    } else if (a.type === 'log_money') {
      s.money.entries.push(core.moneyEntry({ ...a, date: a.date || todayISO(new Date(now)) }, now));
    } else if (a.type === 'add_date') {
      s.dates.push({ id: uid('d'), title: a.title, date: a.date, ...(a.time ? { time: a.time } : {}), place: a.place || '', spaceId: a.spaceId, createdAt: now });
    } else if (a.type === 'add_cards') {
      for (const c of a.cards) s.cards.push(core.newCard(c, a.spaceId, now, origin));
    }
  }
});
