/* T计划 v4 核心规则 · history：长期视图与一段时间的回顾统计。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { addDays, sum, todayISO, weekStart } = core;
  Object.assign(core, { reviewSummary, trajectory });
  /* ---------- the longer view: recorded time by day, by week and by space ----------
     Facts only, read from the time records. `heat` is 20 weeks of days ending with this week,
     `weeks` the last 12 weekly totals, and `balance` compares where time went in the last four
     weeks with the four before, one axis per space. */
  function trajectory(state, today) {
    const monday = weekStart(today);
    const perDay = {};
    for (const x of state.sessions) perDay[x.date] = (perDay[x.date] || 0) + x.actual;
    const heatStart = addDays(monday, -19 * 7);
    const heat = Array.from({ length: 140 }, (_, i) => { const date = addDays(heatStart, i); return { date, minutes: date > today ? null : perDay[date] || 0 }; });
    const weeks = Array.from({ length: 12 }, (_, i) => {
      const start = addDays(monday, (i - 11) * 7);
      const days = Array.from({ length: 7 }, (_, d) => perDay[addDays(start, d)] || 0);
      return { monday: start, minutes: sum(days, (n) => n), activeDays: days.filter((n) => n > 0).length };
    });
    const bySpace = (from, to) => {
      const out = {};
      for (const x of state.sessions) if (x.date >= from && x.date <= to) { const key = state.spaces.some((sp) => sp.id === x.spaceId) ? x.spaceId : ''; out[key] = (out[key] || 0) + x.actual; }
      return out;
    };
    const recent = bySpace(addDays(today, -27), today);
    const previous = bySpace(addDays(today, -55), addDays(today, -28));
    const total = (key) => (recent[key] || 0) + (previous[key] || 0);
    let keys = [...state.spaces.map((sp) => sp.id), ''].filter((key) => total(key) > 0).sort((a, b) => total(b) - total(a));
    let other = null;
    if (keys.length > 7) { other = keys.slice(6); keys = keys.slice(0, 6); } // a radar stays readable up to about seven axes
    for (const sp of state.spaces) if (keys.length + (other ? 1 : 0) < 3 && !keys.includes(sp.id) && !(other || []).includes(sp.id)) keys.push(sp.id);
    const name = (key) => (key ? state.spaces.find((sp) => sp.id === key).name : '未分区');
    const axes = keys.map((key) => ({ id: key || null, name: name(key), recent: recent[key] || 0, previous: previous[key] || 0 }));
    if (other) axes.push({ id: 'other', name: '其他 ' + other.length + ' 个分区', recent: sum(other, (key) => recent[key] || 0), previous: sum(other, (key) => previous[key] || 0) });
    // The same comparison by tag, read from each record's task. A record counts toward every tag of its
    // task, so tags overlap and their shares can add up to more than the whole.
    let tags = null;
    if (state.tasks.some((t) => t.tags && t.tags.length)) {
      const taskTags = new Map(state.tasks.map((t) => [t.id, t.tags || []]));
      const tagsOf = (x) => taskTags.get(x.taskId) || [];
      const within = (from, to) => state.sessions.filter((x) => x.date >= from && x.date <= to);
      const rs = within(addDays(today, -27), today), ps = within(addDays(today, -55), addDays(today, -28));
      const count = (list) => {
        const out = {};
        for (const x of list) { const own = tagsOf(x); if (!own.length) out[''] = (out[''] || 0) + x.actual; for (const tag of own) out[tag] = (out[tag] || 0) + x.actual; }
        return out;
      };
      const rc = count(rs), pc = count(ps);
      const both = (k) => (rc[k] || 0) + (pc[k] || 0);
      let named = [...new Set([...Object.keys(rc), ...Object.keys(pc)])].filter((k) => k && both(k) > 0).sort((a, b) => both(b) - both(a) || a.localeCompare(b));
      let rest = [];
      if (named.length > 6) { rest = named.slice(5); named = named.slice(0, 5); }
      const restSet = new Set(rest);
      const once = (list) => sum(list.filter((x) => tagsOf(x).some((tag) => restSet.has(tag))), (x) => x.actual); // each record once, however many of these tags it has
      /** @type {Array<{ id: string, tag?: string, name: string, recent: number, previous: number }>} */
      const tagAxes = named.map((tag) => ({ id: tag, tag, name: '#' + tag, recent: rc[tag] || 0, previous: pc[tag] || 0 }));
      if (rest.length) tagAxes.push({ id: 'other', name: '其他 ' + rest.length + ' 个标签', recent: once(rs), previous: once(ps) });
      if (both('')) tagAxes.push({ id: 'none', name: '没有标签', recent: rc[''] || 0, previous: pc[''] || 0 });
      if (tagAxes.length) tags = { axes: tagAxes, recentTotal: sum(rs, (x) => x.actual), previousTotal: sum(ps, (x) => x.actual), overlap: [...rs, ...ps].some((x) => tagsOf(x).length > 1) };
    }
    return { heat, weeks, tags, balance: axes.length >= 3 ? { axes, recentTotal: sum(axes, (a) => a.recent), previousTotal: sum(axes, (a) => a.previous) } : null,
      recordedDays: Object.keys(perDay).filter((d) => d >= heatStart && d <= today && perDay[d] > 0).length };
  }

  /* ---------- the recap of one period: totals, the busiest weekday and hour, where the time went ----------
     Facts only. `series` is one entry per day, or per week when `bucket` is 'week'. `previous` is the
     recorded time of the equally long period just before, for comparison. */
  function reviewSummary(state, from, to, { bucket = 'day' } = {}) {
    const inRange = (d) => d >= from && d <= to;
    const sessions = state.sessions.filter((x) => inRange(x.date));
    const length = core.daysBetween(from, to) + 1;
    const days = Array.from({ length }, (_, i) => addDays(from, i));
    const perDay = {}, donePerDay = {};
    for (const x of sessions) perDay[x.date] = (perDay[x.date] || 0) + x.actual;
    const done = state.tasks.filter((t) => t.done && t.doneAt && inRange(todayISO(new Date(t.doneAt))));
    for (const t of done) { const d = todayISO(new Date(t.doneAt)); donePerDay[d] = (donePerDay[d] || 0) + 1; }
    const step = bucket === 'week' ? 7 : 1;
    const series = [];
    for (let i = 0; i < days.length; i += step) {
      const part = days.slice(i, i + step);
      series.push({ from: part[0], to: part[part.length - 1], minutes: sum(part, (d) => perDay[d] || 0), done: sum(part, (d) => donePerDay[d] || 0) });
    }
    const byWeekday = Array(7).fill(0); // Monday first
    for (const d of days) byWeekday[core.isoWeekday(d) - 1] += perDay[d] || 0;
    const byHour = {};
    for (const x of sessions) if (Number.isInteger(x.hour)) byHour[x.hour] = (byHour[x.hour] || 0) + x.actual;
    const peak = Object.entries(byHour).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0];
    const total = sum(sessions, (x) => x.actual);
    const taskOf = new Map(state.tasks.map((t) => [t.id, t]));
    const rank = new Map();
    for (const x of sessions) {
      const task = taskOf.get(x.taskId);
      const key = task ? task.id : 'title:' + (x.title || '');
      const row = rank.get(key) || { taskId: task ? task.id : null, title: task ? task.title : x.title || '没有标题的记录', spaceId: state.spaces.some((sp) => sp.id === x.spaceId) ? x.spaceId : null, minutes: 0, sessions: 0 };
      row.minutes += x.actual; row.sessions++;
      rank.set(key, row);
    }
    const tasks = [...rank.values()].sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title));
    const areas = [...state.spaces.map((sp) => ({ id: sp.id, name: sp.name, color: sp.color })), { id: null, name: '未分区', color: null }]
      .map((a) => { const mine = tasks.filter((t) => t.spaceId === a.id); return { ...a, minutes: sum(mine, (t) => t.minutes), tasks: mine.slice(0, 3).map((t) => t.title) }; })
      .filter((a) => a.minutes > 0).sort((a, b) => b.minutes - a.minutes);
    const best = days.reduce((b, d) => ((perDay[d] || 0) > b.minutes ? { date: d, minutes: perDay[d] } : b), { date: null, minutes: 0 });
    const top = Math.max(...byWeekday);
    return {
      from, to, length, total, sessions: sessions.length, activeDays: days.filter((d) => perDay[d] > 0).length, done: done.length,
      previous: sum(state.sessions.filter((x) => x.date >= addDays(from, -length) && x.date < from), (x) => x.actual),
      series, byWeekday, bestWeekday: top > 0 ? byWeekday.indexOf(top) : null, bestDay: best.date ? best : null,
      peakHour: peak ? { hour: Number(peak[0]), minutes: peak[1] } : null, areas, tasks: tasks.slice(0, 8),
    };
  }
});
