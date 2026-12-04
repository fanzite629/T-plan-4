/* T计划 v4 核心规则 · timer：习惯打卡与分段计时。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { addDays, clone, planningPreferences, sum, todayISO, uid, weekStart } = core;
  Object.assign(core, { extendTimer, finishStep, habitWeekCount, pauseTimer, recordSession, resumeTimer,
    startTimer, stopTimer, timerElapsed, timerView });
  /* ---------- habits ---------- */
  function habitWeekCount(habit, anyDateInWeek) {
    const start = weekStart(anyDateInWeek);
    let count = 0;
    for (let i = 0; i < 7; i++) if (habit.log[addDays(start, i)]) count++;
    return count;
  }

  /* ---------- segmented timer ----------
     The timer walks through a task's steps one at a time. Time is derived from timestamps, so a
     reload or a sleeping tab never loses or invents minutes. Every finished step becomes a session:
     the factual record that the profile below is computed from. */
  function timerElapsed(timer, now) {
    return timer.acc + (timer.phase === 'running' ? Math.max(0, now - timer.lastAt) : 0);
  }
  function timerView(state, now) {
    const timer = state.timer;
    if (!timer) return null;
    const task = state.tasks.find((t) => t.id === timer.taskId);
    const step = task.steps[timer.step];
    const elapsedMs = timerElapsed(timer, now);
    const remainingMs = step.minutes * 60000 - elapsedMs;
    return { task, step, index: timer.step, total: task.steps.length, elapsedMs, remainingMs, due: remainingMs <= 0, running: timer.phase === 'running' };
  }
  function startTimer(state, taskId, now) {
    if (state.timer) throw new Error('已经有一个计时在进行，请先结束它');
    const s = clone(state);
    const task = s.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('任务已不存在');
    if (task.done) throw new Error('这个任务已经完成了');
    if (!task.date) task.date = todayISO(new Date(now)); // work started today belongs on today's list
    if (!task.steps) task.steps = core.splitIntoSteps(task.minutes, planningPreferences(s.settings.prefs).segment, task.title).map(step => ({ ...step, done: false }));
    let index = task.steps.findIndex((x) => !x.done);
    if (index < 0) { task.steps.forEach((x) => { x.done = false; }); index = 0; }
    s.timer = { taskId, step: index, phase: 'running', acc: 0, lastAt: now, startedAt: now };
    return s;
  }
  function pauseTimer(state, now) {
    const s = clone(state);
    if (s.timer && s.timer.phase === 'running') { s.timer.acc = timerElapsed(s.timer, now); s.timer.phase = 'paused'; }
    return s;
  }
  function resumeTimer(state, now) {
    const s = clone(state);
    if (s.timer && s.timer.phase === 'paused') { s.timer.lastAt = now; s.timer.phase = 'running'; }
    return s;
  }
  function extendTimer(state, minutes = 5) {
    const s = clone(state);
    if (!s.timer) return s;
    const task = s.tasks.find((t) => t.id === s.timer.taskId);
    const step = task.steps[s.timer.step];
    if (!task.estimate) task.estimate = task.minutes; // what was planned before any time was added, kept for comparing with what it really took
    step.minutes = Math.min(180, step.minutes + minutes);
    task.minutes = sum(task.steps, (x) => x.minutes);
    return s;
  }
  function recordSession(s, now, partial) {
    const view = timerView(s, now);
    const actual = Math.max(1, Math.round(view.elapsedMs / 60000));
    const session = {
      id: uid('s'), taskId: view.task.id, title: view.task.title, step: view.step.title, spaceId: view.task.spaceId,
      planned: view.step.minutes, actual, date: todayISO(new Date(now)), hour: new Date(now - view.elapsedMs).getHours(), endedAt: now, partial: !!partial,
    };
    s.sessions.push(session);
    return session;
  }
  /* Ends the current step and moves to the next one. The last step completes the task. */
  function finishStep(state, now) {
    if (!state.timer) throw new Error('没有正在进行的计时');
    const s = clone(state);
    // Under a minute means the step was skipped, not worked on: it is no evidence about the user's pace.
    const session = timerElapsed(s.timer, now) >= 60000 ? recordSession(s, now, false) : null;
    const task = s.tasks.find((t) => t.id === s.timer.taskId);
    task.steps[s.timer.step].done = true;
    const next = task.steps.findIndex((x) => !x.done);
    if (next >= 0) {
      s.timer = { ...s.timer, step: next, phase: 'running', acc: 0, lastAt: now };
      return { state: s, session, finishedTask: null };
    }
    task.done = true;
    task.doneAt = now;
    s.timer = null;
    return { state: s, session, finishedTask: task.id };
  }
  /* Stops without finishing the step. A minute or more of work is still recorded, marked partial. */
  function stopTimer(state, now) {
    const s = clone(state);
    if (!s.timer) return s;
    if (timerElapsed(s.timer, now) >= 60000) recordSession(s, now, true);
    s.timer = null;
    return s;
  }
});
