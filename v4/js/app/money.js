/* T计划 v4 界面 · money：收支：记账、余额 K 线、存钱罐。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, change, commit, dateLabel, h, icon, plainDate, replaceContent, sv, toast, today, undoable } = app;
  Object.assign(app, { openMoneyDialog, renderMoney });
  /* ---------- money: income in red, spending in green, the balance as candles, and a piggy bank ----------
     Red for money coming in and green for money going out follows the convention of Chinese market
     software, as the user asked. Every coloured figure also carries a + or − sign or a label, and
     rising candles are hollow while falling ones are filled, so colour is never the only cue. */
  const money = app.money = (n) => { const v = Math.abs(n); return (n < 0 ? '−' : '') + app.state.money.symbol + v.toLocaleString('zh-CN', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }); };
  const signedMoney = (n) => (n > 0 ? '+' : '') + money(n);
  const KIND_NAME = { in: '收入', out: '支出', saved: '忍住没花' };
  const moneyUi = { unit: 'day', filter: 'all', month: null, query: '', from: null, to: null };
  function openMoneyDialog(entry, preset = {}) {
    let kind = entry ? entry.kind : preset.kind || 'out';
    let category = entry ? entry.category : '';
    const kinds = h('div', { class: 'segmented money-kinds', role: 'group', 'aria-label': '这是哪一种' });
    const cats = h('div', { class: 'when-row' });
    const noteLabel = h('span', {});
    const drawKind = () => {
      kinds.replaceChildren(...[['out', '支出（流出）'], ['in', '收入（流入）'], ['saved', '忍住没花']].map(([id, label]) => h('button', { type: 'button', class: 'k-' + id + (kind === id ? ' on' : ''), 'aria-pressed': String(kind === id), onclick: () => { kind = id; if (!C.MONEY_CATEGORIES[kind].includes(category)) category = ''; drawKind(); } }, label)));
      cats.replaceChildren(...C.MONEY_CATEGORIES[kind].map((c) => h('button', { type: 'button', class: 'when-chip' + (category === c ? ' on' : ''), 'aria-pressed': String(category === c), onclick: () => { category = c; drawKind(); } }, c)));
      noteLabel.textContent = kind === 'saved' ? '本来想买什么' : kind === 'in' ? '从哪来的（可以不填）' : '花在什么上（可以不填）';
    };
    drawKind();
    const form = app.openDialog(entry ? '修改这一笔' : kind === 'saved' ? '忍住了一次' : '记一笔', [
      kinds,
      app.field('金额（' + app.state.money.symbol + '）', h('input', { name: 'amount', type: 'number', min: 0.01, step: 'any', inputMode: 'decimal', value: entry ? entry.amount : preset.amount || '', placeholder: '例如 15' })),
      h('div', { class: 'field' }, h('span', {}, '类别'), cats),
      h('label', { class: 'field' }, noteLabel, h('input', { name: 'note', maxLength: 120, value: entry ? entry.note || '' : preset.note || '' })),
      h('div', { class: 'row' },
        app.field('日期', h('input', { name: 'date', type: 'date', max: today(), value: entry ? entry.date : today() })),
        app.field('时间（可以留空）', h('input', { name: 'time', type: 'time', value: entry ? entry.time || '' : '' }))),
      app.whenHelp(() => form, { kind: 'past', time: true }),
      h('p', { class: 'sub' }, '「忍住没花」不改变余额，只记进存钱罐。'),
    ], [
      entry ? h('button', { type: 'button', class: 'btn danger', onclick: () => { undoable('这一笔已删除', () => change((s) => { s.money.entries = s.money.entries.filter((x) => x.id !== entry.id); })); app.closeDialog(); } }, '删除') : null,
      h('span', { class: 'grow' }), app.cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        const values = { kind, amount: form.amount.value, category: category || '其他', note: form.note.value, date: form.date.value, time: form.time.value };
        if (values.date > today()) return toast('不能记还没到的日期');
        try { if (commit(entry ? C.updateMoney(app.state, entry.id, values) : C.addMoney(app.state, values, Date.now()))) { app.closeDialog(); if (!entry && kind === 'saved') toast('忍住了，存钱罐 +' + money(Number(values.amount))); } }
        catch (error) { toast(error.message); }
      } }, '保存'),
    ]);
    form.amount.focus();
  }
  function openMoneySettings() {
    const m = app.state.money;
    const form = app.openDialog('收支设置', [
      h('div', { class: 'row' },
        app.field('初始资金（开始记账时手里有多少）', h('input', { name: 'opening', type: 'number', step: 'any', value: m.opening || '', placeholder: '0' })),
        app.field('从哪天起算（可以留空）', h('input', { name: 'openingDate', type: 'date', max: today(), value: m.openingDate || '' }))),
      h('p', { class: 'sub' }, '余额 = 初始资金 + 收入 − 支出。填了起算日期后，这天之前的记录仍然列出，但不计入余额。'),
      h('div', { class: 'row' },
        app.field('每月生活费（可以留空）', h('input', { name: 'monthly', type: 'number', min: 0, step: 'any', value: m.monthly || '', placeholder: '例如 1500' })),
        app.field('货币符号', h('input', { name: 'symbol', maxLength: 3, value: m.symbol }))),
      h('p', { class: 'sub' }, '填了每月生活费后，会显示这个月已经花了多少、还剩多少、平均每天还能花多少。它只是一个预算，不会自动记成收入；收到生活费时请自己记一笔收入。'),
      h('label', { class: 'chk-line' }, h('input', { name: 'share', type: 'checkbox', checked: m.share }), h('span', {}, '让规划助手看到收支概况（余额、本月收入和支出、生活费剩余）。不勾选时，这些数字不会发给模型。')),
    ], [
      h('span', { class: 'grow' }), app.cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        try { if (commit(C.setMoneySettings(app.state, { opening: form.opening.value, openingDate: form.openingDate.value, monthly: form.monthly.value, symbol: form.symbol.value, share: form.share.checked }))) app.closeDialog(); }
        catch (error) { toast(error.message); }
      } }, '保存'),
    ]);
    form.opening.focus();
  }
  /* The balance as candles over a flow pane, like a stock chart: price above, volume below. */
  function candleChart(root, hint, onPick) {
    const t = today();
    const candles = C.moneyCandles(app.state, t, moneyUi.unit, moneyUi.unit === 'week' ? 16 : 30);
    const W = 760, H = 300, left = 56, right = 10, top = 10, priceH = 176, gap = 26, flowH = H - top - priceH - gap - 20;
    const lo = Math.min(...candles.map((c) => c.low)), hi = Math.max(...candles.map((c) => c.high));
    const pad = (hi - lo || Math.max(10, Math.abs(hi) * 0.1)) * 0.12;
    const min = lo - pad, max = hi + pad;
    const y = (v) => top + (1 - (v - min) / (max - min)) * priceH;
    const slot = (W - left - right) / candles.length, bodyW = Math.max(3, Math.min(14, slot * 0.6));
    const flowMax = Math.max(1, ...candles.map((c) => Math.max(c.in, c.out)));
    const mid = top + priceH + gap + flowH / 2;
    const short = (v) => (Math.abs(v) >= 10000 ? (Math.round(v / 100) / 100) + '万' : String(Math.round(v)));
    const label = (c) => (moneyUi.unit === 'week' ? plainDate(c.start) + ' – ' + plainDate(c.end) : plainDate(c.start) + (c.start === t ? '（今天）' : ''));
    const ticks = [0, 1, 2, 3].map((i) => min + ((max - min) * i) / 3);
    const svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'money-chart', role: 'img', 'aria-label': '余额走势：' + (moneyUi.unit === 'week' ? '最近 16 周' : '最近 30 天') + '，从 ' + money(candles[0].open) + ' 到 ' + money(candles[candles.length - 1].close) },
      ticks.map((v) => [sv('line', { class: 'viz-ring', x1: left, x2: W - right, y1: y(v).toFixed(1), y2: y(v).toFixed(1) }), (() => { const text = sv('text', { class: 'viz-axis', x: left - 6, y: y(v).toFixed(1), 'text-anchor': 'end', 'dominant-baseline': 'middle' }); text.textContent = short(v); return text; })()]),
      sv('line', { class: 'viz-ring', x1: left, x2: W - right, y1: mid, y2: mid }),
      (() => { const a = sv('text', { class: 'viz-axis', x: left - 6, y: mid - flowH / 4, 'text-anchor': 'end', 'dominant-baseline': 'middle' }); a.textContent = '流入'; const b = sv('text', { class: 'viz-axis', x: left - 6, y: mid + flowH / 4, 'text-anchor': 'end', 'dominant-baseline': 'middle' }); b.textContent = '流出'; return [a, b]; })(),
      candles.map((c, i) => {
        const cx = left + slot * (i + 0.5), up = c.close >= c.open, flat = c.entries === 0;
        const bodyTop = y(Math.max(c.open, c.close)), bodyH = Math.max(1.5, Math.abs(y(c.open) - y(c.close)));
        const inH = (c.in / flowMax) * (flowH / 2 - 2), outH = (c.out / flowMax) * (flowH / 2 - 2);
        const xLabel = i % (moneyUi.unit === 'week' ? 3 : 5) === (candles.length - 1) % (moneyUi.unit === 'week' ? 3 : 5) ? (() => { const text = sv('text', { class: 'viz-axis', x: cx.toFixed(1), y: H - 6, 'text-anchor': 'middle' }); text.textContent = Number(c.start.slice(5, 7)) + '/' + Number(c.start.slice(8)); return text; })() : null;
        return [
          flat ? sv('line', { class: 'candle-flat', x1: (cx - bodyW / 2).toFixed(1), x2: (cx + bodyW / 2).toFixed(1), y1: y(c.close).toFixed(1), y2: y(c.close).toFixed(1) })
            : [sv('line', { class: 'candle-wick ' + (up ? 'up' : 'down'), x1: cx.toFixed(1), x2: cx.toFixed(1), y1: y(c.high).toFixed(1), y2: y(c.low).toFixed(1) }),
              sv('rect', { class: 'candle-body ' + (up ? 'up' : 'down'), x: (cx - bodyW / 2).toFixed(1), y: bodyTop.toFixed(1), width: bodyW.toFixed(1), height: bodyH.toFixed(1), rx: 1.5 })],
          c.in ? sv('rect', { class: 'flow-in', x: (cx - bodyW / 2).toFixed(1), y: (mid - 1 - inH).toFixed(1), width: bodyW.toFixed(1), height: Math.max(1, inH).toFixed(1), rx: 1.5 }) : null,
          c.out ? sv('rect', { class: 'flow-out', x: (cx - bodyW / 2).toFixed(1), y: (mid + 1).toFixed(1), width: bodyW.toFixed(1), height: Math.max(1, outH).toFixed(1), rx: 1.5 }) : null,
          xLabel,
          hint(sv('rect', { class: 'viz-hit candle-hit', x: (left + slot * i).toFixed(1), y: top, width: slot.toFixed(1), height: H - top - 20, tabindex: 0, role: 'button', 'aria-label': label(c) + '：开 ' + money(c.open) + '，收 ' + money(c.close) + '，流入 ' + money(c.in) + '，流出 ' + money(c.out) }),
            [label(c), '开 ' + money(c.open) + '　收 ' + money(c.close), '高 ' + money(c.high) + '　低 ' + money(c.low), '流入 +' + money(c.in) + '　流出 −' + money(c.out), c.entries ? c.entries + ' 笔 · 点一下看明细' : '没有收支'], (el) => { el.addEventListener('click', () => onPick(c)); el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(c); } }); }),
        ];
      }));
    root.append(h('div', { class: 'chart-scroll' }, svg));
    return candles;
  }
  function renderMoney() {
    const t = today();
    const m = app.state.money;
    const sum = C.moneySummary(app.state, t);
    const month = moneyUi.month || t.slice(0, 7);
    const monthStart = month + '-01';
    const monthEnd = month === t.slice(0, 7) ? t : C.todayISO(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0, 12));
    const flow = C.moneyFlow(app.state, monthStart, monthEnd);
    const old = $('.money-scroll');
    const scrollAt = old ? old.scrollTop : 0;
    const typing = document.activeElement && document.activeElement.classList.contains('money-search');
    const shiftMonth = (n) => { const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1, 12); moneyUi.month = C.todayISO(d).slice(0, 7); moneyUi.from = moneyUi.to = null; app.render(); };
    const root = h('div', { class: 'money-scroll money' });
    const tip = h('div', { class: 'viz-tip', role: 'status', hidden: true });
    const hint = (el, lines, more) => {
      const show = () => {
        tip.replaceChildren(...lines.map((line, i) => h(i ? 'span' : 'strong', {}, line)));
        tip.hidden = false;
        const box = el.getBoundingClientRect(), home = root.getBoundingClientRect();
        tip.style.left = Math.min(Math.max(box.left + box.width / 2 - home.left, 110), home.width - 110) + 'px';
        tip.style.top = box.top - home.top + root.scrollTop + 20 + 'px';
      };
      el.addEventListener('pointerenter', show); el.addEventListener('focus', show);
      el.addEventListener('pointerleave', () => { tip.hidden = true; }); el.addEventListener('blur', () => { tip.hidden = true; });
      if (more) more(el);
      return el;
    };
    const figure = (value, label, cls, sub) => h('div', { class: 'money-fig ' + (cls || '') }, h('strong', {}, value), h('small', {}, label), sub ? h('span', { class: 'sub' }, sub) : null);
    const figures = h('div', { class: 'money-figs' },
      figure(money(sum.balance), '当前余额', '', '初始 ' + money(m.opening) + (m.openingDate ? ' · 从 ' + plainDate(m.openingDate) + ' 起算' : '')),
      figure('+' + money(sum.month.in), '本月流入', 'in'),
      figure('−' + money(sum.month.out), '本月流出', 'out'),
      figure(signedMoney(sum.month.net), '本月净流入', sum.month.net >= 0 ? 'in' : 'out'),
      sum.budget ? figure(money(sum.budget.left), sum.budget.over ? '生活费已超支' : '本月生活费还剩', sum.budget.over ? 'warn' : '', sum.budget.over ? '超出 ' + money(sum.budget.over) : '还有 ' + sum.budget.daysLeft + ' 天，平均每天 ' + money(sum.budget.perDay))
        : h('button', { class: 'money-fig hint', onclick: openMoneySettings }, h('strong', {}, '未设'), h('small', {}, '每月生活费'), h('span', { class: 'sub' }, '点这里设置')),
      figure(money(sum.piggy.total), '存钱罐', 'piggy', sum.piggy.count ? '忍住了 ' + sum.piggy.count + ' 次' : '还没有忍住过'));

    // --- chart
    const chartCard = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, '余额走势'),
        h('div', { class: 'segmented slim', role: 'group', 'aria-label': 'K 线周期' }, [['day', '日 K'], ['week', '周 K']].map(([id, label]) => h('button', { class: moneyUi.unit === id ? 'on' : '', 'aria-pressed': String(moneyUi.unit === id), onclick: () => { moneyUi.unit = id; app.render(); } }, label)))),
      h('div', { class: 'viz-legend' }, h('span', {}, h('i', { class: 'candle-key up' }), '余额上升（空心红）'), h('span', {}, h('i', { class: 'candle-key down' }), '余额下降（实心绿）'), h('span', {}, h('i', { class: 'flow-key in' }), '流入'), h('span', {}, h('i', { class: 'flow-key out' }), '流出')));
    const candles = candleChart(chartCard, hint, (c) => { moneyUi.month = c.start.slice(0, 7); moneyUi.from = c.start; moneyUi.to = c.end; moneyUi.filter = 'all'; app.render(); });
    chartCard.append(h('p', { class: 'sub' }, '每根柱是一' + (moneyUi.unit === 'week' ? '周' : '天') + '：上下两端是当' + (moneyUi.unit === 'week' ? '周' : '天') + '余额到过的最高和最低，柱体是开始和结束时的余额。下面一栏是流入（向上）和流出（向下）。'),
      h('details', { class: 'viz-table' }, h('summary', {}, '用表格看'), h('table', {}, h('thead', {}, h('tr', {}, ['日期', '开', '收', '高', '低', '流入', '流出'].map((x) => h('th', {}, x)))),
        h('tbody', {}, [...candles].reverse().filter((c) => c.entries).slice(0, 40).map((c) => h('tr', {}, [moneyUi.unit === 'week' ? plainDate(c.start) + '起' : plainDate(c.start), money(c.open), money(c.close), money(c.high), money(c.low), '+' + money(c.in), '−' + money(c.out)].map((x) => h('td', {}, x))))))));

    // --- flow by category
    const flowList = (group, cls, sign) => (group.items.length ? h('div', { class: 'flow-list' }, group.items.map((x) => h('div', { class: 'flow-row' },
      h('span', { class: 'flow-name' }, x.category), h('span', { class: 'flow-track' }, h('i', { class: cls, style: 'width:' + Math.max(2, x.share * 100).toFixed(1) + '%' })),
      h('b', {}, sign + money(x.amount)), h('small', {}, Math.round(x.share * 100) + '%')))) : h('p', { class: 'empty' }, '这个月还没有。'));
    const monthLabel = Number(month.slice(0, 4)) + ' 年 ' + Number(month.slice(5, 7)) + ' 月';
    const flowCard = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, '资金流向 · ' + monthLabel),
        h('div', { class: 'row tight' }, h('button', { class: 'btn ghost', onclick: () => shiftMonth(-1) }, '‹ 上月'), h('button', { class: 'btn ghost', disabled: month >= t.slice(0, 7), onclick: () => shiftMonth(1) }, '下月 ›'))),
      h('div', { class: 'flow-net ' + (flow.in.total - flow.out.total >= 0 ? 'in' : 'out') }, h('span', {}, '净流入'), h('strong', {}, signedMoney(Math.round((flow.in.total - flow.out.total) * 100) / 100)),
        h('span', { class: 'sub' }, '流入 +' + money(flow.in.total) + ' · 流出 −' + money(flow.out.total))),
      h('div', { class: 'flow-cols' },
        h('div', {}, h('h4', {}, '流出去了哪里'), flowList(flow.out, 'out', '−')),
        h('div', {}, h('h4', {}, '流入从哪里来'), flowList(flow.in, 'in', '+'))));

    // --- piggy bank
    const savedList = m.entries.filter((e) => e.kind === 'saved').sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    const piggyCard = h('section', { class: 'card piggy-card' },
      h('div', { class: 'card-head' }, h('h3', {}, '存钱罐'), h('button', { class: 'pill soft', onclick: () => app.openComposer('money', '忍住没买 ') }, icon('plus'), '忍住了一次')),
      h('div', { class: 'piggy-total' }, h('strong', {}, money(sum.piggy.total)), h('span', { class: 'sub' }, sum.piggy.count ? '想花但忍住了 ' + sum.piggy.count + ' 次 · 本月 ' + money(sum.month.saved) + '（' + sum.month.savedCount + ' 次）' : '想买一样东西但忍住了，就在这里记一笔。它不改变余额，只是让你看到省下了多少。')),
      savedList.length ? h('div', { class: 'ledger' }, savedList.slice(0, 5).map((e) => h('button', { class: 'ledger-row', onclick: () => openMoneyDialog(e) }, h('span', { class: 'sub' }, dateLabel(e.date).split(' ')[0]), h('span', { class: 'ledger-what' }, e.note || e.category), h('b', { class: 'amt piggy' }, money(e.amount)))),
        flow.saved.items.length ? h('p', { class: 'sub' }, '本月忍住最多的是：' + flow.saved.items.slice(0, 3).map((x) => x.category + ' ' + money(x.amount)).join('、')) : null) : null);

    // --- ledger: every entry, traceable
    const q = moneyUi.query.trim().toLowerCase();
    const from = moneyUi.from || monthStart, to = moneyUi.to || monthEnd;
    const rows = m.entries.filter((e) => e.date >= from && e.date <= to && (moneyUi.filter === 'all' || e.kind === moneyUi.filter) && (!q || (e.note + ' ' + e.category).toLowerCase().includes(q)))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '') || (b.createdAt || 0) - (a.createdAt || 0));
    const byDay = [];
    for (const e of rows) { const last = byDay[byDay.length - 1]; if (last && last.date === e.date) last.items.push(e); else byDay.push({ date: e.date, items: [e] }); }
    const amount = (e) => h('b', { class: 'amt ' + (e.kind === 'saved' ? 'piggy' : e.kind) }, e.kind === 'in' ? '+' + money(e.amount) : e.kind === 'out' ? '−' + money(e.amount) : money(e.amount));
    const search = h('input', { class: 'money-search', type: 'search', value: moneyUi.query, placeholder: '搜索备注或类别', 'aria-label': '搜索收支', maxLength: 40,
      oninput: (e) => { if (e.isComposing) return; moneyUi.query = e.target.value; app.render(); }, oncompositionend: (e) => { moneyUi.query = e.target.value; app.render(); } });
    const ledgerCard = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, '明细 · ' + (moneyUi.from ? (moneyUi.from === moneyUi.to ? plainDate(moneyUi.from) : plainDate(moneyUi.from) + ' – ' + plainDate(moneyUi.to)) : monthLabel)),
        moneyUi.from ? h('button', { class: 'pill soft', onclick: () => { moneyUi.from = moneyUi.to = null; app.render(); } }, '看整个月') : h('span', { class: 'sub' }, rows.length + ' 笔')),
      h('div', { class: 'row tight' }, h('div', { class: 'segmented slim', role: 'group', 'aria-label': '筛选' }, [['all', '全部'], ['in', '流入'], ['out', '流出'], ['saved', '存钱罐']].map(([id, label]) => h('button', { class: moneyUi.filter === id ? 'on' : '', 'aria-pressed': String(moneyUi.filter === id), onclick: () => { moneyUi.filter = id; app.render(); } }, label))), search),
      byDay.length ? h('div', { class: 'ledger' }, byDay.map((day) => {
        const net = day.items.reduce((n, e) => n + (e.kind === 'in' ? e.amount : e.kind === 'out' ? -e.amount : 0), 0);
        return [h('div', { class: 'ledger-day' }, h('span', {}, dateLabel(day.date)), day.items.some((e) => e.kind !== 'saved') ? h('span', { class: 'sub' }, '当天净 ' + signedMoney(Math.round(net * 100) / 100)) : null),
          ...day.items.map((e) => h('button', { class: 'ledger-row', title: '修改这一笔', onclick: () => openMoneyDialog(e) },
            h('i', { class: 'ledger-mark ' + e.kind, 'aria-hidden': 'true' }), h('span', { class: 'sub' }, e.time || KIND_NAME[e.kind]),
            h('span', { class: 'ledger-what' }, e.note || e.category, e.note ? h('small', {}, e.category + (e.time ? ' · ' + KIND_NAME[e.kind] : '')) : null), amount(e)))];
      })) : h('p', { class: 'empty' }, m.entries.length ? '这个范围里没有符合条件的记录。' : '还没有任何记录。点右上角「记一笔」，或者在聊天里写「花了15买奶茶」「收到生活费1500」「忍住没买奶茶 15块」。'));

    root.append(figures, h('div', { class: 'money-grid' }, h('div', { class: 'review-col' }, chartCard, ledgerCard), h('div', { class: 'review-col' }, flowCard, piggyCard)), tip);
    replaceContent($('#main'),
      h('header', { class: 'tt-header' }, h('div', {}, h('h2', {}, '收支'), h('p', { class: 'sub' }, '红色是流入，绿色是流出。只是记录，不连接银行，也不会动真实的钱。' + (m.share ? '助手可以看到收支概况。' : '这些数字不会发给模型。'))),
        h('div', { class: 'tt-actions' }, h('button', { class: 'btn outline', onclick: openMoneySettings }, '初始资金与生活费'), h('button', { class: 'btn outline', onclick: () => app.openComposer('money', '忍住没买 ') }, '忍住了一次'), h('button', { class: 'btn dark', onclick: () => app.openComposer('money') }, icon('plus'), '记一笔'))),
      root);
    root.scrollTop = scrollAt;
    if (typing) { const box = $('.money-search'); box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
  }
})(window.TPlanApp);
