(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.TPlanWorkspace = factory(root.TPlanCore);
})(typeof globalThis === 'object' ? globalThis : this, function(C) {
  'use strict';
  function appearance(state) {
    return { theme: 'system', fontSize: 15, answerFont: 'serif', chatWidth: 'comfortable', motion: 'system', homeView: 'studio', roomTone: 'cool', reviewConversations: true, ...state.settings.appearance };
  }
  function board(state) {
    return Array.isArray(state.workspaceItems) ? state.workspaceItems.filter(x => x && ['note','image','task','chat','plant','lamp'].includes(x.kind)).slice(0, 24) : [];
  }
  function evidence(state, start, end) {
    const sessions = state.sessions.filter(x => x.date >= start && x.date <= end);
    const completed = state.tasks.filter(x => x.done && x.doneAt && C.todayISO(new Date(x.doneAt)) >= start && C.todayISO(new Date(x.doneAt)) <= end);
    const conversations = state.messages.filter(x => x.role === 'user' && x.at && C.todayISO(new Date(x.at)) >= start && C.todayISO(new Date(x.at)) <= end);
    const reflections = state.reflections.filter(x => x.date >= start && x.date <= end);
    const topics = new Map();
    sessions.forEach(x => { const key = x.taskId || x.title; const row = topics.get(key) || { title: x.title, minutes: 0 }; row.minutes += Number(x.actual) || 0; topics.set(key, row); });
    return { start, end, minutes: sessions.reduce((n, x) => n + (Number(x.actual) || 0), 0), activeDays: new Set(sessions.map(x => x.date)).size,
      sessions: sessions.map(x => ({ date:x.date, title:x.title, minutes:x.actual, note:x.note || '' })), completed: completed.map(x => ({ title:x.title, completedOn:C.todayISO(new Date(x.doneAt)) })),
      topics:[...topics.values()].sort((a,b) => b.minutes-a.minutes), conversations:conversations.map(x=>({date:C.todayISO(new Date(x.at)),text:String(x.text||'').slice(0,1000)})), reflections:reflections.map(x=>({date:x.date,text:String(x.text||'').slice(0,1500)})) };
  }
  function recap(state, start, end) {
    const e = evidence(state,start,end), top = e.topics[0];
    const title = top ? '把时间留给了「' + top.title + '」' : e.completed.length ? '从一件件完成的事情，看见这一段日子' : e.conversations.length ? '一些想法，正在对话里慢慢成形' : '这一页，等你留下自己的记录';
    const paragraphs = [];
    if (top) paragraphs.push('这段时间，你为「' + top.title + '」留下了 ' + Math.round(top.minutes) + ' 分钟的记录。' + (e.topics.length > 1 ? '此外，还在推进' + e.topics.slice(1,3).map(x=>'「'+x.title+'」').join('、') + '。' : '目前的时间记录集中在这一件事上。'));
    if (e.completed.length) paragraphs.push('你标记完成了 ' + e.completed.length + ' 项任务：' + e.completed.slice(0,3).map(x=>'「'+x.title+'」').join('、') + (e.completed.length>3?'等。':'。') + '这些是完成记录，不能仅凭它们判断掌握程度。');
    if (e.conversations.length) paragraphs.push('你还向规划助手发起了 ' + e.conversations.length + ' 次提问或补充。对话中提出的计划，只有确认执行或留下记录后，才算作实际行动。');
    if (e.reflections.length) paragraphs.push('你写下了 ' + e.reflections.length + ' 条反思。最近一条是：“' + e.reflections[e.reflections.length-1].text.slice(0,180) + '”');
    if (!paragraphs.length) paragraphs.push('这段时间还没有可用于回顾的记录。可以补记已经做过的事，或者写一句今天的感受；这里会从真实记录开始整理。');
    return { title, paragraphs, evidence:e };
  }
  function markdownReview(state,start,end) {
    const r=recap(state,start,end), e=r.evidence;
    return '# '+start+' 至 '+end+' · T计划回顾\n\n> 来源：T计划本地记录；叙述由程序整理，不代表学习效果评估。\n\n## '+r.title+'\n\n'+r.paragraphs.join('\n\n')+'\n\n## 记录概况\n\n- 已记录：'+Math.round(e.minutes)+' 分钟\n- 有记录的天数：'+e.activeDays+'\n- 已完成任务：'+e.completed.length+'\n- 用户消息：'+e.conversations.length+'\n\n## 时间明细\n\n'+e.sessions.map(x=>'- '+x.date+' · '+x.title+' · '+Math.round(x.minutes)+' 分钟').join('\n');
  }
  return { appearance, board, evidence, recap, markdownReview };
});
