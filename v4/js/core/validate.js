/* T计划 v4 核心规则 · validate：字段校验、标签与个人偏好。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { MAX_STEPS, clone, isObject, sum, validDate, validTime } = core;
  Object.assign(core, { cleanMinutes, cleanTags, cleanText, needsOnboarding, pickSpace, planningPreferences,
    savePreferences, shouldNotify, takeTags, taskFields });
  /* ---------- small validators ---------- */
  function cleanText(value, max) {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+/g, ' ').trim().slice(0, max);
  }
  /* Tags are the user's own words for a task: short, no spaces, at most six, kept in the order written. */
  const MAX_TAGS = 6;
  function cleanTags(value) {
    const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\s,，、;；]+/) : [];
    const out = [];
    for (const part of parts) {
      const tag = typeof part === 'string' ? part.replace(/^[#＃]+/, '').replace(/[#＃\s.,，。;；:：!！?？"'“”‘’()（）[\]【】<>《》]/g, '').slice(0, 12) : '';
      if (tag && !out.includes(tag)) out.push(tag);
      if (out.length >= MAX_TAGS) break;
    }
    return out;
  }
  /* Pulls "#标签" words out of a line and returns what is left. */
  function takeTags(text) {
    const tags = [];
    const rest = String(text || '').replace(/[#＃]([^\s#＃,，。;；、]{1,12})/g, (_, tag) => { tags.push(tag); return ' '; });
    return { rest: rest.replace(/\s+/g, ' ').trim(), tags: cleanTags(tags) };
  }
  function cleanMinutes(value, fallback, min = 1, max = 1440) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  }

  /* Preferences only alter future defaults and suggestions; never rewrite personal records. */
  const PURPOSES = core.PURPOSES = [['study', '学习备考'], ['project', '项目推进'], ['habit', '习惯养成'], ['life', '生活安排']];
  const PACES = core.PACES = {
    focused: { label: '紧凑高效', breakMinutes: 3, reserve: 0.1 },
    balanced: { label: '均衡安排', breakMinutes: 5, reserve: 0.2 },
    spacious: { label: '多留空白', breakMinutes: 10, reserve: 0.35 },
  };
  const REMINDERS = core.REMINDERS = [['quiet', '保持安静'], ['end', '仅结束提醒'], ['start-end', '开始与结束']];
  const validPace = core.validPace = key => Object.prototype.hasOwnProperty.call(PACES, key);
  function planningPreferences(prefs = {}) {
    const pace = validPace(prefs.pace) ? PACES[prefs.pace] : PACES.balanced;
    const daily = cleanMinutes(prefs.dailyMinutes, null, 1, 960);
    const reserve = prefs.preferencesConfigured === true ? pace.reserve : 0;
    return {
      segment: cleanMinutes(prefs.segment, 25, 5, 90),
      purposes: PURPOSES.filter(([id]) => Array.isArray(prefs.purposes) && prefs.purposes.includes(id)).map(([, name]) => name),
      pace: pace.label, breakMinutes: pace.breakMinutes, reservePercent: Math.round(reserve * 100),
      dailyAvailableMinutes: daily, dailyFocusMinutes: daily === null ? null : Math.max(1, Math.floor(daily * (1 - reserve))),
      reminderMode: REMINDERS.some(([id]) => id === prefs.reminderMode) ? prefs.reminderMode : 'end',
    };
  }
  function shouldNotify(prefs, event) {
    const mode = planningPreferences(prefs).reminderMode;
    return mode !== 'quiet' && (event === 'end' || (mode === 'start-end' && (event === 'start' || event === 'schedule')));
  }
  function needsOnboarding(state) {
    if (state.settings.prefs.welcomeVersion === 1 || state.settings.prefs.onboarded || state.timer) return false;
    return !['tasks', 'repeats', 'habits', 'goals', 'sessions', 'messages', 'memory', 'reflections', 'metrics', 'dates', 'cards'].some(key => state[key].length)
      && !state.schedule.courses.length && !state.money.entries.length && !Object.keys(state.weekPlans).length;
  }
  function savePreferences(state, values, skip = false) {
    const next = clone(state), p = next.settings.prefs;
    if (!skip) {
      const segment = Number(values.segment), daily = values.dailyMinutes === '' || values.dailyMinutes == null ? null : Number(values.dailyMinutes);
      if (!Number.isInteger(segment) || segment < 5 || segment > 90) throw new Error('一段专注请填 5–90 的整数分钟');
      if (daily !== null && (!Number.isInteger(daily) || daily < 1 || daily > 960)) throw new Error('每天可安排请填 1–960 分钟，或留空');
      if (!validPace(values.pace) || !REMINDERS.some(([id]) => id === values.reminderMode)) throw new Error('请选择有效的节奏和提醒方式');
      if (!Array.isArray(values.purposes) || values.purposes.some(id => !PURPOSES.some(([key]) => key === id))) throw new Error('请选择有效的使用用途');
      Object.assign(p, { name: cleanText(values.name, 20), segment, dailyMinutes: daily, purposes: [...new Set(values.purposes)], pace: values.pace, reminderMode: values.reminderMode, preferencesConfigured: true });
    }
    p.welcomeVersion = 1;
    p.onboarded = true;
    return next;
  }
  function spaceIdByName(state, name) {
    const wanted = cleanText(name, 40).toLowerCase();
    if (!wanted) return null;
    const hit = state.spaces.find((x) => x.name.toLowerCase() === wanted || x.id === name);
    return hit ? hit.id : null;
  }

  /* The space of a proposed item. An explicit id (set by the app when the user is chatting inside a
     space) wins over a name chosen by the model. */
  function pickSpace(state, a) {
    if (a.spaceId && state.spaces.some((x) => x.id === a.spaceId)) return a.spaceId;
    return spaceIdByName(state, a.space);
  }

  /* A task as the assistant may describe it. Steps are the timed segments of one sitting. */
  function taskFields(state, a, label = '任务') {
    const title = cleanText(a.title, 150);
    if (!title) throw new Error(label + '缺少标题');
    const out = { title, date: validDate(a.date) ? a.date : null, minutes: cleanMinutes(a.minutes, planningPreferences(state.settings.prefs).segment), spaceId: pickSpace(state, a) };
    if (out.date && validTime(a.time)) out.time = a.time;
    const tags = cleanTags(a.tags);
    if (tags.length) out.tags = tags;
    if (Array.isArray(a.steps) && a.steps.length) {
      out.steps = a.steps.slice(0, MAX_STEPS).map((step) => {
        const stepTitle = cleanText(isObject(step) ? step.title : step, 100);
        if (!stepTitle) throw new Error(label + '的步骤缺少内容');
        return { title: stepTitle, minutes: cleanMinutes(isObject(step) ? step.minutes : null, planningPreferences(state.settings.prefs).segment, 1, 180) };
      });
      out.minutes = sum(out.steps, (x) => x.minutes);
    }
    return out;
  }
});
