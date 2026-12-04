/* T计划 v4 界面 · cards：复习卡片。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, change, commit, dateLabel, h, renderList, space, toast, today, ui, undoable } = app;
  Object.assign(app, { cardsBody, openCardDialog, searchFor, startReview });
  /* ---------- review cards ---------- */
  function cardsBody() {
    const t = today();
    const mine = app.state.cards.filter((c) => !ui.space || c.spaceId === ui.space).sort((a, b) => a.due.localeCompare(b.due) || a.createdAt - b.createdAt);
    const due = C.dueCards(app.state, t, ui.space);
    const stats = C.cardStats(app.state, t, ui.space);
    const dueText = (c) => (c.due <= t ? '今天复习' : dateLabel(c.due) + '再复习');
    return [
      h('div', { class: 'cards-head' },
        h('div', {}, h('strong', {}, due.length ? '今天要复习 ' + due.length + ' 张' : mine.length ? '今天没有到期的卡片' : '还没有复习卡片'),
          mine.length ? h('span', { class: 'sub' }, '共 ' + stats.total + ' 张' + (stats.recentAnswers ? ' · 最近 14 天回答 ' + stats.recentAnswers + ' 次，记住 ' + stats.recentRemembered + ' 次' : ' · 还没有回答记录')) : null),
        due.length ? h('button', { class: 'btn dark', onclick: () => startReview() }, '开始复习') : null),
      mine.length ? mine.map((c) => h('button', { class: 'card-row' + (c.due <= t ? ' due' : ''), onclick: () => openCardDialog(c) },
        h('span', { class: 'task-title' }, c.front),
        h('span', { class: 'task-meta' }, (!ui.space && space(c.spaceId) ? space(c.spaceId).name + ' · ' : '') + dueText(c) + (c.reviews.length ? ' · 已连续记住 ' + c.stage + ' 次' : ' · 新卡片'))))
        : h('p', { class: 'empty' }, '一张卡片是一问一答。记住了就隔 1、2、4、7、15、30 天再出现，没记住第二天再来。点下面的「新卡片」，或者把笔记、课件拖给助手说「帮我出复习卡片」。'),
    ];
  }
  function openCardDialog(card, keepSpace) {
    const answers = card ? card.reviews.length : 0;
    const form = app.openDialog(card ? '修改卡片' : '新卡片', [
      app.field('问题（只考一个知识点）', h('textarea', { name: 'front', rows: 3, maxLength: 300, value: card ? card.front : '' })),
      app.field('答案', h('textarea', { name: 'back', rows: 5, maxLength: 800, value: card ? card.back : '' })),
      app.field('分区', app.spaceSelect(card ? card.spaceId : keepSpace !== undefined ? keepSpace : ui.space)),
      card ? h('p', { class: 'sub' }, (answers ? '回答过 ' + answers + ' 次，记住 ' + card.reviews.filter((r) => r.ok).length + ' 次。' : '还没有复习过。') + (card.due <= today() ? '今天到期。' : '下次复习：' + dateLabel(card.due) + '。')) : null,
    ], [
      card ? h('button', { type: 'button', class: 'btn danger', onclick: () => { undoable('卡片已删除', () => change((s) => { s.cards = s.cards.filter((x) => x.id !== card.id); })); app.closeDialog(); } }, '删除') : null,
      h('span', { class: 'grow' }), app.cancelButton(),
      !card ? h('button', { type: 'button', class: 'btn outline slim', onclick: () => save(true) }, '保存并再加一张') : null,
      h('button', { class: 'btn dark', onclick: () => save(false) }, '保存'),
    ]);
    function save(again) {
      const front = form.front.value.trim();
      const back = form.back.value.trim();
      if (!front || !back) return toast('问题和答案都要填');
      const spaceId = form.space.value || null;
      const ok = change((s) => {
        if (card) Object.assign(s.cards.find((x) => x.id === card.id), { front, back, spaceId });
        else s.cards.push(C.newCard({ front, back }, spaceId, Date.now(), 'user'));
      });
      if (!ok) return;
      if (again) openCardDialog(null, spaceId || ''); else app.closeDialog();
    }
    form.front.focus();
  }
  /* Goes through the cards due today one at a time: recall first, then look, then say honestly which it was. */
  function startReview() {
    const queue = C.dueCards(app.state, today(), ui.space).map((c) => c.id);
    if (!queue.length) return toast('今天没有到期的卡片');
    let index = 0;
    let shown = false;
    let remembered = 0;
    const answer = (ok) => {
      try { if (!commit(C.reviewCard(app.state, queue[index], ok, Date.now()))) return; } catch (error) { toast(error.message); }
      if (ok) remembered++;
      index++; shown = false; draw();
    };
    const onKey = (e) => {
      if (e.target.closest('button')) return;
      if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); shown = true; draw(); }
      else if (shown && e.key === '1') answer(false);
      else if (shown && e.key === '2') answer(true);
    };
    function draw() {
      const card = app.state.cards.find((c) => c.id === queue[index]);
      if (index >= queue.length || !card) {
        const form = app.openDialog('复习完了', [h('p', {}, '这次复习了 ' + index + ' 张，记住 ' + remembered + ' 张。'), index > remembered ? h('p', { class: 'sub' }, '没记住的 ' + (index - remembered) + ' 张明天会再出现。') : null], [h('span', { class: 'grow' }), h('button', { class: 'btn dark', onclick: app.closeDialog }, '好')]);
        form.querySelector('.btn.dark').focus();
        return;
      }
      const sp = space(card.spaceId);
      const form = app.openDialog('复习卡片 ' + (index + 1) + ' / ' + queue.length, [
        sp ? h('span', { class: 'sub' }, sp.name) : null,
        h('div', { class: 'review-face' }, card.front),
        shown ? h('div', { class: 'review-face back' }, card.back) : h('p', { class: 'sub' }, '先在心里答一遍，再看答案。'),
      ], shown ? [
        h('button', { type: 'button', class: 'btn outline slim', onclick: () => answer(false) }, '没记住（1）'), h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn dark', onclick: () => answer(true) }, '记住了（2）'),
      ] : [
        h('button', { type: 'button', class: 'btn ghost', onclick: app.closeDialog }, '先到这里'), h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn dark', onclick: () => { shown = true; draw(); } }, '看答案（空格）'),
      ]);
      form.tabIndex = -1;
      form.addEventListener('keydown', onKey);
      form.focus();
    }
    draw();
  }

  function searchFor(value) {
    ui.search = value;
    renderList();
    const box = $('.list-search input');
    if (box) { box.focus(); box.setSelectionRange(value.length, value.length); }
  }
})(window.TPlanApp);
