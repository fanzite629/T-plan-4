/* T计划 v4 核心规则 · state：数据结构：空状态、读入时的修复与迁移。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { SPACE_COLORS, SPACE_TYPES, Timetable, VERSION, isObject, todayISO, validDate, validTime } = core;
  Object.assign(core, { emptyState, normalize });
  /* ---------- state ---------- */
  function emptyState() {
    const names = ['学习', '项目', '习惯与健康', '生活'];
    return {
      version: VERSION,
      spaces: names.map((name, i) => ({ id: 'space_' + (i + 1), name, color: SPACE_COLORS[i], type: SPACE_TYPES[i].id })),
      tasks: [],
      repeats: [],
      habits: [],
      goals: [],
      sessions: [],
      reflections: [],
      metrics: [],
      dates: [],
      cards: [],
      messages: [],
      memory: [],
      timer: null,
      weekPlans: {},
      money: emptyMoney(),
      schedule: Timetable.empty(),
      settings: {
        agent: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com', modelId: '', models: [], vision: null },
        prefs: { segment: 25, dailyMinutes: null, bestTime: null, onboarded: false, timerCompact: false, listWidth: 320, name: '', remindMinutes: 10, railCompact: false, railFolded: {}, homeHidden: [], homeOrder: [], welcomeVersion: 0, preferencesConfigured: false, purposes: [], pace: 'balanced', reminderMode: 'end' },
      },
    };
  }

  /* Money: what came in, what went out, and what was not spent after all. */
  function emptyMoney() { return { opening: 0, openingDate: null, monthly: null, symbol: '¥', share: false, entries: [] }; }

  /* Repairs missing fields so older or hand-edited exports still load. Rejects newer versions. */
  function normalize(raw) {
    if (!isObject(raw)) throw new Error('数据不是有效的对象');
    if ((raw.version || 0) > VERSION) throw new Error('这是更新版本的数据，请使用新版软件打开');
    const base = emptyState();
    const s = { ...base, ...raw, version: VERSION };
    s.schedule = Timetable.normalize(raw.schedule);
    for (const key of ['spaces', 'tasks', 'habits', 'goals', 'sessions', 'reflections', 'metrics', 'dates', 'cards', 'messages', 'memory']) if (!Array.isArray(s[key])) s[key] = base[key];
    s.settings = { ...base.settings, ...(isObject(raw.settings) ? raw.settings : {}) };
    s.settings.agent = { ...base.settings.agent, ...(isObject(s.settings.agent) ? s.settings.agent : {}) };
    s.settings.prefs = { ...base.settings.prefs, ...(isObject(s.settings.prefs) ? s.settings.prefs : {}) };
    if (!isObject(s.settings.prefs.railFolded)) s.settings.prefs.railFolded = {};
    for (const key of ['homeHidden', 'homeOrder']) s.settings.prefs[key] = Array.isArray(s.settings.prefs[key]) ? s.settings.prefs[key].filter((x) => typeof x === 'string').slice(0, 30) : [];
    const oldPrefs = raw.settings && raw.settings.prefs;
    // An upgrade must retain the old start/end reminder behavior until the user chooses otherwise.
    if (isObject(oldPrefs) && oldPrefs.reminderMode === undefined) s.settings.prefs.reminderMode = 'start-end';
    const p = s.settings.prefs;
    p.purposes = [...new Set(Array.isArray(p.purposes) ? p.purposes.filter(x => core.PURPOSES.some(([id]) => id === x)) : [])];
    if (!core.validPace(p.pace)) p.pace = 'balanced';
    if (!core.REMINDERS.some(([id]) => id === p.reminderMode)) p.reminderMode = 'end';
    p.welcomeVersion = p.welcomeVersion === 1 ? 1 : 0;
    p.preferencesConfigured = p.preferencesConfigured === true;
    // Spaces saved before types existed: the four built-in ones get their natural type, others the task-centred one.
    const builtIn = { space_1: 'study', space_2: 'project', space_3: 'habit', space_4: 'life' };
    for (const sp of s.spaces) if (!SPACE_TYPES.some((t) => t.id === sp.type)) sp.type = builtIn[sp.id] || 'study';
    const spaceIds = new Set(s.spaces.map((x) => x.id));
    // Recover old AI notes only from their recorded source message; never guess from keywords.
    for (const m of s.memory) if (m.spaceId === undefined && m.source !== 'user') {
      const origin = s.messages.find((msg) => msg.at === m.at && Array.isArray(msg.learned) && msg.learned.includes(m.text));
      if (origin) m.spaceId = origin.spaceId || null;
    }
    s.repeats = (Array.isArray(raw.repeats) ? raw.repeats : []).map((r) => {
      if (!isObject(r) || typeof r.id !== 'string' || !r.id) return null;
      const title = core.cleanText(r.title, 150), rule = core.cleanRule(r.rule, todayISO());
      if (!title || !rule) return null;
      return { id: r.id, title, minutes: core.cleanMinutes(r.minutes, 30), spaceId: spaceIds.has(r.spaceId) ? r.spaceId : null, tags: core.cleanTags(r.tags), rule,
        madeUntil: validDate(r.madeUntil) ? r.madeUntil : null, createdAt: Number(r.createdAt) || 0, ...(validTime(r.time) ? { time: r.time } : {}) };
    }).filter(Boolean);
    const repeatIds = new Set(s.repeats.map((r) => r.id));
    for (const m of s.metrics) {
      if (!Array.isArray(m.entries)) m.entries = [];
      if (!spaceIds.has(m.spaceId)) m.spaceId = null;
    }
    const goalIds = new Set(s.goals.map((x) => x.id));
    for (const t of s.tasks) {
      if (!validDate(t.date)) t.date = null;
      if (!t.date || !validTime(t.time)) delete t.time; // a start time only means something on a dated task
      if (t.date || !validDate(t.week)) delete t.week; // an undated task may belong to one week
      if (typeof t.next !== 'string' || !t.next.trim()) delete t.next;
      if (!spaceIds.has(t.spaceId)) t.spaceId = null;
      if (!goalIds.has(t.goalId)) t.goalId = null;
      if (!Array.isArray(t.steps) || !t.steps.length) delete t.steps;
      const tags = core.cleanTags(t.tags);
      if (tags.length) t.tags = tags; else delete t.tags;
      if (!repeatIds.has(t.repeatId) || !validDate(t.repeatDate)) { delete t.repeatId; delete t.repeatDate; }
      const note = core.cardText(t.note, 1000);
      if (note) t.note = note; else delete t.note;
      if (!(Number.isInteger(t.estimate) && t.estimate >= 1 && t.estimate <= 1440)) delete t.estimate;
      t.done = !!t.done;
    }
    for (const h of s.habits) {
      if (!isObject(h.log)) h.log = {};
      if (!spaceIds.has(h.spaceId)) h.spaceId = null;
    }
    for (const g of s.goals) {
      if (!Array.isArray(g.milestones)) g.milestones = [];
      if (!spaceIds.has(g.spaceId)) g.spaceId = null;
    }
    if (!isObject(s.weekPlans)) s.weekPlans = {};
    s.money = { ...emptyMoney(), ...(isObject(raw.money) ? raw.money : {}) };
    s.money.opening = Number.isFinite(Number(s.money.opening)) ? core.cents(s.money.opening) : 0;
    s.money.monthly = s.money.monthly == null || !(Number(s.money.monthly) > 0) ? null : core.cents(s.money.monthly);
    if (!validDate(s.money.openingDate)) s.money.openingDate = null;
    s.money.symbol = typeof s.money.symbol === 'string' && s.money.symbol.trim() ? s.money.symbol.trim().slice(0, 3) : '¥';
    s.money.share = s.money.share === true;
    s.money.entries = (Array.isArray(s.money.entries) ? s.money.entries : []).filter((e) => isObject(e) && validDate(e.date) && core.MONEY_KINDS.includes(e.kind) && Number(e.amount) > 0);
    s.sessions = s.sessions.filter((x) => isObject(x) && validDate(x.date) && Number(x.actual) > 0);
    s.dates = s.dates.filter((d) => isObject(d) && validDate(d.date) && typeof d.title === 'string' && d.title);
    for (const d of s.dates) {
      if (!spaceIds.has(d.spaceId)) d.spaceId = null;
      if (!validTime(d.time)) delete d.time;
    }
    s.cards = s.cards.filter((c) => isObject(c) && typeof c.front === 'string' && c.front);
    for (const c of s.cards) {
      if (!spaceIds.has(c.spaceId)) c.spaceId = null;
      if (typeof c.back !== 'string') c.back = '';
      if (!validDate(c.due)) c.due = todayISO(new Date(c.createdAt || Date.now()));
      c.stage = Number.isInteger(c.stage) && c.stage >= 0 ? Math.min(c.stage, core.CARD_INTERVALS.length) : 0;
      if (!Array.isArray(c.reviews)) c.reviews = [];
    }
    if (s.timer && !s.tasks.some((t) => t.id === s.timer.taskId)) s.timer = null;
    return s;
  }
});
