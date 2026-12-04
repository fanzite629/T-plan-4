// 界面冒烟测试：npm run test:ui
// 用一份固定的示例数据和固定时钟（2026-12-03 10:00）打开 v4/index.html，依次点开各个视图、
// 页面上的按钮、设置的每一栏、快速添加和任务栏，记录每一步渲染出的 HTML 和页面报错。
//   node tools/ui-smoke.cjs                       有页面报错时失败
//   node tools/ui-smoke.cjs --save before.json    保存每一步的 HTML（改动前跑一次）
//   node tools/ui-smoke.cjs --compare before.json 与保存的结果逐步比较（改动后跑一次）
// 重构（只改结构、不改行为）时用后两种：两次结果应当逐字相同。卡片展开有约 400 毫秒的动画，
// 个别步骤可能因时机差一个 class，重跑一次即可分辨。需要 Playwright 和 Chromium。
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const root = path.resolve(__dirname, '..', 'v4');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); } });
}).listen(0);
(async () => {
  const port = server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.clock.setFixedTime(new Date('2026-12-03T10:00:00+08:00'));
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', (d) => d.dismiss());
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) errors.push('http ' + r.status() + ': ' + r.url()); });
  const url = 'http://127.0.0.1:' + port + '/index.html';
  await page.goto(url);
  await page.evaluate(() => {
    const C = window.TPlanCore; const s = C.emptyState();
    s.settings.prefs.onboarded = true; s.settings.prefs.preferencesConfigured = true; s.settings.prefs.welcomeVersion = 99; s.settings.prefs.railFolded = { views: false, spaces: false };
    const T = '2026-12-03';
    s.tasks.push({ id: 't1', title: '复习单片机', date: T, minutes: 40, spaceId: 'space_1', done: false, doneAt: null, createdAt: 1, tags: ['考试'], steps: [{ title: 'A', minutes: 20, done: false }, { title: 'B', minutes: 20, done: false }] });
    s.tasks.push({ id: 't2', title: '写实验报告', date: '2026-12-01', minutes: 30, spaceId: 'space_2', done: false, doneAt: null, createdAt: 2 });
    s.tasks.push({ id: 't3', title: '跑步', date: T, minutes: 20, spaceId: 'space_3', done: true, doneAt: Date.parse('2026-12-03T08:00:00+08:00'), createdAt: 3 });
    s.tasks.push({ id: 't4', title: '没定日期', date: null, minutes: 25, spaceId: 'space_4', done: false, doneAt: null, createdAt: 4 });
    s.habits.push({ id: 'h1', title: '背单词', spaceId: 'space_3', days: {} });
    s.sessions.push({ id: 's1', taskId: 't3', title: '跑步', spaceId: 'space_3', start: Date.parse('2026-12-03T07:40:00+08:00'), end: Date.parse('2026-12-03T08:00:00+08:00'), minutes: 20 });
    s.sessions.push({ id: 's2', taskId: 't1', title: '复习单片机', spaceId: 'space_1', start: Date.parse('2026-12-02T20:00:00+08:00'), end: Date.parse('2026-12-02T20:50:00+08:00'), minutes: 50 });
    s.money.opening = 1000; s.money.entries.push({ id: 'm1', kind: 'out', amount: 15, category: '餐饮', note: '奶茶', date: T });
    s.dates.push({ id: 'd1', title: '期末考试', date: '2026-12-20', spaceId: 'space_1' });
    localStorage.setItem('tplan.v4', JSON.stringify(C.normalize(s)));
  });
  await page.reload(); await page.waitForTimeout(500);
  const out = { steps: [] };
  const grab = (sel, needOpen) => page.$eval(sel, (e, o) => (o && !e.open) ? '' : e.innerHTML, needOpen).catch(() => '<missing>');
  const snap = async (label) => {
    await page.waitForTimeout(250);
    out.steps.push({ label, main: await grab('#main'), list: await grab('#list'), rail: await grab('#rail'), dock: await grab('#dock'), dialog: await grab('#dialog', true), panel: await grab('#panel', true), open: await page.$$eval('dialog[open]', (ds) => ds.map((d) => d.className + ':' + d.innerHTML).join('\n')) });
  };
  const closeAll = async () => { await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); };
  await snap('start');
  for (const name of ['工作台', '课表', '本周', '收支', '回看', '学习', '项目']) {
    const go = () => page.$eval('#rail button[aria-label="' + name + '"]', (e) => e.click()).catch(() => null);
    await go(); await snap('view:' + name);
    const mains = await page.$$eval('#main button', (bs) => bs.length);
    for (let j = 0; j < Math.min(mains, 40); j++) {
      const mb = (await page.$$('#main button'))[j]; if (!mb) break;
      await mb.evaluate((e) => e.click());
      await snap('view:' + name + ' main#' + j);
      await closeAll(); await go();
    }
  }
  const count = await page.$$eval('#rail button', (bs) => bs.length);
  for (let i = 0; i < count; i++) {
    const b = (await page.$$('#rail button'))[i]; if (!b) continue;
    const label = await b.evaluate((e) => (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30));
    try { await b.evaluate((e) => e.click()); } catch { continue; }
    await snap('rail:' + label);
    await closeAll();
    const mains = await page.$$eval('#main button', (bs) => bs.length);
    for (let j = 0; j < Math.min(mains, 25); j++) {
      const mb = (await page.$$('#main button'))[j]; if (!mb) break;
      try { await mb.evaluate((e) => e.click()); } catch { continue; }
      await snap('rail:' + label + ' main#' + j);
      await closeAll();
      const back = (await page.$$('#rail button'))[i]; if (back) { try { await back.evaluate((e) => e.click()); } catch {} }
    }
  }
  // every button on the workbench that opens something, one at a time
  await closeAll();
  await page.$eval('#openSettings', (e) => e.click()); await snap('settings');
  const nav = '#panel nav button, #panel [role="tab"], #panel .settings-nav button';
  const navCount = await page.$$eval(nav, (bs) => bs.length);
  for (let i = 0; i < navCount; i++) { const b = (await page.$$(nav))[i]; try { await b.evaluate((e) => e.click()); await snap('settings#' + i); } catch {} }
  await closeAll();
  await page.keyboard.press('n'); await snap('composer');
  await page.keyboard.type('明天下午3点 复习数电 40分钟'); await snap('composer-typed');
  await page.keyboard.press('Enter'); await snap('composer-sent');
  await closeAll();
  const rows = await page.$$('#list button');
  for (const r of rows.slice(0, 12)) { try { await r.evaluate((e) => e.click()); await snap('list-button'); await closeAll(); } catch {} }
  out.errors = errors;
  await browser.close(); server.close();
  console.log('界面步骤 ' + out.steps.length + ' 个，页面报错 ' + errors.length + ' 个');
  errors.slice(0, 10).forEach((e) => console.log('  ' + e));
  if (arg('--save')) fs.writeFileSync(arg('--save'), JSON.stringify(out, null, 1));
  let failed = errors.length > 0;
  if (arg('--compare')) {
    const before = JSON.parse(fs.readFileSync(arg('--compare'), 'utf8'));
    if (before.steps.length !== out.steps.length) { failed = true; console.log('步骤数不同：之前 ' + before.steps.length + '，现在 ' + out.steps.length); }
    let differ = 0;
    before.steps.forEach((b, i) => {
      const a = out.steps[i]; if (!a) return;
      for (const k of Object.keys(b)) if (b[k] !== a[k]) {
        differ++;
        if (differ <= 5) { let j = 0; while (b[k][j] === a[k][j]) j++; console.log('不同：第 ' + i + ' 步「' + b.label + '」的 ' + k + '\n  之前：' + b[k].slice(Math.max(0, j - 80), j + 120) + '\n  现在：' + a[k].slice(Math.max(0, j - 80), j + 120)); }
      }
    });
    console.log(differ ? differ + ' 处不同' : '与之前逐字相同');
    if (differ) failed = true;
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
