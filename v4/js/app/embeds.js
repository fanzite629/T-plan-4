/* T计划 v4 界面 · embeds：接入工作室界面与课表界面。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { C, beginTimer, change, chatSession, closeDialog, closePanel, commit, finishCurrentStep, h, icon,
    openDialog, openSettings, openSpaceDialog, openSpaceManager, openTaskDialog, send, spaceForCourse,
    stopTimerNow, toast, today, ui, undoable } = app;
  /* ---------- shell ---------- */
  const studio = app.studio = window.TPlanStudioUI({ h, icon, getState: () => app.state, change, toast, openDialog, closeDialog, send, beginTimer,
    currentMode: () => ui.mode, refresh: app.render, openSettings, closeSettings: closePanel,
    timerPause: () => commit(C.pauseTimer(app.state,Date.now())), timerResume: () => commit(C.resumeTimer(app.state,Date.now())), timerFinish: finishCurrentStep, timerStop: stopTimerNow,
    open: (mode, spaceId) => { ui.mode = mode; ui.space = spaceId || null; app.render(); },
    openTask: id => { const task=app.state.tasks.find(x=>x.id===id); if(task)openTaskDialog(task); else toast('这个任务已被删除'); },
    newTask: () => app.openComposer('task'), manageSpaces: () => openSpaceManager(), newSpace: () => openSpaceDialog(null),
    newTaskInSpace: id => openTaskDialog(null,{title:'',date:today(),time:'',minutes:C.planningPreferences(app.state.settings.prefs).segment,space:id}),
    attachNote: note => {
      if(ui.mode!=='planner') { ui.mode='planner'; ui.space=null; }
      const parsed={name:note.path,kind:'Markdown',text:note.text,units:note.text.length+' 字'};
      const session=chatSession(); session.library.set(parsed.name,parsed);
      session.attachments=session.attachments.filter(x=>x.name!==parsed.name).concat(parsed); app.render(); toast('已附到当前对话，发送后模型才会读取');
    }
  });
  const timetable = app.timetable = window.TPlanTimetableUI({ getState: () => app.state, commit, toast, h, compose: (text) => app.openComposer('course', text), refresh: () => app.render(), openWorkspace: () => { ui.mode = 'timetable'; app.render(); }, undoable, openTask: (id) => { const task = app.state.tasks.find((x) => x.id === id); if (task) openTaskDialog(task); },
    courses: {
      spaceFor: spaceForCourse,
      /* One study space per course, tied to it by title. A space that already carries the course's name is tied rather than duplicated. */
      createSpaces: (titles) => undoable('已为 ' + titles.length + ' 门课建好分区', () => change((s) => {
        for (const title of titles) {
          if (s.spaces.some((x) => x.course === title)) continue;
          const same = s.spaces.find((x) => !x.course && x.name === title.slice(0, 20));
          if (same) { same.course = title; continue; }
          let name = title.slice(0, 20);
          for (let n = 2; s.spaces.some((x) => x.name === name); n++) name = title.slice(0, 18) + ' ' + n;
          s.spaces.push({ id: C.uid('space'), name, color: C.SPACE_COLORS[s.spaces.length % C.SPACE_COLORS.length], type: 'study', course: title });
        }
      })),
      addTask: (title) => { const sp = spaceForCourse(title); openTaskDialog(null, { title: '', date: today(), time: '', minutes: C.planningPreferences(app.state.settings.prefs).segment, space: sp ? sp.id : '' }); },
      addDate: (title) => app.openComposer('date', title + '考试 '),
      openSpace: (id) => { ui.mode = 'planner'; ui.space = id; app.render(); },
    } });
})(window.TPlanApp);
