/* T计划 v4 核心规则 · week：本周安排：改期、周重点与可投入时间。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { addDays, clone, planningPreferences, sum, validDate, weekStart } = core;
  Object.assign(core, { moveTask, setWeekPlan, weekSummary });
  /* ---------- the week: where each task sits, what the week is for, how much fits ---------- */
  /* Puts a task on a day, or into a week without a day. Its records and steps are left alone. */
  function moveTask(state, taskId, target) {
    const s = clone(state);
    const task = s.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('任务已不存在');
    if (validDate(target.date)) { task.date = target.date; delete task.week; }
    else if (validDate(target.week)) { task.date = null; task.week = weekStart(target.week); delete task.time; }
    else { task.date = null; delete task.week; delete task.time; }
    return s;
  }
  function setWeekPlan(state, monday, values) {
    const s = clone(state);
    const plan = { ...(s.weekPlans[monday] || {}) };
    if (values.focus !== undefined) plan.focus = core.cardText(values.focus, 400);
    if (values.capacity !== undefined) {
      const n = values.capacity === null || values.capacity === '' ? null : Math.round(Number(values.capacity));
      if (n !== null && !(n >= 0 && n <= 10080)) throw new Error('本周可投入请填 0–10080 分钟');
      plan.capacity = n;
    }
    s.weekPlans[monday] = plan;
    return s;
  }
  /* Planned minutes include finished tasks; recorded minutes come only from time records. They are
     different facts, so neither is subtracted from the other. */
  function weekSummary(state, monday) {
    const end = addDays(monday, 6);
    const plan = state.weekPlans[monday] || {};
    const dated = state.tasks.filter((t) => t.date && t.date >= monday && t.date <= end);
    const loose = state.tasks.filter((t) => !t.date && t.week === monday);
    const daily = planningPreferences(state.settings.prefs).dailyFocusMinutes;
    const capacity = plan.capacity != null ? plan.capacity : daily ? daily * 7 : null;
    const planned = sum(dated, (t) => t.minutes) + sum(loose, (t) => t.minutes);
    return {
      focus: plan.focus || '', capacity, capacityIsDefault: plan.capacity == null,
      scheduled: sum(dated, (t) => t.minutes), unscheduled: sum(loose, (t) => t.minutes), planned,
      recorded: sum(state.sessions.filter((x) => x.date >= monday && x.date <= end), (x) => x.actual),
      over: capacity != null && planned > capacity ? planned - capacity : 0,
    };
  }
});
