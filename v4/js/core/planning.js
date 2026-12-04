/* T计划 v4 核心规则 · planning：标签管理、按记录估时、快速添加、空闲时段与重新安排。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { MAX_ACTIONS, MAX_STEPS, Timetable, addDays, cleanMinutes, cleanTags, cleanText, clone,
    daysBetween, median, pad, parseLine, parseMoney, planningPreferences, readWhen, sum, takeTags,
    upcomingDates } = core;
  Object.assign(core, { applySpread, deleteTag, estimateFactor, freeSlots, localReply, parseDateLine,
    parseMoneyLine, renameTag, splitIntoSteps, spreadTasks, suggestMinutes });
  /* ---------- tags across all tasks ----------
     Renaming to a name that is already in use merges the two. Both reach the repeat rules as well. */
  function renameTag(state, from, to) {
    const next = cleanTags([to])[0];
    if (!next) throw new Error('新的标签名不能为空');
    const s = clone(state);
    const swap = (tags) => cleanTags(tags.map((tag) => (tag === from ? next : tag)));
    for (const t of s.tasks) if (t.tags && t.tags.includes(from)) t.tags = swap(t.tags);
    for (const r of s.repeats) if (r.tags.includes(from)) r.tags = swap(r.tags);
    return s;
  }
  function deleteTag(state, tag) {
    const s = clone(state);
    for (const t of s.tasks) if (t.tags && t.tags.includes(tag)) { t.tags = t.tags.filter((x) => x !== tag); if (!t.tags.length) delete t.tags; }
    for (const r of s.repeats) r.tags = r.tags.filter((x) => x !== tag);
    return s;
  }

  /* ---------- how long things really take ----------
     For finished tasks that were timed: recorded time over the time first planned. The middle value
     of those ratios is used, so one runaway task does not decide it. A space answers for itself once
     it has five such tasks; otherwise all spaces together; with fewer than five in all, nothing. */
  const ESTIMATE_MIN_TASKS = 5;
  function estimateFactor(state, spaceId = null) {
    const timed = {};
    for (const x of state.sessions) if (x.taskId && !x.manual) timed[x.taskId] = (timed[x.taskId] || 0) + x.actual;
    const rows = state.tasks.filter((t) => t.done && timed[t.id]).map((t) => ({ spaceId: t.spaceId || null, ratio: timed[t.id] / (t.estimate || t.minutes) })).filter((x) => x.ratio > 0.1 && x.ratio < 10);
    const own = spaceId ? rows.filter((x) => x.spaceId === spaceId) : [];
    const used = own.length >= ESTIMATE_MIN_TASKS ? own : rows;
    if (used.length < ESTIMATE_MIN_TASKS) return null;
    return { factor: Math.round(median(used.map((x) => x.ratio)) * 100) / 100, tasks: used.length, scope: used === own ? 'space' : 'all' };
  }
  /* The suggested length for a planned one, or null when the records agree with the plan closely enough. */
  function suggestMinutes(state, minutes, spaceId = null) {
    const e = estimateFactor(state, spaceId);
    if (!e || (e.factor > 0.8 && e.factor < 1.2)) return null;
    const suggested = Math.min(1440, Math.max(5, Math.round((minutes * e.factor) / 5) * 5));
    return Math.abs(suggested - minutes) >= 5 ? { ...e, minutes: suggested } : null;
  }

  /* ---------- quick add: exam and deadline dates, and money ----------
     "操作系统期末考试 12月20日 9:00 @二东402": "@" is the place. A course or space named in the title
     files the date under that space. */
  function parseDateLine(state, line, today, fallbackSpaceId = null) {
    let place = '';
    const text = String(line || '').replace(/[@＠]\s*([^\s@＠]{1,40})/, (_, p) => { place = p; return ' '; });
    const r = readWhen(text, today);
    const title = cleanText(r.rest.replace(/^[\s,，;；]+|[\s,，;；。]+$/g, ''), 80);
    if (!title) return { error: '没有读到是什么事，例如「操作系统期末考试 12月20日」' };
    if (!r.date) return { error: '没有读到日期，例如「12月20日」「下周五」「明天」', title };
    if (r.date < today) return { error: '这个日期已经过去了', title };
    const sp = state.spaces.find((x) => x.course && title.includes(x.course)) || state.spaces.find((x) => x.name.length >= 2 && title.includes(x.name));
    const spaceId = sp ? sp.id : state.spaces.some((x) => x.id === fallbackSpaceId) ? fallbackSpaceId : null;
    return { item: { title, date: r.date, place: cleanText(place, 40), spaceId, ...(r.time ? { time: r.time } : {}) }, spaceFromTitle: !!sp, daysLeft: daysBetween(today, r.date) };
  }
  /* In the money box a bare "奶茶 15" is spending; "+", 收到, 生活费 and similar words make it income,
     and 忍住没买 puts it in the piggy bank. */
  function parseMoneyLine(line, today) {
    const text = String(line || '').trim();
    let r = parseMoney(text, today);
    if (!r) {
      const income = /^[+＋]/.test(text) || /生活费|工资|奖学金|助学金|红包|退款|兼职|家教|收到|到账/.test(text);
      r = parseMoney((income ? '收入 ' : '花了 ') + text.replace(/^[+＋\-－]\s*/, ''), today);
    }
    if (!r) return { error: '没有读到金额，例如「奶茶 15」「收到生活费 1500」' };
    return { entry: { kind: r.kind, amount: r.amount, category: r.category, note: r.note, date: r.date || today } };
  }

  /* ---------- free time in a day, and spreading late tasks over the coming days ---------- */
  const clockMinutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const clockText = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  /* Classes and unfinished tasks with a start time are busy; the gaps between them inside the window
     (8:00–22:00 unless given) are free. With `now`, only the part of the day still ahead counts. */
  function freeSlots(state, date, { now = null, from = '08:00', to = '22:00', min = 20 } = {}) {
    const windowStart = clockMinutes(from), windowEnd = clockMinutes(to);
    const start = now === null ? windowStart : Math.max(windowStart, Math.ceil(now / 5) * 5);
    const busy = [
      ...Timetable.events(state.schedule, date, date).map((e) => ({ kind: 'class', title: e.title, start: clockMinutes(e.startTime), end: clockMinutes(e.endTime) })),
      ...state.tasks.filter((t) => t.date === date && t.time && !t.done).map((t) => ({ kind: 'task', id: t.id, title: t.title, start: clockMinutes(t.time), end: Math.min(1440, clockMinutes(t.time) + t.minutes) })),
    ].filter((b) => b.end > b.start).sort((a, b) => a.start - b.start || a.end - b.end);
    const gaps = [];
    let cursor = start;
    for (const b of busy) {
      if (cursor >= windowEnd) break;
      if (b.end <= cursor) continue;
      if (b.start > cursor) gaps.push({ start: cursor, end: Math.min(b.start, windowEnd) });
      cursor = Math.max(cursor, b.end);
    }
    if (cursor < windowEnd) gaps.push({ start: cursor, end: windowEnd });
    const slots = gaps.filter((g) => g.end - g.start >= min).map((g) => ({ start: clockText(g.start), end: clockText(g.end), minutes: g.end - g.start }));
    return { from, to, windowStart, windowEnd, start, busy, slots, free: sum(slots, (x) => x.minutes) };
  }
  /* Puts the given tasks on the earliest days that still have room, over the next `horizon` days.
     Room is the daily amount the user can arrange minus what is already planned that day; today is
     also limited by the free time left in it. Tasks of a space with a close exam or deadline go first,
     then the ones that have waited longest. A task that fits nowhere goes to the day with most room
     and is marked `over`; a task whose space has an exam or deadline coming is kept to the days before
     it. Nothing is written; this returns a plan to show first. */
  function spreadTasks(state, ids, today, { daily = 120, todayFree = null, horizon = 14 } = {}) {
    const moving = new Set(ids);
    const tasks = state.tasks.filter((t) => moving.has(t.id) && !t.done);
    const days = Array.from({ length: horizon }, (_, i) => addDays(today, i));
    const planned = days.map((d) => sum(state.tasks.filter((t) => t.date === d && !t.done && !moving.has(t.id)), (t) => t.minutes));
    const room = planned.map((p) => Math.max(0, daily - p));
    if (todayFree !== null) {
      const untimed = sum(state.tasks.filter((t) => t.date === today && !t.done && !t.time && !moving.has(t.id)), (t) => t.minutes);
      room[0] = Math.min(room[0], Math.max(0, todayFree - untimed));
    }
    const soon = (t) => { const d = t.spaceId ? upcomingDates(state, today, t.spaceId)[0] : null; return d ? d.daysLeft : 9999; }; // only a date in the task's own space counts
    const order = [...tasks].sort((a, b) => soon(a) - soon(b) || (a.date || '').localeCompare(b.date || '') || a.createdAt - b.createdAt);
    const added = days.map(() => 0);
    const moves = order.map((t) => {
      // Work for an upcoming exam or deadline belongs before it: only the days up to the day before count,
      // even when that overfills one of them.
      const due = soon(t);
      const last = due >= 1 && due < horizon ? due - 1 : due === 0 ? 0 : horizon - 1;
      const window = room.slice(0, last + 1);
      let i = window.findIndex((r) => r >= t.minutes);
      const over = i < 0;
      if (over) i = window.indexOf(Math.max(...window));
      room[i] -= t.minutes;
      added[i] += t.minutes;
      return { taskId: t.id, title: t.title, minutes: t.minutes, from: t.date, to: days[i], over, deadlineIn: soon(t) === 9999 ? null : soon(t) };
    });
    return { moves, days: days.map((d, i) => ({ date: d, planned: planned[i], added: added[i], daily })).filter((x) => x.added) };
  }
  /* Moves tasks to the planned days. A start time is dropped, since the old one may clash on the new day. */
  function applySpread(state, moves) {
    const s = clone(state);
    for (const m of moves) {
      const t = s.tasks.find((x) => x.id === m.taskId);
      if (!t || t.done) continue;
      t.date = m.to;
      delete t.time;
      delete t.week;
    }
    return s;
  }

  /* Evenly sized segments for one sitting, used when no model is connected. */
  function splitIntoSteps(totalMinutes, segment, label) {
    const total = cleanMinutes(totalMinutes, 25);
    const count = Math.min(MAX_STEPS, Math.max(1, Math.ceil(total / cleanMinutes(segment, 25, 5, 90))));
    const each = Math.floor(total / count), extra = total % count;
    return Array.from({ length: count }, (_, i) => ({ title: i === count - 1 && count > 1 ? '回顾并记下卡住的地方' : label ? label + '（' + (i + 1) + '/' + count + '）' : label || '第 1 段', minutes: each + (i < extra ? 1 : 0) }));
  }

  function localReply(text, today, prefs = {}) {
    const policy = planningPreferences(prefs);
    const lines = String(text).split(/\n+/).map((x) => x.trim()).filter(Boolean);
    const actions = [];
    for (const line of lines.slice(0, MAX_ACTIONS)) {
      const memo = line.match(/^(?:记住|请记住)[：:，,\s]*(.+)$/);
      if (memo) { actions.push({ type: 'remember', text: memo[1] }); continue; }
      const money = parseMoney(line, today);
      if (money) { actions.push(money); continue; }
      const task = parseLine(line, today);
      if (!task) continue;
      if (readWhen(takeTags(line).rest, today).minutes === null) task.minutes = policy.segment;
      if (task.minutes > policy.segment) {
        task.steps = splitIntoSteps(task.minutes, policy.segment, task.title.slice(0, 80));
        if (!task.date) task.date = today;
      }
      actions.push(task);
    }
    const planned = actions.find((a) => a.steps);
    return {
      reply: !actions.length
        ? '现在是本地模式，我只能把你写的每一行变成任务。连接 AI 模型后，我才能读课件、回答问题和帮你做计划。'
        : planned
          ? '现在是本地模式（没有连接 AI 模型），我以每段 ' + policy.segment + ' 分钟为基准拆分，保留总时长。按「' + policy.pace + '」，段间建议休息 ' + policy.breakMinutes + ' 分钟（不计入专注时长）。每段要做什么请点文字自己写。'
          : '现在是本地模式（没有连接 AI 模型），我把每一行当作一件事。请检查下面的提议。',
      actions,
      options: [],
      questions: [],
      memory: [],
      startTimer: !!planned && lines.length === 1,
    };
  }
});
