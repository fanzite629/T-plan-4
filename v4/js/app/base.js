/* T计划 v4 界面 · base：共享状态与存储：读写本地数据、commit/change、对话会话。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。

   界面原来是一个 3500 行的 app.js。现在按功能分成 js/app/ 下的文件，彼此通过共享对象 app（window.TPlanApp）连接：
   - 状态只放在一处：app.state。所有修改都走 commit()/change()：先保存，再重绘，保存失败时界面不会跑到数据前面。
   - 会被重新赋值又被多个文件用到的变量（state、pip、panelDraft 等）只存在 app 上，各处写 app.x。
   - 函数和常量在定义它的文件里发布到 app（文件开头的 Object.assign，或 const x = app.x = ...）。
     加载顺序在它之后的文件在开头解构使用；在它之前加载的文件在调用时读 app.x，因为那时它还没加载。
   - 文件按 index.html 里的顺序执行，与原来 app.js 自上而下的执行顺序相同；main.js 最后加载并启动界面。
   新增功能时：放进对应的文件，或新建一个文件并在 index.html 里 main.js 之前引入。 */
(function (app) {
  'use strict';
  Object.assign(app, { change, chatSession, commit });

  const C = app.C = window.TPlanCore;
  const Agent = app.Agent = window.TPlanAgent;
  const Files = app.Files = window.TPlanFiles;
  const platform = app.platform = window.TPlanPlatform;
  const Providers = app.Providers = window.TPlanProviders;
  const $ = app.$ = /** @type {(selector: string) => any} */ ((selector) => document.querySelector(selector));

  app.state = loadState();
  // Settings from the first v4 build are mapped onto the provider presets; its single key moves to that provider.
  app.state.settings.agent = Providers.migrate(app.state.settings.agent);
  try {
    const key = platform.loadKey(app.state.settings.agent.provider, app.state.settings.agent.provider);
    if (key) platform.saveKey(app.state.settings.agent.provider, key, app.state.settings.agent.provider);
  } catch { /* keys stay as they were */ }
  const ui = app.ui = { panelSection: 'appearance', mode: 'home',
     space: null, tag: null, selecting: false, selected: new Set(), tabs: {}, busy: false, busyText: '', draft: '', attachments: [], parsing: 0, search: '', abort: null };
  const chatSessions = new Map(); // drafts and files never cross space boundaries or enter saved state
  function chatSession(spaceId = ui.space) {
    if (!chatSessions.has(spaceId)) chatSessions.set(spaceId, { draft: '', attachments: [], parsing: 0, library: new Map() });
    return chatSessions.get(spaceId);
  }
  for (const key of ['draft', 'attachments', 'parsing']) Object.defineProperty(ui, key, {
    get: () => chatSession()[key], set: (value) => { chatSession()[key] = value; },
  });
  app.pip = null; // floating timer window, when open
  app.dueNotified = null;
  app.editing = null; // the proposal step whose title is being edited: { message, action, step }
  const answers = app.answers = new Map(); // unsent picks in question forms, by message id
  app.lastChatKey = '';

  /* ---------- storage ---------- */
  function loadState() {
    try {
      const raw = platform.loadState();
      return raw ? C.normalize(JSON.parse(raw)) : C.emptyState();
    } catch (error) {
      alert('数据读取失败：' + error.message + '\n为了不覆盖原记录，本次不会保存任何修改。');
      platform.saveState = () => { throw new Error('数据读取失败，已停止保存'); };
      return C.emptyState();
    }
  }
  function commit(next) {
    try {
      platform.saveState(JSON.stringify(next));
    } catch (error) {
      app.toast('没有保存：' + error.message);
      return false;
    }
    const starting = !app.state.timer && next.timer && next.timer.phase === 'running';
    app.state = next;
    app.render();
    if (starting) app.announce('start', '开始专注', C.timerView(app.state, Date.now()).step.title);
    return true;
  }
  /* Convenience for small edits: mutate a copy, then commit it. */
  function change(mutate) {
    const next = C.clone(app.state);
    mutate(next);
    return commit(next);
  }
})(window.TPlanApp = /** @type {any} */ ({}));
