/* T计划 v4 核心规则 · context：学习画像与发给模型的上下文。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { Timetable, addDays, cardStats, habitWeekCount, moneySummary, planningPreferences, sum, todayISO,
    upcomingDates, weekStart, weekSummary } = core;
  Object.assign(core, { assistantState, buildContext, buildProfile, history, median });
  /* ---------- learner profile ----------
     Computed from recorded facts only (sessions, task dates, one-click feedback). A figure is left
     out until there is enough evidence for it, so the assistant never plans from one data point. */
  const DAY_BLOCKS = [['早上', 6, 12], ['下午', 12, 18], ['晚上', 18, 23]];
  const blockOf = (hour) => (DAY_BLOCKS.find(([, from, to]) => hour >= from && hour < to) || ['深夜'])[0];
  function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  function buildProfile(state, today) {
    const sessions = state.sessions;
    const full = sessions.filter((x) => !x.partial && !x.manual && !x.edited); // only untouched timer sessions compare actual with planned
    const profile = { sessionsRecorded: sessions.length };
    const ratio = (list) => Math.round((sum(list, (x) => x.actual) / sum(list, (x) => x.planned)) * 100) / 100;
    if (full.length >= 3) {
      profile.actualVsPlanned = ratio(full);
      const bySpace = {};
      for (const sp of state.spaces) {
        const list = full.filter((x) => x.spaceId === sp.id);
        if (list.length >= 3) bySpace[sp.name] = ratio(list);
      }
      if (Object.keys(bySpace).length) profile.actualVsPlannedBySpace = bySpace;
      profile.typicalFocusMinutes = median(full.map((x) => x.actual));
    }
    if (sessions.length >= 5) {
      const blocks = {};
      for (const x of sessions) if (Number.isInteger(x.hour)) blocks[blockOf(x.hour)] = (blocks[blockOf(x.hour)] || 0) + x.actual;
      if (Object.keys(blocks).length) profile.focusMinutesByTimeOfDay = blocks; // manual records without a start time have no hour
    }
    const days = new Set(sessions.map((x) => x.date));
    if (days.size >= 3) profile.focusMinutesPerActiveDay = Math.round(sum(sessions, (x) => x.actual) / days.size);
    const from = addDays(today, -14);
    const dated = state.tasks.filter((t) => t.date && t.date >= from && t.date < today);
    if (dated.length >= 5) profile.last14Days = { planned: dated.length, done: dated.filter((t) => t.done).length };
    const feels = { easy: 0, ok: 0, hard: 0 };
    for (const t of state.tasks) if (feels[t.feel] !== undefined) feels[t.feel]++;
    if (feels.easy + feels.ok + feels.hard) profile.difficultyFeedback = feels;
    profile.overdueOpenTasks = state.tasks.filter((t) => !t.done && t.date && t.date < today).length;
    return profile;
  }

  /* ---------- assistant context ---------- */
  /* Everything the model is allowed to see. Facts only; the model is told not to invent the rest. */
  // The general planner can coordinate everything. A space only receives its own subject matter.
  function assistantState(state, thread) {
    if (thread == null) return state;
    const scoped = { ...state };
    for (const key of ['tasks', 'repeats', 'goals', 'habits', 'sessions', 'metrics', 'reflections', 'dates', 'cards']) {
      scoped[key] = state[key].filter((item) => item.spaceId === thread);
    }
    scoped.memory = state.memory.filter((m) => m.spaceId === thread || (m.spaceId === undefined && m.source === 'user'));
    return scoped;
  }

  /* `thread` scopes both conversation and planning material (null is the general chat). */
  function buildContext(state, today, text, thread) {
    const globalState = state;
    state = assistantState(state, thread);
    const current = state.spaces.find((sp) => sp.id === thread);
    const spaceName = (id) => (state.spaces.find((x) => x.id === id) || {}).name || null;
    const toDay = (ms) => todayISO(new Date(ms));
    const recentCutoff = addDays(today, -14);
    return {
      today,
      ...(current ? { currentSpace: current.name, currentSpaceType: current.type } : {}),
      ...(thread != null ? { busySlots: globalState.tasks.filter((t) => t.spaceId !== thread && !t.done && t.date >= today && t.date <= addDays(today, 13) && t.time).map((t) => ({ date: t.date, time: t.time, minutes: t.minutes })) } : {}),
      weekday: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(today + 'T12:00:00').getDay()],
      preferences: (({ railCompact, railFolded, listWidth, timerCompact, homeHidden, homeOrder, ...rest }) => rest)(state.settings.prefs), // layout choices mean nothing to the model
      planningPolicy: planningPreferences(state.settings.prefs),
      scheduledCourses: Timetable.events(state.schedule, today, addDays(today, 13)).map(e => ({ title: e.title, date: e.date, startTime: e.startTime, endTime: e.endTime, room: e.room })),
      profile: buildProfile(state, today),
      memory: state.memory.map((m) => m.text),
      spaces: state.spaces.map((x) => x.name),
      metrics: state.metrics.filter((m) => m.entries.length).map((m) => ({
        name: m.name, unit: m.unit, space: spaceName(m.spaceId), count: m.entries.length,
        first: m.entries[0], latest: m.entries[m.entries.length - 1],
      })),
      goals: state.goals.map((g) => {
        const tasks = state.tasks.filter((t) => t.goalId === g.id);
        return { title: g.title, deadline: g.deadline, milestones: g.milestones.map((m) => m.title), tasksDone: tasks.filter((t) => t.done).length, tasksTotal: tasks.length };
      }),
      openTasks: state.tasks.filter((t) => !t.done).slice(0, 200).map((t) => ({
        taskId: t.id, title: t.title, date: t.date, ...(t.time ? { time: t.time } : {}), ...(t.week ? { undatedInWeekOf: t.week } : {}), ...(t.next ? { continueFrom: t.next } : {}), minutes: t.minutes, space: spaceName(t.spaceId), ...(t.tags ? { tags: t.tags } : {}), ...(t.repeatId ? { fromRepeat: true } : {}), ...(t.note ? { note: t.note.slice(0, 200) } : {}),
        ...(t.steps ? { stepsDone: t.steps.filter((x) => x.done).length, stepsTotal: t.steps.length } : {}),
      })),
      recentlyDone: state.tasks.filter((t) => t.done && t.doneAt && toDay(t.doneAt) >= recentCutoff).slice(-60).map((t) => ({
        title: t.title, doneOn: toDay(t.doneAt), minutes: t.minutes, space: spaceName(t.spaceId), feel: t.feel || null,
      })),
      repeatingTasks: state.repeats.map((r) => ({ title: r.title, repeat: core.repeatLabel(r.rule), ...(r.time ? { time: r.time } : {}), minutes: r.minutes, space: spaceName(r.spaceId), ...(r.tags.length ? { tags: r.tags } : {}) })),
      tagsInUse: [...new Set(state.tasks.flatMap((t) => t.tags || []))].slice(0, 40),
      habits: state.habits.map((h) => ({ title: h.title, targetPerWeek: h.perWeek, doneThisWeek: habitWeekCount(h, today), doneToday: !!h.log[today] })),
      recentReflections: state.reflections.slice(-5).map((r) => ({ date: r.date, text: r.text.slice(0, 600) })),
      keyDates: upcomingDates(state, today).slice(0, 12).map((d) => ({ title: d.title, date: d.date, ...(d.time ? { time: d.time } : {}), daysLeft: d.daysLeft, kind: d.kind === 'goal' ? 'goalDeadline' : 'examOrDeadline', space: spaceName(d.spaceId) })),
      ...(state.cards.length ? { reviewCards: { ...cardStats(state, today), bySpace: state.spaces.map((x) => ({ space: x.name, ...cardStats(state, today, x.id) })).filter((x) => x.total).map((x) => ({ space: x.space, total: x.total, dueToday: x.dueToday })) } } : {}),
      ...(state.money.share ? { money: (() => { const m = moneySummary(state, today); return { currency: state.money.symbol, balance: m.balance, thisMonthIn: m.month.in, thisMonthOut: m.month.out, monthlyAllowance: state.money.monthly, allowanceLeft: m.budget ? m.budget.left : null, notSpentAfterAllThisMonth: m.month.saved }; })() } : {}),
      thisWeek: (() => { const w = weekSummary(globalState, weekStart(today)); return { focus: thread != null ? null : w.focus || null, capacityMinutes: w.capacity, plannedMinutes: w.planned, undatedMinutes: w.unscheduled, recordedMinutes: w.recorded }; })(),
      timerRunning: !!state.timer,
      history: state.messages.filter((m) => thread === undefined || (m.spaceId || null) === thread).slice(-12).map((m) => ({ role: m.role, text: m.text.slice(0, 1500) })),
      message: text,
    };
  }

  /* Detailed records for the get_history tool. */
  function history(state, today, days, thread) {
    state = assistantState(state, thread);
    const from = addDays(today, -Math.min(90, Math.max(1, Math.round(Number(days)) || 14)));
    return {
      from, to: today,
      sessions: state.sessions.filter((x) => x.date >= from).slice(-200).map((x) => ({ date: x.date, startHour: x.hour, task: x.title, step: x.step, planned: x.planned, actual: x.actual, partial: x.partial, ...(x.manual ? { enteredByHand: true } : {}), ...(x.note ? { did: x.note } : {}), ...(x.stuck ? { stuck: x.stuck } : {}) })),
      tasks: state.tasks.filter((t) => t.date && t.date >= from && t.date <= today).slice(-200).map((t) => ({ title: t.title, date: t.date, minutes: t.minutes, done: t.done, feel: t.feel || null })),
    };
  }
});
