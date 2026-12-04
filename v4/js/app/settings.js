/* T计划 v4 界面 · settings：设置面板。
   与其他 js/app/*.js 共用 window.TPlanApp（见 base.js 开头的说明），按 index.html 中的顺序加载。 */
(function (app) {
  'use strict';
  const { $, C, Providers, canNotify, change, commit, field, h, icon, openMemoryDialog, platform,
    probeImage, replaceContent, space, toast, today, ui, undoable } = app;
  Object.assign(app, { closePanel, openSettings, openSettingsDialog });
  /* Settings work on a draft. Choosing a provider fills in its address; pasting a key loads its models. */
  function openSettingsDialog(draft) {
    const d = draft && draft.provider ? draft : { ...app.state.settings.agent, key: '', status: [], busy: '', manual: false, name: app.state.settings.prefs.name || '', segment: app.state.settings.prefs.segment, daily: app.state.settings.prefs.dailyMinutes || '', remind: Number(app.state.settings.prefs.remindMinutes) || 0 };
    app.panelDraft = d;
    const preset = Providers.find(d.provider);
    const savedKey = platform.loadKey(d.provider);
    const key = () => d.key || savedKey;
    const again = () => openSettingsDialog(d);
    const run = async (label, job) => {
      if (d.busy) return;
      d.busy = label; d.status = []; again();
      try { await job(); } catch (error) { d.status.push(['bad', error.message]); }
      d.busy = ''; again();
    };
    const loadModels = () => run('正在读取模型…', async () => {
      d.models = await platform.listModels(d, key());
      if (!d.models.length) throw new Error('服务商没有返回可用的模型，请手动填写模型名称。');
      if (!d.models.includes(d.modelId)) d.modelId = d.models[0];
      d.manual = false;
      d.status.push(['ok', '读到 ' + d.models.length + ' 个模型，请在下面选择。']);
    });
    const testConnection = () => run('正在测试…', async () => {
      const started = Date.now();
      const reply = await platform.chat(d, '你是连接测试。', '请只回复两个字：正常', [], key());
      d.status.push(['ok', '连接正常，用时 ' + ((Date.now() - started) / 1000).toFixed(1) + ' 秒。模型回答：' + (reply.trim().slice(0, 40) || '（空）')]);
      if (!platform.canSeeImages) return;
      try {
        const seen = await platform.chat(d, '你是识图测试。', '图片里有三个数字，请只回复这三个数字。', [probeImage()], key());
        d.vision = /4\s*2\s*7/.test(seen);
        d.status.push(d.vision ? ['ok', '这个模型可以识图，可以把照片拖进聊天框。'] : ['warn', '这个模型没有读出测试图片里的数字，可能不能识图。']);
      } catch (error) {
        d.vision = false;
        d.status.push(['warn', '这个模型不能识图（' + error.message + '）。文字功能不受影响。']);
      }
    });
    const importInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const raw = JSON.parse(await file.text());
        let next;
        if (C.isV3Export(raw)) {
          // A v3 backup has other shapes: it is converted, and the user is told what does and does not come across.
          const { state: converted, report: r } = C.convertV3(raw);
          next = converted;
          next.settings.agent = app.state.settings.agent; // v3 backups carry no key; the model set up here stays
          const skipped = [r.skippedTrees ? r.skippedTrees + ' 棵决策树' : '', r.skippedProposals ? r.skippedProposals + ' 份 AI 草稿' : '', r.skippedSessions ? r.skippedSessions + ' 条无效的时间记录' : '', '任务的置顶和分类标记'].filter(Boolean).join('、');
          if (!confirm('这是 T计划 v3 的备份。\n\n会带过来：' + r.tasks + ' 个任务、' + r.sessions + ' 条时间记录、' + r.reflections + ' 条反思、' + r.spaces + ' 个任务分区、' + r.weekPlans + ' 周的周重点。\n不会带过来：' + skipped + '。\n\n导入会替换现在的全部数据（可以撤销）。继续吗？')) return;
        } else {
          next = C.normalize(raw);
          next.settings.agent = Providers.migrate(next.settings.agent);
          if (!confirm('导入会替换现在的全部数据（' + next.tasks.length + ' 个任务，' + next.habits.length + ' 个习惯）。继续吗？')) return;
        }
        if (undoable('已导入，原来的数据可以撤销找回', () => commit(next))) closePanel();
      } catch (error) { toast('导入失败：' + error.message); }
    } });
    const useList = d.models.length && !d.manual;
    const modelControl = useList
      ? h('select', { name: 'modelId', onchange: (e) => { d.modelId = e.target.value; d.vision = null; } },
        (d.models.includes(d.modelId) || !d.modelId ? d.models : [d.modelId, ...d.models]).map((id) => h('option', { value: id, selected: id === d.modelId }, id)))
      : h('input', { name: 'modelId', value: d.modelId, placeholder: '填写模型名称，或者先读取模型列表', oninput: (e) => { d.modelId = e.target.value.trim(); d.vision = null; } });
    const save = () => {
      const segment = Math.round(Number(d.segment));
      const daily = Math.round(Number(d.daily));
      if (!(segment >= 5 && segment <= 90)) return toast('一段专注请填 5–90 分钟');
      if (d.modelId) { try { Providers.chatRequest(d, 'x', '', ''); } catch (error) { return toast(error.message); } }
      try { if (d.key) platform.saveKey(d.provider, d.key); } catch (error) { return toast('密钥没有保存：' + error.message); }
      const ok = change((s) => {
        s.settings.agent = { provider: d.provider, baseUrl: d.baseUrl, modelId: d.modelId, models: d.models, vision: d.vision };
        Object.assign(s.settings.prefs, { segment, dailyMinutes: daily > 0 ? daily : null, name: String(d.name).trim().slice(0, 20), remindMinutes: Number(d.remind) || 0 });
      });
      if (ok) { d.key = ''; toast('设置已保存'); }
    };
    const saveRow = () => h('div', { class: 'dialog-actions' }, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark', onclick: save }, '保存'));
    const sections = {
      model: ['AI 模型', 'chip', () => [
        field('服务商', h('select', { name: 'provider', onchange: (e) => {
          Object.assign(d, { provider: e.target.value, baseUrl: Providers.find(e.target.value).baseUrl, modelId: '', models: [], vision: null, key: '', status: [], manual: false });
          again();
        } }, Providers.PROVIDERS.map((p) => h('option', { value: p.id, selected: p.id === d.provider }, p.name)))),
        preset.note ? h('p', { class: 'sub' }, preset.note) : null,
        field('API 密钥', h('input', {
          name: 'key', type: 'password', autocomplete: 'off', value: d.key, placeholder: savedKey ? '已保存，留空表示不修改' : '粘贴密钥后会自动读取模型',
          oninput: (e) => { d.key = e.target.value.trim(); },
          onpaste: () => setTimeout(() => { if (d.key && d.baseUrl) loadModels(); }, 0),
        })),
        h('div', { class: 'field' }, h('span', {}, '模型'),
          h('div', { class: 'row tight' }, modelControl,
            h('button', { type: 'button', class: 'btn outline slim', disabled: !!d.busy, onclick: loadModels }, '读取模型'),
            d.models.length ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { d.manual = !d.manual; again(); } }, d.manual ? '从列表选' : '手动填写') : null)),
        h('details', { class: 'advanced', open: d.provider === 'custom' }, h('summary', {}, '接口地址'),
          h('input', { name: 'baseUrl', value: d.baseUrl, placeholder: 'https://…/v1', 'aria-label': '接口地址', oninput: (e) => { d.baseUrl = e.target.value.trim(); } })),
        h('div', { class: 'row tight' },
          h('button', { type: 'button', class: 'btn outline slim', disabled: !!d.busy, onclick: testConnection }, '测试连接'),
          d.busy ? h('span', { class: 'sub', role: 'status' }, d.busy) : d.vision === true ? h('span', { class: 'sub' }, '可以识图') : d.vision === false ? h('span', { class: 'sub' }, '不能识图') : null),
        d.status.length ? h('ul', { class: 'status', role: 'status' }, d.status.map(([kind, text]) => h('li', { class: kind }, text))) : null,
        h('p', { class: 'sub' }, (platform.name === 'desktop' ? '密钥由 Windows 当前账户加密保存。' : '密钥只保存在这个浏览器里，每个服务商分开保存。') + '发送消息时，你的任务、习惯、计时统计、长期记忆、最近的对话，以及附上的文件和图片，会发给这个模型服务。'),
        saveRow(),
      ]],
      rhythm: ['我的节奏', 'brain', () => [
        h('button', { type: 'button', class: 'btn outline', onclick: () => { closePanel(); app.onboarding.open(false); } }, '称呼与偏好设置'),
        h('p', { class: 'sub' }, '使用用途、专注时长、安排节奏和提醒方式，都可以在欢迎页中调整。已有任务与计时不会被重新拆分。'),
        field('怎么称呼你（显示在问候语里，也会告诉助手）', h('input', { name: 'name', maxLength: 20, value: d.name, placeholder: '可以不填', oninput: (e) => { d.name = e.target.value; } })),
        h('div', { class: 'row' },
          field('一段专注（分钟）', h('input', { name: 'segment', type: 'number', min: 5, max: 90, value: d.segment, oninput: (e) => { d.segment = e.target.value; } })),
          field('每天可安排（分钟）', h('input', { name: 'daily', type: 'number', min: 0, max: 960, value: d.daily, oninput: (e) => { d.daily = e.target.value; } }))),
        h('p', { class: 'sub' }, '新任务默认使用专注时长；每日时间按所选节奏预留空白。已填明时长的任务保留原值。'),
        field('上课和有开始时间的任务，提前多久提醒', h('select', { name: 'remind', onchange: (e) => { d.remind = Number(e.target.value); } },
          [[0, '不提醒'], [5, '提前 5 分钟'], [10, '提前 10 分钟'], [15, '提前 15 分钟'], [30, '提前 30 分钟']].map(([value, label]) => h('option', { value, selected: value === d.remind }, label)))),
        h('p', { class: 'sub' }, '课前及任务开始前提醒仅在「开始与结束」模式下生效，需要程序开着。' + (platform.notify ? '桌面版使用 Windows 提示音和通知；系统免打扰可能隐藏通知。' : '浏览器未允许系统通知时，只在页面内提醒。')),
        canNotify() && Notification.permission === 'default' ? h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn outline slim', onclick: () => { try { Promise.resolve(Notification.requestPermission()).then(again, again); } catch { toast('这个环境不能开启系统通知'); } } }, '开启系统通知')) : null,
        saveRow(),
      ]],
      memory: ['记忆', 'note', () => {
        const input = h('input', { name: 'memory', maxLength: 300, placeholder: '写一条希望助手长期记住的事', 'aria-label': '添加一条记忆',
          onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) add(); } });
        const add = () => { if (input.value.trim()) change((s) => C.addMemory(s, input.value, Date.now(), 'user', ui.space || undefined)); };
        return [
          h('p', { class: 'sub' }, '分区里的记忆只用于该分区；总对话可统筹所有分区。在总对话手动添加的记忆为全局共享。旧版助手记忆若无法确认来源，只用于总对话。'),
          app.state.memory.length ? h('ul', { class: 'memory' }, app.state.memory.map((m) => h('li', {},
            h('span', {}, m.text, h('span', { class: 'sub' }, (m.source === 'user' ? ' · 你添加的' : ' · 助手记下的') + ' · ' + (m.spaceId ? (space(m.spaceId)?.name || '原分区') : m.spaceId === undefined && m.source === 'user' ? '全局共享' : '总对话'))),
            h('button', { type: 'button', class: 'icon-btn small', 'aria-label': '修改这条记忆', title: '修改', onclick: () => openMemoryDialog(m) }, icon('edit')),
            h('button', { type: 'button', class: 'icon-btn small', 'aria-label': '删除这条记忆', title: '删除', onclick: () => change((s) => { s.memory = s.memory.filter((x) => x.id !== m.id); }) }, icon('trash')))))
            : h('p', { class: 'empty' }, '还没有记忆。例如：「我早上效率最高」「周三晚上有课」。'),
          h('div', { class: 'row tight' }, input, h('button', { type: 'button', class: 'btn dark', onclick: add }, '添加')),
        ];
      }],
      data: ['数据', 'data', () => [
        h('p', { class: 'sub' }, '数据保存在' + (platform.name === 'desktop' ? '这台电脑的数据库里' : '这个浏览器里') + '。换电脑或清理浏览器之前，请先导出。'),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn outline slim', onclick: () => {
            const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(app.state, null, 2)], { type: 'application/json' })), download: 'tplan-' + today() + '.json' });
            link.click();
            URL.revokeObjectURL(link.href);
          } }, '导出 JSON'),
          h('button', { type: 'button', class: 'btn outline slim', onclick: () => importInput.click() }, '导入 JSON'), importInput),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn ghost', onclick: () => { closePanel(); undoable('对话已清空，任务、记录和记忆都还在', () => change((s) => { s.messages = []; })); } }, '清空对话')),
      ]],
    };
    Object.assign(sections, app.studio.settingsSections());
    if (!sections[ui.panelSection]) ui.panelSection = 'appearance';
    const [title, , body] = sections[ui.panelSection];
    const panel = $('#panel');
    const previous = panel.querySelector('.panel-content');
    const keep = previous && previous.dataset.section === ui.panelSection ? previous.scrollTop : 0;
    const content = h('div', { class: 'panel-content', 'data-section': ui.panelSection }, h('h3', { class: 'panel-title' }, title), body());
    replaceContent(panel,
      h('header', { class: 'panel-head' }, h('h2', {}, '设置'), h('button', { class: 'icon-btn small', 'aria-label': '关闭', onclick: closePanel }, icon('close'))),
      h('div', { class: 'panel-body' },
        h('nav', { class: 'panel-nav', 'aria-label': '设置分类' },
          h('input', { class: 'settings-search', type: 'search', placeholder: '搜索设置', 'aria-label': '搜索设置', value: d.search || '', oninput: e => { d.search=e.target.value; for(const b of $('#panel').querySelectorAll('[data-settings-label]')) b.hidden=!b.dataset.settingsLabel.includes(d.search.trim()); } }),
          ['appearance','workspace','model','rhythm','memory','review','connectors','privacy','usage','data','about'].map(id => {
            const [label,glyph]=sections[id];
            return h('button', { 'data-settings-label':label, hidden:!!d.search&&!label.includes(d.search.trim()), class: id === ui.panelSection ? 'on' : '', 'aria-current': id === ui.panelSection ? 'page' : null, onclick: () => { ui.panelSection = id; again(); } }, icon(glyph), label);
          })),
        content));
    if (!panel.open) panel.showModal();
    content.scrollTop = keep;
  }
  app.panelDraft = null;
  function openSettings(section) {
    if (section) ui.panelSection = section;
    openSettingsDialog(app.panelDraft);
  }
  function closePanel() {
    app.panelDraft = null;
    $('#panel').close();
  }
})(window.TPlanApp);
