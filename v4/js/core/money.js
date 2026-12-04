/* T计划 v4 核心规则 · money：收支：记账、余额、K 线与资金流向。
   纯函数：不访问 DOM、存储或网络。由 js/core.js 按固定顺序组装成 window.TPlanCore / require('./core.js')。 */
(function (root, part) {
  if (typeof module === 'object' && module.exports) module.exports = part;
  else (root.TPlanCoreParts = root.TPlanCoreParts || []).push(part);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  const { addDays, cleanText, clone, sum, uid, validDate, validTime, weekStart } = core;
  Object.assign(core, { addMoney, moneyCandles, moneyFields, moneyFlow, moneySummary, parseMoney,
    setMoneySettings, updateMoney });
  /* ---------- money: income, spending and the piggy bank ----------
     Three kinds of entry. 'in' adds to the balance and 'out' takes from it. 'saved' is money the
     user decided not to spend: it never touches the balance and is counted on its own.
     Amounts are kept to the cent. Nothing here moves real money; it is a record. */
  const MONEY_KINDS = core.MONEY_KINDS = ['in', 'out', 'saved'];
  const MONEY_CATEGORIES = core.MONEY_CATEGORIES = { in: ['生活费', '兼职', '奖学金', '红包', '退款', '其他'], out: ['餐饮', '交通', '学习', '购物', '娱乐', '住宿', '其他'], saved: ['餐饮', '购物', '娱乐', '交通', '其他'] };
  const cents = core.cents = (value) => Math.round(Number(value) * 100) / 100;
  function moneyFields(f) {
    if (!MONEY_KINDS.includes(f.kind)) throw new Error('请选择是收入、支出还是忍住没花');
    const amount = cents(f.amount);
    if (!(amount > 0 && amount <= 1e8)) throw new Error('金额请填大于 0 的数字');
    if (!validDate(f.date)) throw new Error('请选择日期');
    const category = cleanText(f.category, 12) || '其他';
    return { kind: f.kind, amount, date: f.date, category, note: cleanText(f.note, 120), ...(validTime(f.time) ? { time: f.time } : {}) };
  }
  const moneyEntry = core.moneyEntry = (f, now) => ({ id: uid('y'), ...moneyFields(f), createdAt: now });
  function addMoney(state, f, now) { const s = clone(state); s.money.entries.push(moneyEntry(f, now)); return s; }
  function updateMoney(state, id, f) {
    const s = clone(state);
    const i = s.money.entries.findIndex((e) => e.id === id);
    if (i < 0) throw new Error('这笔记录已不存在');
    s.money.entries[i] = { id, createdAt: s.money.entries[i].createdAt, ...moneyFields(f) };
    return s;
  }
  function setMoneySettings(state, f) {
    const s = clone(state);
    if (f.opening !== undefined) { const n = Number(f.opening === '' ? 0 : f.opening); if (!Number.isFinite(n) || Math.abs(n) > 1e9) throw new Error('初始资金请填数字'); s.money.opening = cents(n); }
    if (f.openingDate !== undefined) s.money.openingDate = validDate(f.openingDate) ? f.openingDate : null;
    if (f.monthly !== undefined) { const n = f.monthly === '' || f.monthly == null ? null : Number(f.monthly); if (n !== null && !(n > 0 && n <= 1e8)) throw new Error('每月生活费请填大于 0 的数字，或者留空'); s.money.monthly = n === null ? null : cents(n); }
    if (f.symbol !== undefined) s.money.symbol = cleanText(f.symbol, 3) || '¥';
    if (f.share !== undefined) s.money.share = f.share === true;
    return s;
  }
  /* Entries in the order they happened: by day, then by the time given, then by when they were written down. */
  const moneyOrder = (a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99') || (a.createdAt || 0) - (b.createdAt || 0);
  const signed = (e) => (e.kind === 'in' ? e.amount : e.kind === 'out' ? -e.amount : 0);
  /* Entries dated before the opening date are history: they are listed but do not change the balance. */
  const counts = (money, e) => !money.openingDate || e.date >= money.openingDate;
  function moneySummary(state, today) {
    const m = state.money;
    const month = today.slice(0, 7);
    const live = m.entries.filter((e) => counts(m, e) && e.date <= today);
    const inMonth = m.entries.filter((e) => e.date.slice(0, 7) === month && e.date <= today);
    const total = (list, kind) => cents(sum(list.filter((e) => e.kind === kind), (e) => e.amount));
    const lastDay = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
    const daysLeft = lastDay - Number(today.slice(8)) + 1; // counting today
    const spent = total(inMonth, 'out');
    const left = m.monthly == null ? null : cents(m.monthly - spent);
    return {
      balance: cents(m.opening + sum(live, signed)),
      today: { in: total(live.filter((e) => e.date === today), 'in'), out: total(live.filter((e) => e.date === today), 'out') },
      month: { in: total(inMonth, 'in'), out: spent, net: cents(total(inMonth, 'in') - spent), saved: total(inMonth, 'saved'), savedCount: inMonth.filter((e) => e.kind === 'saved').length },
      budget: m.monthly == null ? null : { monthly: m.monthly, spent, left, daysLeft, perDay: left > 0 ? cents(left / daysLeft) : 0, over: left < 0 ? cents(-left) : 0 },
      piggy: { total: total(m.entries, 'saved'), count: m.entries.filter((e) => e.kind === 'saved').length },
    };
  }
  /* The balance as candles: where it stood when the period opened and closed, and the highest and
     lowest it reached on the way, following the entries in order. `unit` is 'day' or 'week'. */
  function moneyCandles(state, today, unit, count) {
    const m = state.money;
    const span = unit === 'week' ? 7 : 1;
    const lastStart = unit === 'week' ? weekStart(today) : today;
    const firstStart = addDays(lastStart, -(count - 1) * span);
    const live = m.entries.filter((e) => counts(m, e) && e.kind !== 'saved' && e.date <= today).sort(moneyOrder);
    let balance = cents(m.opening + sum(live.filter((e) => e.date < firstStart), signed));
    const out = [];
    for (let i = 0; i < count; i++) {
      const start = addDays(firstStart, i * span);
      const end = addDays(start, span - 1);
      const open = balance;
      let high = open, low = open, flowIn = 0, flowOut = 0;
      for (const e of live) {
        if (e.date < start || e.date > end) continue;
        balance = cents(balance + signed(e));
        if (e.kind === 'in') flowIn = cents(flowIn + e.amount); else flowOut = cents(flowOut + e.amount);
        high = Math.max(high, balance); low = Math.min(low, balance);
      }
      out.push({ start, end: end > today ? today : end, open, close: balance, high, low, in: flowIn, out: flowOut, entries: live.filter((e) => e.date >= start && e.date <= end).length });
    }
    return out;
  }
  /* Where the money came from and went, by category, between two dates. Largest first. */
  function moneyFlow(state, from, to) {
    const group = (kind) => {
      const map = {};
      for (const e of state.money.entries) if (e.kind === kind && e.date >= from && e.date <= to) map[e.category] = cents((map[e.category] || 0) + e.amount);
      const total = cents(sum(Object.values(map), (n) => n));
      return { total, items: Object.entries(map).map(([category, amount]) => ({ category, amount, share: total ? amount / total : 0 })).sort((a, b) => b.amount - a.amount) };
    };
    return { in: group('in'), out: group('out'), saved: group('saved') };
  }
  /* A line such as "花了15买奶茶", "收入 500 兼职" or "忍住没买奶茶 15块", for use without a model. */
  function parseMoney(line, today) {
    const text = String(line).trim();
    const kind = /忍住|没买|没花|省下|省了/.test(text) ? 'saved' : /收入|赚了?|进账|收到|工资|到账/.test(text) ? 'in' : /花了?|支出|买了?|付了?|消费/.test(text) ? 'out' : null;
    if (!kind) return null;
    // "买3本书" is a task, not a purchase of 3: a weak cue needs a money word or a unit beside the number.
    const strong = /花了|支出|消费|收入|赚了|进账|到账|忍住|省了|省下|没买|没花/.test(text);
    if (!strong && !/\d\s*(?:元|块)|[¥$]\s*\d|生活费|工资|奖学金|红包|钱/.test(text)) return null;
    const when = core.readWhen(text, today);
    const amount = when.rest.match(/(\d+(?:\.\d{1,2})?)\s*(?:元|块钱?|rmb|¥|\$)?/i);
    if (!amount || !(Number(amount[1]) > 0)) return null;
    const note = cleanText(when.rest.replace(amount[0], ' ').replace(/忍住了?|没买|没花|省下了?|省了|收入|赚了|进账|收到|到账|花了|花|支出|买了|买|付了|消费|今天|了$/g, ' '), 120);
    const guess = (words) => (Object.entries(words).find(([, re]) => re.test(text)) || ['其他'])[0];
    const category = kind === 'in' ? guess({ 生活费: /生活费/, 兼职: /兼职|工资|家教/, 奖学金: /奖学金|助学金/, 红包: /红包|压岁/, 退款: /退款|退了/ })
      : guess({ 餐饮: /奶茶|咖啡|饭|餐|外卖|零食|水果|食堂|早餐|午餐|晚餐|夜宵|喝|吃/, 交通: /地铁|公交|打车|车费|机票|火车|高铁|加油/, 学习: /书|教材|课|打印|文具|资料/, 购物: /衣|鞋|淘宝|京东|网购|日用/, 娱乐: /电影|游戏|会员|演出|KTV/i, 住宿: /房租|宿舍|水电|住宿/ });
    return { type: 'log_money', kind, amount: cents(amount[1]), category, note, date: when.date && when.date <= today ? when.date : null };
  }
});
