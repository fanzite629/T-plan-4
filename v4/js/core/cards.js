/* T计划 v4 核心规则 · cards：考试与截止日期、复习卡片。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { MAX_STEPS, addDays, applyAction, cleanText, clone, sum, todayISO, uid, validateActions } = core;
  Object.assign(core, { addMemory, cardStats, deleteSpace, dueCards, editProposal, editTaskSteps, logMetric,
    newCard, resolveProposal, reviewCard, toggleTask, upcomingDates });
  /* ---------- key dates: exams and deadlines, counted down ---------- */
  const dayNumber = (date) => Math.round(new Date(date + 'T12:00:00').getTime() / 86400000);
  const daysBetween = core.daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
  /* Exams, deadlines and goal deadlines from today on, nearest first. `spaceId` undefined means everything. */
  function upcomingDates(state, today, spaceId) {
    const mine = (x) => spaceId === undefined || (x.spaceId || null) === spaceId;
    return [
      ...state.dates.filter((d) => d.date >= today && mine(d)).map((d) => ({ id: d.id, kind: 'date', title: d.title, date: d.date, time: d.time || null, place: d.place || '', spaceId: d.spaceId || null })),
      ...state.goals.filter((g) => g.deadline && g.deadline >= today && mine(g)).map((g) => ({ id: g.id, kind: 'goal', title: g.title, date: g.deadline, time: null, place: '', spaceId: g.spaceId || null })),
    ].map((x) => ({ ...x, daysLeft: daysBetween(today, x.date) })).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
  }

  /* ---------- review cards ----------
     One question, one answer. A remembered card comes back after 1, 2, 4, 7, 15, then 30 days; a
     forgotten one starts over tomorrow. Every answer is kept as a dated observation, so "has this
     been learned" rests on what the user actually recalled, not on time spent. */
  const CARD_INTERVALS = core.CARD_INTERVALS = [1, 2, 4, 7, 15, 30];
  const MAX_CARDS_PER_ACTION = core.MAX_CARDS_PER_ACTION = 30;
  const MAX_REVIEWS_KEPT = 40;
  const cardText = core.cardText = (value, max) => (typeof value === 'string' ? value.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');
  function newCard(fields, spaceId, now, origin) {
    return { id: uid('c'), front: cardText(fields.front, 300), back: cardText(fields.back, 800), spaceId: spaceId || null, createdAt: now, origin, stage: 0, due: todayISO(new Date(now)), reviews: [] };
  }
  function dueCards(state, today, spaceId) {
    return state.cards.filter((c) => c.due <= today && (spaceId === undefined || spaceId === null || c.spaceId === spaceId)).sort((a, b) => a.due.localeCompare(b.due) || a.createdAt - b.createdAt);
  }
  /* Records one answer and schedules the next showing. Returns a new state. */
  function reviewCard(state, cardId, remembered, now) {
    const s = clone(state);
    const card = s.cards.find((c) => c.id === cardId);
    if (!card) throw new Error('这张卡片已不存在');
    const today = todayISO(new Date(now));
    card.reviews.push({ at: now, date: today, ok: !!remembered, stage: card.stage });
    if (card.reviews.length > MAX_REVIEWS_KEPT) card.reviews = card.reviews.slice(-MAX_REVIEWS_KEPT);
    if (remembered) {
      card.due = addDays(today, CARD_INTERVALS[Math.min(card.stage, CARD_INTERVALS.length - 1)]);
      card.stage = Math.min(card.stage + 1, CARD_INTERVALS.length);
    } else {
      card.stage = 0;
      card.due = addDays(today, 1);
    }
    return s;
  }
  /* Facts about the cards, for the list header and the assistant. Recall is counted over the last 14 days. */
  function cardStats(state, today, spaceId) {
    const cards = state.cards.filter((c) => spaceId === undefined || spaceId === null || c.spaceId === spaceId);
    const since = addDays(today, -13);
    const recent = cards.flatMap((c) => c.reviews).filter((r) => r.date >= since);
    return {
      total: cards.length, dueToday: cards.filter((c) => c.due <= today).length, neverReviewed: cards.filter((c) => !c.reviews.length).length,
      steady: cards.filter((c) => c.stage >= 4).length, // remembered four times running: now a week or more apart
      recentAnswers: recent.length, recentRemembered: recent.filter((r) => r.ok).length,
    };
  }

  /* One number per day for a named measurement (weight, sleep hours...). A second value on the same day replaces the first. */
  function logMetric(s, a, now) {
    let metric = s.metrics.find((m) => m.name === a.name && (m.spaceId || null) === (a.spaceId || null)) || s.metrics.find((m) => m.name === a.name);
    if (!metric) {
      metric = { id: uid('k'), name: a.name, unit: a.unit || '', spaceId: a.spaceId || null, entries: [] };
      s.metrics.push(metric);
    }
    if (a.unit && !metric.unit) metric.unit = a.unit;
    const date = a.date || todayISO(new Date(now));
    metric.entries = metric.entries.filter((e) => e.date !== date).concat({ date, value: a.value }).sort((x, y) => x.date.localeCompare(y.date));
    return metric;
  }

  // Deleting a category preserves its contents and active timer; only the category link is removed.
  function deleteSpace(state, spaceId) {
    if (!state.spaces.some((sp) => sp.id === spaceId)) throw new Error('找不到这个分区');
    const s = clone(state);
    s.spaces = s.spaces.filter((sp) => sp.id !== spaceId);
    const detach = (value) => {
      if (!value || typeof value !== 'object') return;
      if (value.spaceId === spaceId) value.spaceId = null;
      for (const child of Object.values(value)) if (child && typeof child === 'object') detach(child);
    };
    for (const key of ['tasks', 'repeats', 'habits', 'goals', 'sessions', 'reflections', 'metrics', 'dates', 'cards', 'messages', 'memory']) detach(s[key]);
    return s;
  }

  function addMemory(s, text, now, source, spaceId) {
    const clean = cleanText(text, 300);
    if (!clean || s.memory.some((m) => m.text === clean && m.spaceId === spaceId)) return false;
    s.memory.push({ id: uid('m'), text: clean, at: now, source, ...(spaceId !== undefined ? { spaceId } : {}) });
    if (s.memory.length > 80) s.memory = s.memory.slice(-80);
    return true;
  }

  /* Applies a pending proposal attached to a message. Returns a new state; the input is untouched.
     Actions are re-validated against current data, so a proposal that went stale fails as a whole. */
  function resolveProposal(state, messageId, accept, now = Date.now()) {
    const s = clone(state);
    const message = s.messages.find((m) => m.id === messageId);
    if (!message || !message.proposal) throw new Error('找不到这份提议');
    const p = message.proposal;
    if (p.status !== 'pending') return s;
    if (!accept) { p.status = 'dismissed'; p.resolvedAt = now; return s; }
    const checked = validateActions(s, p.actions);
    if (checked.rejected.length) throw new Error('提议里的任务已经变化：' + checked.rejected[0] + '。请让助手重新提议。');
    const created = [];
    for (const action of checked.actions) applyAction(s, action, now, p.source, created);
    p.status = 'accepted';
    p.resolvedAt = now;
    p.created = created;
    return s;
  }

  /* Lets the user adjust the steps of a proposed task before confirming it. Returns a new state. */
  function editProposal(state, messageId, actionIndex, op) {
    const s = clone(state);
    const message = s.messages.find((m) => m.id === messageId);
    if (!message || !message.proposal || message.proposal.status !== 'pending') throw new Error('这份提议已经处理过了');
    const a = message.proposal.actions[actionIndex];
    if (a && a.type === 'add_reflection' && op.kind === 'text') {
      const text = String(op.text || '').trim().slice(0, 4000);
      if (!text) throw new Error('反思内容不能为空');
      a.text = text;
      message.proposal.edited = true;
      return s;
    }
    if (!a || a.type !== 'add_task') throw new Error('这一项不能修改');
    if (!a.steps) a.steps = [{ title: a.title, minutes: Math.min(180, a.minutes) }];
    editSteps(a.steps, op, s.settings.prefs.segment);
    a.minutes = sum(a.steps, (x) => x.minutes);
    message.proposal.edited = true;
    return s;
  }
  /* The step operations shared by a pending proposal and a task that is already on the list. */
  function editSteps(steps, op, segment) {
    const step = steps[op.step];
    if (op.kind !== 'add' && !step) throw new Error('这一步已经不存在');
    if (op.kind === 'minutes') step.minutes = Math.min(180, Math.max(5, step.minutes + op.delta));
    else if (op.kind === 'title') {
      const title = cleanText(op.title, 100);
      if (!title) throw new Error('步骤内容不能为空');
      step.title = title;
    } else if (op.kind === 'remove') {
      if (steps.length <= 1) throw new Error('至少保留一步');
      steps.splice(op.step, 1);
    } else if (op.kind === 'move') {
      const to = op.step + op.dir;
      if (to >= 0 && to < steps.length) steps.splice(to, 0, steps.splice(op.step, 1)[0]);
    } else if (op.kind === 'add') {
      if (steps.length >= MAX_STEPS) throw new Error('最多 ' + MAX_STEPS + ' 步');
      steps.push({ title: cleanText(op.title, 100) || '新的一步', minutes: segment || 25 });
    } else throw new Error('不支持的修改');
  }
  /* Adjusts the steps of a task after it was confirmed. Finished steps keep their place and length,
     and the step being timed cannot be removed or moved, so recorded sessions stay true. */
  function editTaskSteps(state, taskId, op) {
    const s = clone(state);
    const task = s.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('任务已不存在');
    if (task.done) throw new Error('任务已完成，不能再改分段');
    if (!task.steps) task.steps = [{ title: task.title, minutes: Math.min(180, task.minutes), done: false }];
    const target = task.steps[op.step];
    const structural = op.kind === 'remove' || op.kind === 'move';
    if (target && target.done && op.kind !== 'title') throw new Error('已完成的分段不能再改');
    if (op.kind === 'move' && task.steps[op.step + op.dir] && task.steps[op.step + op.dir].done) throw new Error('不能移到已完成的分段前面');
    if (structural && s.timer && s.timer.taskId === taskId) throw new Error('计时进行中，先结束计时再调整顺序或删除');
    editSteps(task.steps, op, s.settings.prefs.segment);
    for (const x of task.steps) x.done = !!x.done;
    task.minutes = sum(task.steps, (x) => x.minutes);
    return s;
  }

  /* Ticks a task done or not done. If its timer is running, the time worked so far is recorded
     first, so finishing by the checkbox leaves the same evidence as finishing by the timer. */
  function toggleTask(state, taskId, now) {
    const s = clone(state);
    const task = s.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('任务已不存在');
    let session = null;
    const timed = !!(s.timer && s.timer.taskId === taskId);
    task.done = !task.done;
    task.doneAt = task.done ? now : null;
    if (task.done && timed) {
      if (core.timerElapsed(s.timer, now) >= 60000) session = core.recordSession(s, now, false);
      s.timer = null;
    }
    return { state: s, session, wasTiming: task.done && timed };
  }
});
