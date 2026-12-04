/* T计划 v4 core rules. Pure functions only: no DOM, storage or network access. */
/* The rules live in js/core/*.js, one file per subject. This file puts them together in a fixed order and
   returns the same public object as before, so callers (the UI, the tests) do not change.
   In the browser, index.html loads the parts before this file; in Node they are required here. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./timetable.js'), [
      require('./core/basics.js'),
      require('./core/state.js'),
      require('./core/validate.js'),
      require('./core/actions.js'),
      require('./core/records.js'),
      require('./core/week.js'),
      require('./core/money.js'),
      require('./core/history.js'),
      require('./core/import-v3.js'),
      require('./core/cards.js'),
      require('./core/timer.js'),
      require('./core/context.js'),
      require('./core/offline.js'),
      require('./core/repeats.js'),
      require('./core/planning.js'),
    ]);
  } else root.TPlanCore = factory(root.TPlanTimetable, root.TPlanCoreParts || []);
})(typeof globalThis === 'object' ? globalThis : this, function (Timetable, parts) {
  'use strict';
  if (parts.length !== 15) throw new Error('T计划核心规则缺少文件：应有 15 个，实际 ' + parts.length + ' 个');
  const core = { Timetable };
  for (const part of parts) part(core);
  const { CARD_INTERVALS, MONEY_CATEGORIES, PACES, PURPOSES, REMINDERS, REPEAT_AHEAD, SPACE_COLORS,
    SPACE_TYPES, VERSION, addDays, addMemory, addMoney, addRepeat, addSession, applySpread, assistantState,
    buildContext, buildProfile, cardStats, cleanRule, cleanTags, clone, convertV3, daysBetween, deleteSpace,
    deleteTag, dueCards, editProposal, editTaskSteps, emptyState, estimateFactor, extendTimer, finishStep,
    freeSlots, habitWeekCount, history, isV3Export, localReply, logMetric, materializeRepeats, moneyCandles,
    moneyFlow, moneySummary, moveTask, needsOnboarding, newCard, nextOccurrences, normalize, occursOn,
    parseDateLine, parseLine, parseMoney, parseMoneyLine, parseTaskLine, parseWhen, pauseTimer,
    planningPreferences, renameTag, repeatLabel, resolveProposal, resumeTimer, reviewCard, reviewSummary,
    savePreferences, setMoneySettings, setWeekPlan, shouldNotify, splitIntoSteps, spreadTasks, startTimer,
    stopRepeat, stopTimer, suggestMinutes, takeRepeat, takeTags, timerElapsed, timerView, todayISO,
    toggleTask, trajectory, uid, upcomingDates, updateMoney, updateRepeat, updateSession, validDate,
    validTime, validateActions, weekStart, weekSummary, wrapUp } = core;

  return {
    VERSION, SPACE_COLORS, SPACE_TYPES, logMetric, PURPOSES, PACES, REMINDERS, planningPreferences, shouldNotify, needsOnboarding, savePreferences,
    clone, uid, todayISO, validDate, validTime, MONEY_CATEGORIES, addMoney, updateMoney, setMoneySettings, moneySummary, moneyCandles, moneyFlow, parseMoney, trajectory, addSession, updateSession, wrapUp, moveTask, setWeekPlan, weekSummary, isV3Export, convertV3, CARD_INTERVALS, newCard, dueCards, reviewCard, cardStats, upcomingDates, daysBetween, editTaskSteps, toggleTask, addDays, weekStart,
    emptyState, normalize, validateActions, resolveProposal, editProposal, addMemory, deleteSpace,
    habitWeekCount, timerElapsed, timerView, startTimer, pauseTimer, resumeTimer, extendTimer, finishStep, stopTimer,
    buildProfile, buildContext, assistantState, history, parseLine, parseTaskLine, cleanTags, takeTags, parseWhen,
    REPEAT_AHEAD, takeRepeat, cleanRule, occursOn, nextOccurrences, repeatLabel, materializeRepeats, addRepeat, updateRepeat, stopRepeat,
    parseDateLine, parseMoneyLine, freeSlots, spreadTasks, applySpread, reviewSummary, renameTag, deleteTag, estimateFactor, suggestMinutes, splitIntoSteps, localReply,
  };
});
