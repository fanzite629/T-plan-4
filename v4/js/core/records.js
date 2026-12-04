/* T计划 v4 核心规则 · records：手动补记和修改时间记录。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { cleanText, clone, uid, validDate, validTime } = core;
  Object.assign(core, { addSession, manualSession, updateSession, wrapUp });
  /* ---------- time records entered or corrected by hand ----------
     A timer session is an observation; a hand-entered one is the user's report. Both count as time
     spent, but only timer sessions say anything about pace against a plan, so manual ones are marked. */
  function sessionFields(s, f) {
    const minutes = Math.round(Number(f.minutes));
    if (!(minutes >= 1 && minutes <= 1440)) throw new Error('时间请填 1–1440 分钟');
    if (!validDate(f.date)) throw new Error('请选择日期');
    const task = f.taskId ? s.tasks.find((t) => t.id === f.taskId) : null;
    const title = cleanText(f.title, 150) || (task ? task.title : '');
    if (!title) throw new Error('请填写做了什么');
    return { title, minutes, date: f.date, taskId: task ? task.id : null, spaceId: task ? task.spaceId || null : s.spaces.some((x) => x.id === f.spaceId) ? f.spaceId : null,
      hour: validTime(f.startTime) ? Number(f.startTime.slice(0, 2)) : null, startTime: validTime(f.startTime) ? f.startTime : null, note: core.cardText(f.note, 600) };
  }
  function manualSession(s, f, now) {
    const v = sessionFields(s, f);
    return { id: uid('s'), taskId: v.taskId, title: v.title, step: v.title, spaceId: v.spaceId, planned: v.minutes, actual: v.minutes, date: v.date, hour: v.hour, ...(v.startTime ? { startTime: v.startTime } : {}), endedAt: now, partial: false, manual: true, ...(v.note ? { note: v.note } : {}) };
  }
  function addSession(state, f, now) {
    const s = clone(state);
    s.sessions.push(manualSession(s, f, now));
    return s;
  }
  /* Corrects a saved record. A timer session keeps its planned length; it is marked as edited. */
  function updateSession(state, id, f) {
    const s = clone(state);
    const x = s.sessions.find((y) => y.id === id);
    if (!x) throw new Error('这条记录已不存在');
    const v = sessionFields(s, f);
    Object.assign(x, { title: v.title, actual: v.minutes, date: v.date, taskId: v.taskId, spaceId: v.spaceId });
    if (x.manual) { x.planned = v.minutes; x.step = v.title; }
    else x.edited = true;
    if (v.startTime) { x.startTime = v.startTime; x.hour = v.hour; } else if (x.manual) { delete x.startTime; x.hour = null; }
    if (v.note) x.note = v.note; else delete x.note;
    return s;
  }
  /* What the user writes down when a sitting ends: what was done and where it got stuck go on the
     record of that sitting; where to pick up goes on the task, and is shown when it is next started. */
  function wrapUp(state, f) {
    const s = clone(state);
    const session = f.sessionId ? s.sessions.find((x) => x.id === f.sessionId) : null;
    const task = f.taskId ? s.tasks.find((x) => x.id === f.taskId) : null;
    const did = core.cardText(f.did, 600), stuck = core.cardText(f.stuck, 600), next = cleanText(f.next, 300);
    if (session) {
      if (did) session.note = did; else delete session.note;
      if (stuck) session.stuck = stuck; else delete session.stuck;
    }
    if (task) { if (next) task.next = next; else delete task.next; }
    return s;
  }
});
