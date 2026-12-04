/* T计划 v4 核心规则 · basics：常量、通用小工具和日期计算。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  Object.assign(core, { addDays, validDate, weekStart });
  const VERSION = core.VERSION = 2;
  const MAX_ACTIONS = core.MAX_ACTIONS = 20;
  const MAX_STEPS = core.MAX_STEPS = 12;
  const SPACE_COLORS = core.SPACE_COLORS = ['#E8825A', '#5B8DEF', '#4FA37A', '#B079D6', '#D9A441', '#4BA3B5'];

  /* What a space is for. The type decides what the space shows first, not what it may contain. */
  const SPACE_TYPES = core.SPACE_TYPES = [
    { id: 'study', name: '学习 / 课程', hint: '以今天的学习任务为主，适合一门课或一类学习' },
    { id: 'project', name: '项目', hint: '以目标和阶段为主，任务排在阶段下面' },
    { id: 'habit', name: '习惯 / 健康', hint: '以每周打卡和数字记录（例如体重）为主' },
    { id: 'life', name: '生活事务', hint: '一张简单的待办清单' },
  ];
  const clone = core.clone = (x) => JSON.parse(JSON.stringify(x));
  const isObject = core.isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const uid = core.uid = (prefix) => prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const sum = core.sum = (list, pick) => list.reduce((n, x) => n + pick(x), 0);

  /* ---------- dates (local time, YYYY-MM-DD) ---------- */
  const pad = core.pad = (n) => String(n).padStart(2, '0');
  const iso = core.iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const todayISO = core.todayISO = (now = new Date()) => iso(now);
  function validDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + 'T12:00:00');
    return !isNaN(d.getTime()) && iso(d) === s;
  }
  function addDays(s, n) {
    const d = new Date(s + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return iso(d);
  }
  const validTime = core.validTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  /* Monday of the week containing s. */
  function weekStart(s) {
    const d = new Date(s + 'T12:00:00');
    return addDays(s, -((d.getDay() + 6) % 7));
  }
});
