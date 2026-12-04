/* T计划 v4 界面 · interview：首次使用时的点选问答。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { C, change, say, ui } = app;
  Object.assign(app, { answerOnboarding });
  /* ---------- first-run interview: three questions answered by clicking ---------- */
  const ONBOARDING = [
    { key: 'segment', text: '你好，我是你的规划助手。先问三个小问题，点一下就行。\n\n你一次能专注多久？', options: [['15 分钟', 15], ['25 分钟', 25], ['30 分钟', 30], ['45 分钟', 45]] },
    { key: 'dailyMinutes', text: '平时每天大约有多少时间可以自己安排（学习、项目）？', options: [['1 小时', 60], ['2 小时', 120], ['3 小时', 180], ['4 小时以上', 240]] },
    { key: 'bestTime', text: '一天中什么时候效率最高？', options: [['早上', '早上'], ['下午', '下午'], ['晚上', '晚上'], ['深夜', '深夜']] },
  ];
  const STARTERS = ['帮我规划今天', '我现在有 2 小时，想学习一份课件', '我有一个大目标，帮我拆开'];
  const STARTERS_BY_TYPE = app.STARTERS_BY_TYPE = {
    study: ['帮我安排今天的学习', '我现在有 2 小时，想学习一份课件', '帮我定一个这门课的目标'],
    project: ['帮我把这个项目拆成几个阶段', '这周这个项目该做什么？', '我卡住了，帮我找下一步'],
    habit: ['我想养成一个新习惯', '记录今天的体重', '看看我这周的打卡情况'],
    life: ['帮我记几件要办的事', '这周有哪些事要办？', '提醒我下周要交的东西'],
  };
  const preferredStarters = app.preferredStarters = () => {
    const selected = (app.state.settings.prefs.purposes || []).flatMap(key => (STARTERS_BY_TYPE[key] || []).slice(0, 1));
    return selected.length ? selected : STARTERS;
  };
  const askOnboarding = (s, index) => say(s, ONBOARDING[index].text, { options: ONBOARDING[index].options.map(([label, value]) => ({ label, pref: { index, value } })) });
  function answerOnboarding(option) {
    change((s) => {
      s.messages.push({ id: C.uid('msg'), role: 'user', text: option.label, at: Date.now(), spaceId: ui.space });
      s.settings.prefs[ONBOARDING[option.pref.index].key] = option.pref.value;
      if (option.pref.index + 1 < ONBOARDING.length) return askOnboarding(s, option.pref.index + 1);
      s.settings.prefs.onboarded = true;
      say(s, '好了，我记住了。以后我会根据你真实的计时记录慢慢调整安排。\n\n现在你可以把课件（PDF、PPT、Word、Excel）或代码文件拖进聊天框，告诉我你有多少时间，我来拆成一段一段并帮你计时。也可以直接点下面的选项。\n\n两件事会让我有用得多：导入课表（我安排时会避开上课时间），以及连接一个 AI 模型（没有模型时我只能把每一行变成任务）。', { options: [...STARTERS.map((label) => ({ label })), { label: '导入课表', go: 'timetable' }, { label: '连接 AI 模型', go: 'model' }] });
    });
  }
})(window.TPlanApp);
