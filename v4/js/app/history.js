/* T计划 v4 界面 · history：回看里的长期视图：日历、每周合计、成长轨迹。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { C, h, minutesLabel, plainDate, space, tagColor, today } = app;
  Object.assign(app, { dayAccordion, streaks, sv, trajectoryCard });
  /* ---------- review ---------- */
  /* Seven narrow day strips side by side. Clicking one widens it while the others narrow together;
     its details fade in only after the width has settled, so text is never squeezed mid-animation. */
  app.reviewDay = null;
  function dayAccordion(days, sessions, max) {
    const t = today();
    if (!days.includes(app.reviewDay)) app.reviewDay = days.includes(t) ? t : days[0];
    const box = h('div', { class: 'accordion', role: 'tablist', 'aria-label': '本周每天' });
    days.forEach((d, i) => {
      const mine = sessions.filter((x) => x.date === d);
      const minutes = mine.reduce((n, x) => n + x.actual, 0);
      const done = app.state.tasks.filter((x) => x.done && x.doneAt && C.todayISO(new Date(x.doneAt)) === d);
      const planned = app.state.tasks.filter((x) => x.date === d);
      const open = d === app.reviewDay;
      const strip = h('button', {
        class: 'strip' + (open ? ' open' : '') + (d === t ? ' today' : ''), role: 'tab', 'aria-selected': String(open),
        'aria-label': plainDate(d) + '，专注 ' + minutes + ' 分钟，完成 ' + done.length + ' 项',
        style: '--level:' + (minutes / max).toFixed(3),
        onclick: () => {
          app.reviewDay = d;
          for (const other of box.children) { other.classList.toggle('open', other === strip); other.setAttribute('aria-selected', String(other === strip)); }
        },
      },
        h('span', { class: 'strip-top' }, h('span', { class: 'strip-day' }, '一二三四五六日'[i]), h('span', { class: 'strip-min' }, minutes ? String(minutes) : '')),
        // One character per line: a plain column reads upright in every browser.
        h('span', { class: 'strip-name', 'aria-hidden': 'true' }, [...(d === t ? '今天' : '周' + '一二三四五六日'[i])].map((ch) => h('span', {}, ch))),
        h('span', { class: 'strip-content' },
          h('strong', {}, plainDate(d) + ' 周' + '一二三四五六日'[i] + (d === t ? '（今天）' : '')),
          h('span', { class: 'strip-stats' },
            h('span', {}, h('b', {}, minutesLabel(minutes)), '专注'),
            h('span', {}, h('b', {}, String(mine.length)), '计时段'),
            h('span', {}, h('b', {}, done.length + (planned.length ? ' / ' + planned.length : '')), planned.length ? '完成 / 安排' : '完成')),
          done.length ? h('span', { class: 'strip-list' }, done.slice(0, 4).map((x) => h('span', {}, '✓ ' + x.title)), done.length > 4 ? h('span', { class: 'sub' }, '还有 ' + (done.length - 4) + ' 项') : null)
            : h('span', { class: 'sub' }, d > t ? '这一天还没到。' : '这一天没有完成的任务记录。')));
      box.append(strip);
    });
    return box;
  }
  app.reviewOffset = 0; // 0 is this week, -1 the week before, and so on
  let reviewBalanceBy = 'space'; // the growth card reads time by space or by tag
  /* ---------- the longer view on the review page: a calendar of recorded time, weekly totals, and where the time went ---------- */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs, ...children) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs || {})) if (value != null && value !== false) el.setAttribute(key, value);
    for (const child of children.flat(Infinity)) if (child != null && child !== false) el.append(child);
    return el;
  }
  /* Runs of days with recorded time: the longest one, and the one that reaches today (or yesterday,
     since today may simply not be over yet). */
  function streaks(days, t) {
    let longest = 0, run = 0;
    for (const d of days) { if (d.minutes === null) break; run = d.minutes > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
    const past = days.filter((d) => d.minutes !== null);
    let i = past.length - 1;
    if (i >= 0 && past[i].date === t && !past[i].minutes) i--;
    let current = 0;
    for (; i >= 0 && past[i].minutes > 0; i--) current++;
    return { longest, current };
  }
  const shortTime = app.shortTime = (m) => (m >= 60 ? (m % 60 ? Math.floor(m / 60) + 'h' + (m % 60) + 'm' : m / 60 + 'h') : m + 'm');
  function trajectoryCard(goToWeek) {
    const t = today();
    const data = C.trajectory(app.state, t);
    const root = h('section', { class: 'card viz' });
    const tip = h('div', { class: 'viz-tip', role: 'status', hidden: true });
    /* One tooltip for every mark in the card: shown on hover and on keyboard focus. */
    const hint = (el, lines) => {
      const show = () => {
        tip.replaceChildren(...lines.map((line, i) => h(i ? 'span' : 'strong', {}, line)));
        tip.hidden = false;
        const box = el.getBoundingClientRect(), home = root.getBoundingClientRect();
        const left = Math.min(Math.max(box.left + box.width / 2 - home.left, 80), home.width - 80);
        tip.style.left = left + 'px';
        tip.style.top = box.top - home.top - 8 + 'px';
      };
      el.addEventListener('pointerenter', show); el.addEventListener('focus', show);
      el.addEventListener('pointerleave', () => { tip.hidden = true; }); el.addEventListener('blur', () => { tip.hidden = true; });
      return el;
    };
    const weekdayOf = (date) => '周' + '日一二三四五六'[new Date(date + 'T12:00:00').getDay()];
    const block = (title, extra, ...body) => h('div', { class: 'viz-block' }, h('header', { class: 'viz-block-head' }, h('h4', {}, title), extra || null), body);

    // --- the numbers behind the calendar, all read from recorded time
    const past = data.heat.filter((d) => d.minutes !== null);
    const total = past.reduce((n, d) => n + d.minutes, 0);
    const best = past.reduce((b, d) => (d.minutes > b.minutes ? d : b), { minutes: 0 });
    const runs = streaks(data.heat, t);
    const figure = (value, label, note, cls) => h('div', { class: 'viz-fig' + (cls ? ' ' + cls : '') }, h('strong', {}, value), h('span', {}, label), note ? h('small', {}, note) : null);
    const figures = h('div', { class: 'viz-figs' },
      figure(total ? minutesLabel(total) : '0', '20 周累计记录', data.recordedDays ? '有记录的日子平均 ' + minutesLabel(Math.round(total / data.recordedDays)) : null, 'lead'),
      figure(String(data.recordedDays), '有记录的天数', '共 ' + past.length + ' 天'),
      figure(runs.current + ' 天', '当前连续', runs.current ? '到' + (past.length && past[past.length - 1].minutes ? '今天' : '昨天') : '今天记一段就开始', runs.current ? 'hot' : ''),
      figure(runs.longest + ' 天', '最长连续'),
      figure(best.minutes ? minutesLabel(best.minutes) : '—', '记录最多的一天', best.minutes ? plainDate(best.date) + ' ' + weekdayOf(best.date) : null));

    // --- calendar: one cell per day, darker for more recorded time; it stretches to the width it is given
    const level = (m) => (m === null ? 'future' : m === 0 ? 0 : m <= 15 ? 1 : m <= 30 ? 2 : m <= 60 ? 3 : m <= 120 ? 4 : 5);
    const columns = Array.from({ length: 20 }, (_, w) => data.heat.slice(w * 7, w * 7 + 7));
    const heat = h('div', { class: 'viz-heat', role: 'group', 'aria-label': '最近 20 周每天已记录的时间' },
      h('span', { class: 'viz-heat-corner', 'aria-hidden': 'true' }),
      columns.map((week, w) => h('span', { class: 'viz-heat-month', 'aria-hidden': 'true', style: 'grid-column:' + (w + 2) },
        (w === 0 ? columns[1][0].date.slice(5, 7) === week[0].date.slice(5, 7) : week[0].date.slice(5, 7) !== columns[w - 1][0].date.slice(5, 7)) ? Number(week[0].date.slice(5, 7)) + '月' : '')),
      ['一', '', '三', '', '五', '', '日'].map((x, r) => h('span', { class: 'viz-heat-day', 'aria-hidden': 'true', style: 'grid-row:' + (r + 2) }, x)),
      columns.map((week, w) => week.map((d, r) => {
        const place = 'grid-column:' + (w + 2) + ';grid-row:' + (r + 2);
        return d.minutes === null ? h('span', { class: 'viz-cell future', style: place, 'aria-hidden': 'true' })
          : hint(h('button', { type: 'button', class: 'viz-cell l' + level(d.minutes) + (d.date === t ? ' today' : ''), style: place, 'aria-label': plainDate(d.date) + ' ' + weekdayOf(d.date) + '，' + (d.minutes ? '已记录 ' + minutesLabel(d.minutes) : '没有记录'), onclick: () => goToWeek(d.date) }),
            [plainDate(d.date) + ' ' + weekdayOf(d.date) + (d.date === t ? '（今天）' : ''), d.minutes ? '已记录 ' + minutesLabel(d.minutes) : '没有记录', '点一下看这一周']);
      })));
    const heatLegend = h('div', { class: 'viz-scale' }, h('span', {}, '少'), [['l0', '没有记录'], ['l1', '15 分钟以内'], ['l2', '16–30 分钟'], ['l3', '31–60 分钟'], ['l4', '1–2 小时'], ['l5', '2 小时以上']].map(([cls, label]) => hint(h('i', { class: 'viz-cell ' + cls, tabIndex: 0, 'aria-label': label }), [label])), h('span', {}, '多'));

    // --- weekly totals: twelve columns on one scale, with gridlines and the twelve-week average
    const rawTop = Math.max(60, ...data.weeks.map((w) => w.minutes));
    const tick = [15, 30, 60, 120, 180, 240, 300, 600, 900, 1200, 1800, 3000].find((s) => rawTop / s <= 4) || 6000;
    const top = Math.ceil(rawTop / tick) * tick;
    const ticks = Array.from({ length: top / tick + 1 }, (_, i) => i * tick).reverse();
    const peak = data.weeks.reduce((b, w) => (w.minutes > b.minutes ? w : b), data.weeks[0]);
    const average = Math.round(data.weeks.reduce((n, w) => n + w.minutes, 0) / data.weeks.length);
    const pct = (m) => ((m / top) * 100).toFixed(1) + '%';
    const weekly = h('div', { class: 'viz-bars' },
      h('div', { class: 'viz-bars-axis', 'aria-hidden': 'true' }, ticks.map((v) => h('span', { style: 'bottom:' + pct(v) }, v ? shortTime(v) : '0'))),
      h('div', { class: 'viz-bars-plot', role: 'group', 'aria-label': '最近 12 周每周已记录的时间' },
        ticks.map((v) => h('i', { class: 'viz-gridline' + (v ? '' : ' base'), style: 'bottom:' + pct(v), 'aria-hidden': 'true' })),
        average ? h('div', { class: 'viz-avg', style: 'bottom:' + pct(average), 'aria-hidden': 'true' }, h('span', {}, '平均 ' + shortTime(average))) : null,
        data.weeks.map((w, i) => {
          const current = i === data.weeks.length - 1;
          const label = current || (w === peak && w.minutes) ? shortTime(w.minutes) : '';
          return hint(h('button', { type: 'button', class: 'viz-week' + (current ? ' current' : '') + (w.minutes ? '' : ' empty'), 'aria-label': plainDate(w.monday) + ' 那一周，已记录 ' + minutesLabel(w.minutes) + '，' + w.activeDays + ' 天有记录', onclick: () => goToWeek(w.monday) },
            h('i', { style: 'height:' + (w.minutes ? pct(w.minutes) : '3px') }, label && w.minutes ? h('span', { class: 'viz-week-value' }, label) : null)),
          [plainDate(w.monday) + ' – ' + plainDate(C.addDays(w.monday, 6)) + (current ? '（本周）' : ''), '已记录 ' + minutesLabel(w.minutes), w.activeDays + ' 天有记录', '点一下看这一周']);
        })),
      h('span', { class: 'viz-bars-corner' }),
      h('div', { class: 'viz-bars-labels', 'aria-hidden': 'true' }, data.weeks.map((w, i) => h('span', { class: i === data.weeks.length - 1 ? 'current' : '' }, i === data.weeks.length - 1 ? '本周' : i % 2 === 1 ? Number(w.monday.slice(5, 7)) + '/' + Number(w.monday.slice(8)) : ''))));
    const thisWeek = data.weeks[data.weeks.length - 1].minutes, lastWeek = data.weeks[data.weeks.length - 2].minutes;
    const trend = !thisWeek && !lastWeek ? null : !lastWeek ? '上周没有记录' : (thisWeek >= lastWeek ? '比上周多 ' : '比上周少 ') + minutesLabel(Math.abs(thisWeek - lastWeek));

    // --- balance: the same unit on every axis, the last four weeks over the four before, then the same as ranked bars.
    // It can be read by space or, once tasks carry tags, by tag.
    const byTag = reviewBalanceBy === 'tag' && !!data.tags;
    const source = byTag ? data.tags : data.balance;
    const what = byTag ? '标签' : '分区';
    const color = (a) => (byTag ? (a.tag ? tagColor(a.tag) : 'var(--t3)') : (space(a.id) || {}).color || 'var(--t3)');
    const balanceSwitch = data.tags ? h('div', { class: 'segmented slim', role: 'tablist', 'aria-label': '按什么看' }, [['space', '分区'], ['tag', '标签']].map(([key, label]) =>
      h('button', { role: 'tab', 'aria-selected': String((byTag ? 'tag' : 'space') === key), class: (byTag ? 'tag' : 'space') === key ? 'on' : '', onclick: () => { reviewBalanceBy = key; app.render(); } }, label))) : null;
    let balance;
    if (!source) balance = h('p', { class: 'empty' }, '至少有三个分区时，这里会画出时间在各分区之间的分布。');
    else {
      const axes = source.axes, n = axes.length, size = 300, cx = size / 2, cy = size / 2 + 4, R = 96;
      const rawMax = Math.max(30, ...axes.map((a) => Math.max(a.recent, a.previous)));
      const step = rawMax <= 60 ? 15 : rawMax <= 240 ? 60 : rawMax <= 600 ? 120 : 300;
      const max = Math.ceil(rawMax / step) * step;
      const at = (i, value) => { const angle = -Math.PI / 2 + (i / n) * Math.PI * 2, r = (value / max) * R; return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]; };
      const points = (key) => axes.map((a, i) => at(i, a[key]).map((v) => v.toFixed(1)).join(',')).join(' ');
      // A radar needs at least three axes; with fewer, the ranked bars alone say it better.
      const svg = n < 3 ? null : sv('svg', { viewBox: '0 0 ' + size + ' ' + size, class: 'viz-radar', role: 'img', 'aria-label': '各' + what + '已记录时间：最近 4 周与之前 4 周的对比。旁边的条形列出了同样的数字。' },
        [0.25, 0.5, 0.75, 1].map((f, k) => sv('polygon', { class: 'viz-ring' + (k === 3 ? ' outer' : ''), points: axes.map((_, i) => at(i, max * f).map((v) => v.toFixed(1)).join(',')).join(' ') })),
        axes.map((_, i) => { const [x, y] = at(i, max); return sv('line', { class: 'viz-ring', x1: cx, y1: cy, x2: x.toFixed(1), y2: y.toFixed(1) }); }),
        sv('polygon', { class: 'viz-shape previous', points: points('previous') }),
        sv('polygon', { class: 'viz-shape recent', points: points('recent') }),
        axes.map((a, i) => { const [x, y] = at(i, a.previous); return sv('circle', { class: 'viz-dot previous', cx: x.toFixed(1), cy: y.toFixed(1), r: 3.5 }); }),
        axes.map((a, i) => { const [x, y] = at(i, a.recent); return sv('circle', { class: 'viz-dot recent', cx: x.toFixed(1), cy: y.toFixed(1), r: 4.5 }); }),
        axes.map((a, i) => {
          const [x, y] = at(i, max * 1.2);
          const label = sv('text', { class: 'viz-axis', x: x.toFixed(1), y: y.toFixed(1), 'text-anchor': Math.abs(x - cx) < 12 ? 'middle' : x > cx ? 'start' : 'end', 'dominant-baseline': 'middle' });
          label.textContent = a.name.length > 7 ? a.name.slice(0, 6) + '…' : a.name;
          return label;
        }),
        axes.map((a, i) => { const [x, y] = at(i, Math.max(a.recent, a.previous, max * 0.12)); return hint(sv('circle', { class: 'viz-hit', cx: x.toFixed(1), cy: y.toFixed(1), r: 16, tabindex: 0, role: 'img', 'aria-label': a.name + '：最近 4 周 ' + minutesLabel(a.recent) + '，之前 4 周 ' + minutesLabel(a.previous) }),
          [a.name, '最近 4 周 ' + minutesLabel(a.recent), '之前 4 周 ' + minutesLabel(a.previous)]); }));
      const barMax = Math.max(1, ...axes.map((a) => Math.max(a.recent, a.previous)));
      const ranked = [...axes].sort((a, b) => b.recent - a.recent || b.previous - a.previous);
      balance = [
        h('div', { class: 'viz-legend' }, h('span', {}, h('i', { class: 'viz-key recent' }), '最近 4 周 · ' + minutesLabel(source.recentTotal)), h('span', {}, h('i', { class: 'viz-key previous' }), '之前 4 周 · ' + minutesLabel(source.previousTotal))),
        h('div', { class: 'viz-balance' + (svg ? '' : ' bars-only') }, svg,
          h('ul', { class: 'viz-rank', 'aria-label': '各' + what + '已记录时间' }, ranked.map((a) => {
            const share = source.recentTotal ? Math.round((a.recent / source.recentTotal) * 100) : 0;
            return h('li', {},
              h('span', { class: 'viz-rank-name' }, h('i', { style: 'background:' + color(a) }), a.name),
              h('span', { class: 'viz-rank-value' }, minutesLabel(a.recent), source.recentTotal ? h('small', {}, share + '%') : null),
              h('span', { class: 'viz-rank-track' }, h('i', { class: 'recent', style: 'width:' + ((a.recent / barMax) * 100).toFixed(1) + '%' }), h('i', { class: 'previous', style: 'width:' + ((a.previous / barMax) * 100).toFixed(1) + '%' })),
              h('small', { class: 'viz-rank-prev' }, '之前 4 周 ' + minutesLabel(a.previous)));
          }))),
        h('p', { class: 'viz-note' }, (svg ? '雷达图每条轴是一个' + what + '，单位都是已记录的时间；最外圈是 ' + minutesLabel(max) + '。' : '')
          + (byTag ? '按任务现在的标签统计；没有关联任务的补记算作「没有标签」。' + (source.overlap ? '一个任务有几个标签，它的时间就同时算进每个标签，所以百分比加起来会超过 100%。' : '') : '')),
      ];
    }
    root.append(
      h('div', { class: 'card-head' }, h('div', { class: 'viz-title' }, h('h3', {}, '成长轨迹'), h('span', { class: 'sub' }, '最近 20 周里有 ' + data.recordedDays + ' 天留下了记录')),
        h('span', { class: 'viz-badge' }, '只统计计时和补记 · 时长不代表学习效果')),
      h('div', { class: 'viz-top' },
        block('每天已记录的时间 · 最近 20 周', heatLegend, heat),
        figures),
      h('div', { class: 'viz-grid' },
        block('每周已记录的时间 · 最近 12 周', trend ? h('span', { class: 'viz-trend' + (thisWeek >= lastWeek ? ' up' : ' down') }, trend) : null, weekly,
          h('p', { class: 'viz-note' }, (peak.minutes ? '最高的一周是 ' + plainDate(peak.monday) + ' 那周，' + minutesLabel(peak.minutes) + '。' : '这 12 周还没有记录。') + (average ? '虚线是 12 周平均。' : ''))),
        block('时间花在哪些' + what, balanceSwitch, balance)),
      tip);
    return root;
  }
})(window.TPlanApp);
