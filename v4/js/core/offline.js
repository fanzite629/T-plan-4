/* T计划 v4 核心规则 · offline：没有模型时的本地解析。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { addDays, cleanText, iso, pad, planningPreferences, takeTags, validDate, validTime, weekStart } = core;
  Object.assign(core, { cnNumber, parseLine, parseTaskLine, parseWhen, readWhen });
  /* ---------- offline fallback ---------- */
  const WEEKDAYS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
  /* Reads a date, a start time and a length out of a line the way people write them
     ("明天下午3点半 40分钟", "下周一", "11/20 19:00", "三天后", "今晚八点"). Only what is written is
     returned; nothing is guessed. `rest` is the line with those parts taken out. */
  const CN_DIGITS = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  function cnNumber(text) {
    if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
    if (text === '半') return 0.5;
    const m = text.match(/^([一二两三四五六七八九])?(十)?([一二两三四五六七八九])?$/);
    if (!m || !text) return NaN;
    return m[2] ? (m[1] ? CN_DIGITS[m[1]] : 1) * 10 + (m[3] ? CN_DIGITS[m[3]] : 0) : m[1] && !m[3] ? CN_DIGITS[m[1]] : NaN;
  }
  const NUM = core.NUM = '(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]{1,3})';
  function readWhen(line, today) {
    let rest = String(line);
    let date = null;
    let time = null;
    let minutes = null;
    let evening = false; // 今晚 / 明晚 say "evening" without a clock time
    let morning = false;
    const take = (re, fn) => {
      const m = rest.match(re);
      if (!m || fn(m) === false) return false;
      rest = rest.replace(m[0], ' ');
      return true;
    };
    const year = Number(today.slice(0, 4));
    const monthDay = (month, day) => {
      let d = year + '-' + pad(+month) + '-' + pad(+day);
      if (!validDate(d)) return false;
      if (d < today) d = year + 1 + d.slice(4);
      if (!validDate(d)) return false;
      date = d;
    };
    take(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})[日号]?/, (m) => { const d = m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]); if (!validDate(d)) return false; date = d; });
    if (!date) take(/(\d{1,2})月(\d{1,2})[日号]?/, (m) => monthDay(m[1], m[2]));
    if (!date) take(/(?<![\d.:：])(\d{1,2})\/(\d{1,2})(?![\d/])/, (m) => monthDay(m[1], m[2]));
    if (!date) take(/(下下|下个?|本|这个?)?(?:周|星期|礼拜)([一二三四五六日天末])/, (m) => {
      const index = m[2] === '末' ? 5 : (WEEKDAYS[m[2]] + 6) % 7;
      const weeks = /下下/.test(m[1] || '') ? 2 : /下/.test(m[1] || '') ? 1 : 0;
      let d = addDays(weekStart(today), index + weeks * 7);
      if (!m[1] && d < today) d = addDays(d, 7);
      date = d;
    });
    if (!date) take(/大后天|后天|明天|明早|明晚|今天|今早|今晚|昨天|昨晚|前天/, (m) => {
      date = addDays(today, { 大后天: 3, 后天: 2, 明天: 1, 明早: 1, 明晚: 1, 今天: 0, 今早: 0, 今晚: 0, 昨天: -1, 昨晚: -1, 前天: -2 }[m[0]]);
      evening = /晚/.test(m[0]); morning = /早/.test(m[0]);
    });
    if (!date) take(new RegExp(NUM + '\\s*(天|周|个?星期|个?礼拜|个月)\\s*(?:之)?后'), (m) => {
      const n = cnNumber(m[1]);
      if (!Number.isInteger(n) || n < 1 || n > 366) return false;
      if (m[2] === '个月') { const d = new Date(today + 'T12:00:00'); d.setMonth(d.getMonth() + n); date = iso(d); } else date = addDays(today, m[2] === '天' ? n : n * 7);
    });
    if (!date) take(/下个?(?:周|星期|礼拜)/, () => { date = addDays(weekStart(today), 7); });
    // A clock time needs 点 or a colon, so "2小时" and "30分钟" below are never read as one.
    take(new RegExp('(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里)?\\s*(?:(\\d{1,2})[:：]([0-5]\\d)|' + NUM + '\\s*点(半|一刻|三刻|[0-5]?\\d分?)?)'), (m) => {
      const period = m[1] || (evening ? '晚上' : morning ? '早上' : '');
      let hour = m[2] !== undefined ? +m[2] : cnNumber(m[4]);
      if (!Number.isInteger(hour) || hour > 24) return false;
      const minute = m[3] !== undefined ? +m[3] : m[5] === '半' ? 30 : m[5] === '一刻' ? 15 : m[5] === '三刻' ? 45 : m[5] ? parseInt(m[5], 10) : 0;
      if (/下午|傍晚|晚上|夜里/.test(period) && hour < 12) hour += 12;
      else if (period === '中午' && hour < 11) hour += 12;
      else if (!period && m[2] === undefined && hour >= 1 && hour <= 6) hour += 12; // a bare "3点" in a plan means the afternoon; "3:00" is taken as written
      const midnight = /晚上|夜里/.test(period) && hour === 12; // "晚上12点" is the start of the next day
      const value = pad(midnight ? 0 : hour % 24) + ':' + pad(minute);
      if (!validTime(value)) return false;
      time = value;
      if (midnight) date = addDays(date || today, 1);
    });
    const fit = (n) => (Number.isFinite(n) && Math.round(n) >= 1 && Math.round(n) <= 1440 ? Math.round(n) : null);
    take(new RegExp(NUM + '\\s*个半\\s*(?:小时|钟头)'), (m) => { minutes = fit((cnNumber(m[1]) + 0.5) * 60); return minutes !== null; })
      || take(new RegExp(NUM + '\\s*(?:个)?\\s*(?:小时|钟头|h\\b|hr\\b|hrs\\b)\\s*(?:' + NUM + '\\s*(?:分钟|分|min\\b|m\\b))?', 'i'), (m) => { minutes = fit(cnNumber(m[1]) * 60 + (m[2] ? cnNumber(m[2]) : 0)); return minutes !== null; })
      || take(/半\s*(?:个)?\s*(?:小时|钟头)/, () => { minutes = 30; })
      || take(new RegExp(NUM + '\\s*(?:分钟|min\\b|mins\\b|m\\b)', 'i'), (m) => { minutes = fit(cnNumber(m[1])); return minutes !== null; });
    return { date, time, minutes, rest };
  }
  /* For a date-and-time box: the date and time written in `text`, or nulls. A time without a date means today. */
  function parseWhen(text, today) {
    const r = readWhen(text, today);
    return { date: r.date || (r.time ? today : null), time: r.time, minutes: r.minutes, understood: !!(r.date || r.time || r.minutes) };
  }
  function parseLine(line, today) {
    const tagged = takeTags(line);
    const r = readWhen(tagged.rest, today);
    const title = cleanText(r.rest.replace(/^[\s\-•·\d.、)]+/, '').replace(/[，,。；;]+$/, ''), 150);
    if (!title) return null;
    const minutes = r.minutes || 30;
    const task = r.time ? { type: 'add_task', title, date: r.date || today, time: r.time, minutes, space: null } : { type: 'add_task', title, date: r.date, minutes, space: null };
    if (tagged.tags.length) task.tags = tagged.tags;
    return task;
  }
  /* One typed line in the quick-add box: "明天下午3点 复习单片机 40分钟 @学习 #考试".
     "@名字" picks a space by name; "#词" adds a tag; the rest is read like a chat line.
     A line that starts with a repeat phrase ("每周四 交实验报告") becomes a repeat rule instead. */
  function parseTaskLine(state, line, today, fallbackSpaceId = null) {
    let spaceId = fallbackSpaceId, spaceName = '', unknownSpace = '';
    const text = String(line || '').replace(/[@＠]\s*([^\s@＠#＃]{1,20})/, (_, name) => {
      const sp = state.spaces.find((x) => x.name === name) || state.spaces.find((x) => x.name.startsWith(name)) || state.spaces.find((x) => name.startsWith(x.name));
      if (sp) { spaceId = sp.id; spaceName = sp.name; } else unknownSpace = name;
      return ' ';
    });
    if (!state.spaces.some((x) => x.id === spaceId)) spaceId = null;
    const repeat = core.takeRepeat(text, today);
    if (repeat && repeat.error) return { error: repeat.error };
    if (repeat) {
      const tagged = takeTags(repeat.rest);
      const r = readWhen(tagged.rest, today);
      const title = cleanText(r.rest.replace(/^[\s\-•·\d.、)]+/, '').replace(/[，,。；;]+$/, ''), 150);
      if (!title) return { error: '没有读到要做的事，例如「每周四 交实验报告」' };
      const rule = repeat.ruleRaw;
      if (r.date && !repeat.startGiven) rule.start = r.date; // a date written beside the rule is where it starts
      const clean = core.cleanRule(rule, today);
      if (!clean) return { error: '重复规则不完整，例如「每周四」「每天」「每隔一天」' };
      return { repeat: { title, minutes: r.minutes || planningPreferences(state.settings.prefs).segment, spaceId, tags: tagged.tags, rule: clean, ...(r.time ? { time: r.time } : {}) }, minutesGiven: r.minutes !== null, spaceName, unknownSpace };
    }
    const parsed = parseLine(text, today);
    if (!parsed) return { error: '没有读到要做的事，例如「明天 复习单片机 40分钟」' };
    const minutesGiven = readWhen(takeTags(text).rest, today).minutes !== null;
    if (!minutesGiven) parsed.minutes = planningPreferences(state.settings.prefs).segment;
    const task = { title: parsed.title, date: parsed.date, minutes: parsed.minutes, spaceId, tags: parsed.tags || [] };
    if (parsed.time) task.time = parsed.time;
    return { task, minutesGiven, spaceName, unknownSpace };
  }
});
