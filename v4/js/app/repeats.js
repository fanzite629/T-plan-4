/* T计划 v4 界面 · repeats：重复任务规则。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { C, commit, dateLabel, h, icon, minutesLabel, space, tagList, toast, today, undoable } = app;
  Object.assign(app, { openRepeatDialog, openRepeatList, stopRepeatFlow });
  /* ---------- repeating tasks: one rule, edited in one place ---------- */
  function stopRepeatFlow(rule) {
    const next = C.stopRepeat(app.state, rule.id, today());
    const removed = app.state.tasks.length - next.tasks.length;
    if (undoable('已停止重复' + (removed ? '，还没开始的 ' + removed + ' 次已删掉' : '') + '；做过的保留成普通任务', () => commit(next))) app.closeDialog();
  }
  function openRepeatDialog(rule) {
    const ruleBox = h('input', { name: 'rule', maxLength: 60, value: C.repeatLabel(rule.rule), placeholder: '例如 每周一三五、每天、每隔一天、每月1号、到12月31日', oninput: () => readRule() });
    const ruleHint = h('p', { class: 'sub repeat-hint' });
    let parsed = rule.rule;
    const readRule = () => {
      const r = C.takeRepeat(ruleBox.value, today());
      if (!r || r.error) { parsed = null; return ruleHint.replaceChildren(h('span', { class: 'cp-error' }, r ? r.error : '没有读到重复方式，例如「每周四」「每天」「每隔一天」「每月1号」')); }
      parsed = C.cleanRule({ ...r.ruleRaw, start: r.startGiven ? r.ruleRaw.start : rule.rule.start }, today());
      if (!parsed) return ruleHint.replaceChildren(h('span', { class: 'cp-error' }, '重复规则不完整'));
      const next = C.nextOccurrences(parsed, today(), 3);
      ruleHint.replaceChildren(h('b', {}, C.repeatLabel(parsed)), next.length ? ' · 接下来：' + next.map(dateLabel).join('、') : ' · 结束日期之前一次也没有');
    };
    readRule();
    const form = app.openDialog('修改重复任务', [
      app.field('要做什么', h('input', { name: 'title', maxLength: 150, required: true, value: rule.title })),
      h('label', { class: 'field' }, h('span', {}, '怎么重复（直接写，例如「每周二四」「工作日」「每两周周四」，可以加「到12月31日」）'), ruleBox, ruleHint),
      h('div', { class: 'row' },
        app.field('开始时间（可以留空）', h('input', { name: 'time', type: 'time', value: rule.time || '' })),
        app.field('预计分钟', h('input', { name: 'minutes', type: 'number', min: 1, max: 1440, value: rule.minutes }))),
      app.field('分区', app.spaceSelect(rule.spaceId)),
      app.field('标签（用空格分开）', h('input', { name: 'tags', maxLength: 90, value: rule.tags.join(' ') })),
      h('p', { class: 'sub' }, '保存后，从今天起还没开始的那几次会按新的设置重新排；已经做过或开始做的不变。'),
    ], [
      h('button', { type: 'button', class: 'btn danger', onclick: () => stopRepeatFlow(rule) }, '停止重复'),
      h('span', { class: 'grow' }), app.cancelButton(),
      h('button', { class: 'btn dark', onclick: () => {
        if (!parsed) return toast('请先写清楚怎么重复');
        const minutes = Math.round(Number(form.minutes.value));
        if (!(minutes >= 1 && minutes <= 1440)) return toast('预计分钟请填 1–1440');
        try {
          const next = C.updateRepeat(app.state, rule.id, { title: form.title.value, minutes, time: form.time.value, spaceId: form.space.value || null, tags: C.cleanTags(form.tags.value), rule: parsed }, today());
          if (undoable('重复任务已更新', () => commit(next))) app.closeDialog();
        } catch (error) { toast(error.message); }
      } }, '保存'),
    ]);
  }
  function openRepeatList() {
    const rows = app.state.repeats.map((r) => {
      const next = C.nextOccurrences(r.rule, today(), 1)[0];
      const sp = space(r.spaceId);
      return h('div', { class: 'repeat-row' },
        h('span', { class: 'repeat-icon' }, icon('repeat')),
        h('div', { class: 'repeat-text' }, h('strong', {}, r.title),
          h('small', {}, C.repeatLabel(r.rule) + (r.time ? ' ' + r.time : '') + ' · ' + minutesLabel(r.minutes) + (sp ? ' · ' + sp.name : '') + ' · ' + (next ? '下一次：' + dateLabel(next) : '已经结束')),
          r.tags.length ? h('span', { class: 'task-tags' }, tagList(r.tags)) : null),
        h('button', { type: 'button', class: 'btn outline slim', onclick: () => openRepeatDialog(r) }, '修改'));
    });
    app.openDialog('重复任务', [
      rows.length ? h('div', { class: 'repeat-list' }, rows) : h('p', { class: 'empty' }, '还没有重复任务。在快速添加（按 N）里写「每周四 交实验报告」或「每天晚上8点 背单词 20分钟」就能建一个。'),
      h('p', { class: 'sub' }, '每个重复任务会提前排好接下来 7 天的那几次，之后每天自动补上。某一次没开始做，等下一次到来时它会自动清掉，不会越积越多；开始做过的会一直留着。'),
    ], [h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark', onclick: app.closeDialog }, '好')]);
  }
})(window.TPlanApp);
