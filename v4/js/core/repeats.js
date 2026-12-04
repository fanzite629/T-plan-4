/* T计划 v4 核心规则 · repeats：重复任务规则。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { NUM, addDays, cleanMinutes, cleanTags, cleanText, clone, cnNumber, daysBetween, isObject,
    planningPreferences, readWhen, uid, validDate, validTime, weekStart } = core;
  Object.assign(core, { addRepeat, cleanRule, materializeRepeats, nextOccurrences, occursOn, repeatLabel,
    stopRepeat, takeRepeat, updateRepeat });
  /* ---------- repeating tasks ----------
     A rule ("每周四", "每天", "每隔一天", "每月1号") makes ordinary tasks for the coming week, one per
     occurrence, so the timer, the lists and the week page treat them like any other task. Each
     instance carries `repeatId` and the `repeatDate` it was made for. A rule only ever makes dates
     after the last one it made, so a deleted instance does not come back. An instance that was never
     started gives way when the next occurrence arrives, so a missed daily task does not pile up. */
  const REPEAT_KINDS = ['daily', 'weekly', 'interval', 'monthly'];
  const REPEAT_AHEAD = core.REPEAT_AHEAD = 6; // today and the six days after it
  const CN_WEEKDAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
  const isoWeekday = core.isoWeekday = (date) => ((new Date(date + 'T12:00:00').getDay() + 6) % 7) + 1;
  const monthLength = (date) => new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0).getDate();
  function cleanRule(raw, today) {
    if (!isObject(raw) || !REPEAT_KINDS.includes(raw.kind)) return null;
    const rule = { kind: raw.kind, start: validDate(raw.start) ? raw.start : today };
    if (raw.kind === 'weekly') {
      const days = [...new Set((Array.isArray(raw.days) ? raw.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort((a, b) => a - b);
      if (!days.length) return null;
      rule.days = days;
      rule.every = Number(raw.every) === 2 ? 2 : 1;
    } else if (raw.kind === 'interval') {
      const every = Math.round(Number(raw.every));
      if (!(every >= 2 && every <= 365)) return null;
      rule.every = every;
    } else if (raw.kind === 'monthly') {
      const day = Math.round(Number(raw.day));
      if (!(day >= 1 && day <= 31)) return null;
      rule.day = day;
    }
    if (validDate(raw.until) && raw.until >= rule.start) rule.until = raw.until;
    return rule;
  }
  function occursOn(rule, date) {
    if (date < rule.start || (rule.until && date > rule.until)) return false;
    if (rule.kind === 'daily') return true;
    if (rule.kind === 'interval') return daysBetween(rule.start, date) % rule.every === 0;
    if (rule.kind === 'monthly') return Number(date.slice(8)) === Math.min(rule.day, monthLength(date));
    if (!rule.days.includes(isoWeekday(date))) return false;
    return rule.every === 1 || (Math.round(daysBetween(weekStart(rule.start), weekStart(date)) / 7) % 2 === 0);
  }
  function nextOccurrences(rule, from, count = 3) {
    const out = [];
    let d = from < rule.start ? rule.start : from;
    for (let i = 0; i < 800 && out.length < count; i++, d = addDays(d, 1)) {
      if (rule.until && d > rule.until) break;
      if (occursOn(rule, d)) out.push(d);
    }
    return out;
  }
  function repeatLabel(rule) {
    if (!rule) return '';
    const names = '一二三四五六日';
    const days = rule.days ? rule.days.join() : '';
    const text = rule.kind === 'daily' ? '每天'
      : rule.kind === 'interval' ? '每 ' + rule.every + ' 天一次'
        : rule.kind === 'monthly' ? '每月 ' + rule.day + ' 号' + (rule.day > 28 ? '（没有这一天的月份取最后一天）' : '')
          : rule.every === 1 && days === '1,2,3,4,5' ? '工作日'
            : rule.every === 1 && days === '6,7' ? '每个周末'
              : rule.every === 1 && rule.days.length === 7 ? '每天'
                : (rule.every === 2 ? '每两周的' : '每') + '周' + rule.days.map((d) => names[d - 1]).join('、');
    return text + (rule.until ? '，到 ' + Number(rule.until.slice(5, 7)) + '月' + Number(rule.until.slice(8)) + '日' : '');
  }
  /* Reads a repeat phrase out of a line: null when there is none, { error } when there is one that
     cannot be used, otherwise the rule and what is left. "每隔N天" is read literally, N days in between,
     so "每隔一天" is every second day; the quick-add card shows the next dates so this can be checked. */
  function takeRepeat(text, today) {
    let rest = String(text || '');
    /** @param {RegExp} re @param {(m: RegExpMatchArray) => any} fn @param {string | ((m: RegExpMatchArray) => string)} [keep] */
    const cut = (re, fn, keep = ' ') => {
      const m = rest.match(re);
      if (!m || fn(m) === false) return false;
      rest = rest.replace(m[0], typeof keep === 'function' ? keep(m) : keep);
      return true;
    };
    let start = null, until = null, rule = null;
    cut(/从\s*([^\s，,。]{1,12}?)\s*(?:开始|起)/, (m) => { const w = readWhen(m[1], today); if (!w.date) return false; start = w.date; });
    cut(/(?:一直)?(?:直到|到|截止到?)\s*(\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}[日号]?|\d{1,2}月\d{1,2}[日号]?|\d{1,2}\/\d{1,2})\s*(?:为止|结束)?/, (m) => { const w = readWhen(m[1], today); if (!w.date) return false; until = w.date; });
    const days = (s) => [...s].map((ch) => CN_WEEKDAY[ch]).filter(Boolean);
    const found = cut(new RegExp('每隔\\s*' + NUM + '\\s*天'), (m) => { const k = cnNumber(m[1]); if (!Number.isInteger(k) || k < 1 || k > 364) return false; rule = { kind: 'interval', every: k + 1 }; })
      || cut(new RegExp('每\\s*' + NUM + '\\s*天'), (m) => { const k = cnNumber(m[1]); if (!Number.isInteger(k) || k < 1 || k > 365) return false; rule = k === 1 ? { kind: 'daily' } : { kind: 'interval', every: k }; })
      || cut(/每(?:天)?(晚上?|早上?)/, () => { rule = { kind: 'daily' }; }, (m) => ' ' + (m[1][0] === '晚' ? '晚上' : '早上'))
      || cut(/每(?:一)?天|每日|天天/, () => { rule = { kind: 'daily' }; })
      || cut(/每个?月\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*[号日]/, (m) => { const d = cnNumber(m[1]); if (!Number.isInteger(d) || d < 1 || d > 31) return false; rule = { kind: 'monthly', day: d }; })
      || cut(/每个?周末/, () => { rule = { kind: 'weekly', days: [6, 7], every: 1 }; })
      || cut(/(?:每个?)?工作日(?!志)(?:每天)?/, () => { rule = { kind: 'weekly', days: [1, 2, 3, 4, 5], every: 1 }; })
      || cut(/(?:每(两|二|2)?个?|(隔))(?:周|星期|礼拜)的?\s*([一二三四五六日])\s*(?:到|至|-|—|~)\s*(?:周|星期|礼拜)?([一二三四五六日])/, (m) => {
        const a = CN_WEEKDAY[m[3]], b = CN_WEEKDAY[m[4]];
        if (!(a < b)) return false;
        rule = { kind: 'weekly', days: Array.from({ length: b - a + 1 }, (_, i) => a + i), every: m[1] || m[2] ? 2 : 1 };
      })
      || cut(/(?:每(两|二|2)?个?|(隔))(?:周|星期|礼拜)的?\s*((?:(?:周|星期|礼拜)?[一二三四五六日天](?:\s*[、,，和及与跟]\s*)?)+)(?!\s*[次回遍])/, (m) => { // "每周三次" is a count, not Wednesday
        const list = days(m[3].replace(/星期|礼拜/g, '').replace(/周/g, ''));
        if (!list.length) return false;
        rule = { kind: 'weekly', days: list, every: m[1] || m[2] ? 2 : 1 };
      });
    if (!found) {
      if (/每(?:两|二|2)?个?(?:周|星期|礼拜)/.test(rest)) return { error: '每周哪几天？例如「每周一三五」「每周四」。按次数打卡（每周 3 次）请用习惯。' };
      if (/每个?月/.test(rest)) return { error: '每月几号？例如「每月1号」。' };
      return null;
    }
    return { ruleRaw: { ...rule, start: start || today, ...(until ? { until } : {}) }, startGiven: !!start, rest: rest.replace(/\s+/g, ' ').trim() };
  }
  function repeatFields(state, f, today) {
    const title = cleanText(f.title, 150);
    if (!title) throw new Error('重复任务缺少内容');
    const rule = cleanRule(f.rule, today);
    if (!rule) throw new Error('重复规则不完整，例如「每周四」「每天」「每隔一天」');
    const out = { title, minutes: cleanMinutes(f.minutes, planningPreferences(state.settings.prefs).segment), spaceId: state.spaces.some((x) => x.id === f.spaceId) ? f.spaceId : null, tags: cleanTags(f.tags), rule };
    if (validTime(f.time)) out.time = f.time;
    return out;
  }
  const untouchedInstance = (s, t) => !t.done && t.date === t.repeatDate && !t.next && !(t.steps && t.steps.some((x) => x.done))
    && !s.sessions.some((x) => x.taskId === t.id) && !(s.timer && s.timer.taskId === t.id);
  function materializeRepeats(state, today, now = Date.now()) {
    const s = clone(state);
    const end = addDays(today, REPEAT_AHEAD);
    let added = 0, removed = 0, changed = false;
    for (const r of s.repeats) {
      const have = new Set(s.tasks.filter((t) => t.repeatId === r.id).map((t) => t.repeatDate));
      let d = [today, r.rule.start, r.madeUntil ? addDays(r.madeUntil, 1) : today].sort().pop();
      for (; d <= end && (!r.rule.until || d <= r.rule.until); d = addDays(d, 1)) {
        if (!occursOn(r.rule, d) || have.has(d)) continue;
        s.tasks.push({ id: uid('t'), title: r.title, date: d, minutes: r.minutes, spaceId: r.spaceId, done: false, doneAt: null, createdAt: now, origin: 'repeat', repeatId: r.id, repeatDate: d,
          ...(r.time ? { time: r.time } : {}), ...(r.tags.length ? { tags: [...r.tags] } : {}) });
        added++;
      }
      if (!r.madeUntil || r.madeUntil < end) { r.madeUntil = end; changed = true; }
      const arrived = s.tasks.filter((t) => t.repeatId === r.id && t.repeatDate <= today).map((t) => t.repeatDate).sort().pop();
      if (arrived) {
        const before = s.tasks.length;
        s.tasks = s.tasks.filter((t) => !(t.repeatId === r.id && t.repeatDate < arrived && untouchedInstance(s, t)));
        removed += before - s.tasks.length;
      }
    }
    return { state: s, added, removed, changed: changed || added > 0 || removed > 0 };
  }
  function addRepeat(state, f, today, now = Date.now()) {
    const s = clone(state);
    s.repeats.push({ id: uid('r'), ...repeatFields(s, f, today), madeUntil: null, createdAt: now });
    return materializeRepeats(s, today, now).state;
  }
  /* A changed rule replaces its instances from today on that were never started; started or finished ones stay. */
  function updateRepeat(state, id, f, today, now = Date.now()) {
    const s = clone(state);
    const r = s.repeats.find((x) => x.id === id);
    if (!r) throw new Error('这个重复任务已经不存在');
    const fields = repeatFields(s, f, today);
    delete r.time;
    Object.assign(r, fields, { madeUntil: addDays(today, -1) });
    s.tasks = s.tasks.filter((t) => !(t.repeatId === id && t.repeatDate >= today && untouchedInstance(s, t)));
    return materializeRepeats(s, today, now).state;
  }
  /* Stopping removes the instances from today on that were never started; the rest become plain tasks. */
  function stopRepeat(state, id, today) {
    const s = clone(state);
    s.tasks = s.tasks.filter((t) => !(t.repeatId === id && t.repeatDate >= today && untouchedInstance(s, t)));
    s.repeats = s.repeats.filter((r) => r.id !== id);
    for (const t of s.tasks) if (t.repeatId === id) { delete t.repeatId; delete t.repeatDate; }
    return s;
  }
});
