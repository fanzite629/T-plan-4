/* T计划 v4 核心规则 · import-v3：读取 T计划 v3 的导出文件。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { SPACE_COLORS, cleanMinutes, cleanText, emptyState, isObject, normalize, pad, uid, validDate,
    weekStart } = core;
  Object.assign(core, { convertV3 });
  /* ---------- reading a T计划 v3 export ----------
     v3 kept tasks, time records and notes in other shapes. This maps what has a home in v4 and
     reports what does not, so nothing is dropped silently. */
  const isV3Export = core.isV3Export = (o) => isObject(o) && o.app === 'tplan' && o.version === undefined && Array.isArray(o.tasks) && (Array.isArray(o.notes) || Array.isArray(o.trees) || o.planningVersion !== undefined);
  function convertV3(o) {
    const s = emptyState();
    const report = { tasks: 0, sessions: 0, reflections: 0, spaces: 0, weekPlans: 0, skippedTrees: Array.isArray(o.trees) ? o.trees.length : 0, skippedSessions: 0, skippedProposals: Array.isArray(o.proposals) ? o.proposals.length : 0 };
    const sections = isObject(o.settings) && Array.isArray(o.settings.taskSections) ? o.settings.taskSections.filter((x) => isObject(x) && typeof x.id === 'string' && typeof x.name === 'string' && x.name.trim()) : [];
    const spaceOf = {};
    for (const sec of sections) {
      let name = cleanText(sec.name, 20);
      for (let n = 2; s.spaces.some((x) => x.name === name); n++) name = cleanText(sec.name, 17) + ' ' + n;
      const sp = { id: uid('space'), name, color: SPACE_COLORS[s.spaces.length % SPACE_COLORS.length], type: 'study' };
      s.spaces.push(sp); spaceOf[sec.id] = sp.id; report.spaces++;
    }
    const taskSpace = {};
    for (const t of o.tasks) {
      if (!isObject(t) || !cleanText(t.title, 150)) continue;
      const task = { id: typeof t.id === 'string' && t.id ? 'v3_' + t.id : uid('t'), title: cleanText(t.title, 150), date: validDate(t.date) ? t.date : null, minutes: cleanMinutes(t.est, 30), spaceId: spaceOf[t.sectionId] || null,
        done: !!t.done, doneAt: t.done ? Number(t.doneAt) || null : null, createdAt: Number(t.createdAt) || Date.now(), origin: 'v3' };
      if (!task.date && validDate(t.week)) task.week = weekStart(t.week);
      if (typeof t.next === 'string' && t.next.trim()) task.next = cleanText(t.next, 300);
      taskSpace[t.id] = task;
      s.tasks.push(task); report.tasks++;
    }
    for (const x of Array.isArray(o.sessions) ? o.sessions : []) {
      const minutes = Math.round(Number(x && x.minutes));
      if (!isObject(x) || !validDate(x.date) || !(minutes >= 1 && minutes <= 1440)) { report.skippedSessions++; continue; }
      const task = taskSpace[x.taskId] || null;
      const startMs = Number(x.start);
      const started = Number.isFinite(startMs) && startMs > 1e11 ? new Date(startMs) : null;
      const title = cleanText(x.title, 150) || (task ? task.title : '未命名记录');
      const note = core.cardText(x.note, 600);
      // v3 did not keep a planned length per record, so these say nothing about pace: they are kept as reports of time spent.
      s.sessions.push({ id: uid('s'), taskId: task ? task.id : null, title, step: title, spaceId: task ? task.spaceId : null, planned: minutes, actual: minutes, date: x.date,
        hour: started ? started.getHours() : null, ...(started ? { startTime: pad(started.getHours()) + ':' + pad(started.getMinutes()) } : {}), endedAt: Number(x.end) || startMs || Date.now(), partial: false, manual: true, origin: 'v3', ...(note ? { note } : {}) });
      report.sessions++;
    }
    const addReflection = (date, text, at) => { const clean = core.cardText(text, 4000); if (validDate(date) && clean) { s.reflections.push({ id: uid('r'), date, text: clean, at: Number(at) || Date.now(), source: 'user' }); report.reflections++; } };
    for (const n of Array.isArray(o.notes) ? o.notes : []) if (isObject(n)) addReflection(n.date, n.text, n.at);
    for (const [key, entry] of Object.entries(isObject(o.reviewEntries) ? o.reviewEntries : {})) {
      const date = (String(key).match(/\d{4}-\d{2}-\d{2}/) || [])[0];
      if (isObject(entry)) addReflection(date, [entry.reflection, entry.next ? '下次从哪里继续：' + entry.next : ''].filter((x) => typeof x === 'string' && x.trim()).join('\n\n'), entry.updatedAt);
    }
    s.reflections.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
    for (const [week, plan] of Object.entries(isObject(o.weekPlans) ? o.weekPlans : {})) {
      if (!validDate(week) || !isObject(plan)) continue;
      const focus = core.cardText(Array.isArray(plan.focus) ? plan.focus.join('\n') : plan.focus, 400);
      const capacity = Number.isInteger(plan.capacityMin) && plan.capacityMin >= 0 && plan.capacityMin <= 10080 ? plan.capacityMin : null;
      if (focus || capacity !== null) { s.weekPlans[weekStart(week)] = { focus, capacity }; report.weekPlans++; }
    }
    const cap = Math.round(Number(isObject(o.settings) && o.settings.cap));
    if (cap >= 1 && cap <= 960) s.settings.prefs.dailyMinutes = cap;
    s.settings.prefs.onboarded = true;
    return { state: normalize(s), report };
  }
});
