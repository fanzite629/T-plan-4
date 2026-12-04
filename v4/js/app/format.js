/* T计划 v4 界面 · format：日期、时长、金额等格式化。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { C, h, icon, ui } = app;
  Object.assign(app, { dateLabel });
  /* ---------- formatting ---------- */
  const today = app.today = () => C.todayISO();
  const space = app.space = (id) => app.state.spaces.find((x) => x.id === id) || null;
  const plainDate = app.plainDate = (date) => Number(date.slice(5, 7)) + '月' + Number(date.slice(8)) + '日';
  function dateLabel(date) {
    if (!date) return '未定日期';
    const t = today();
    if (date === t) return '今天';
    if (date === C.addDays(t, 1)) return '明天';
    if (date === C.addDays(t, -1)) return '昨天';
    return plainDate(date) + ' 周' + '日一二三四五六'[new Date(date + 'T12:00:00').getDay()];
  }
  const minutesLabel = app.minutesLabel = (m) => (m >= 60 ? (m % 60 ? Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分' : m / 60 + ' 小时') : m + ' 分钟');
  const timeLabel = app.timeLabel = (ms) => new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  const clock = app.clock = (ms) => {
    const seconds = Math.floor(Math.abs(ms) / 1000);
    return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  };
  const modelName = app.modelName = () => {
    const a = app.state.settings.agent;
    return a.modelId && a.baseUrl ? a.modelId : null;
  };
  const inThread = app.inThread = (m) => (m.spaceId || null) === ui.space; // each space has its own conversation; null is the general one
  const say = app.say = (s, text, extra) => s.messages.push({ id: C.uid('msg'), role: 'assistant', at: Date.now(), source: 'local', spaceId: ui.space, text, ...extra });

  const fileChip = app.fileChip = (f, onRemove) => h('span', { class: 'file-chip' + (f.thumb ? ' has-thumb' : '') },
    f.thumb ? h('img', { class: 'thumb', src: f.thumb, alt: '' }) : icon('file'),
    h('span', { class: 'file-name' }, f.name), h('span', { class: 'sub' }, f.kind + ' · ' + f.units),
    onRemove ? h('button', { class: 'chip-x', 'aria-label': '移除 ' + f.name, onclick: onRemove }, icon('close')) : null);
})(window.TPlanApp);
