/* --studio-test only: fresh, isolated SQLite/vault. No personal files or model calls. */
(async()=>{
  const P=TPlanPlatform,C=TPlanCore,bridge=chrome.webview,checks=[];
  const assert=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
  const delay=ms=>new Promise(r=>setTimeout(r,ms));
  const click=(text,root=document)=>{const b=[...root.querySelectorAll('button')].find(b=>b.textContent.trim()===text||b.getAttribute('aria-label')===text);if(!b)throw Error('找不到按钮 '+text);b.click();};
  const request=(kind,data={})=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('native QA timeout')),5000);const listener=e=>{if(e.data.kind===kind){clearTimeout(timer);bridge.removeEventListener('message',listener);resolve(e.data);}};bridge.addEventListener('message',listener);bridge.postMessage({kind,...data});});
  const rejects=async(job,label)=>{let rejected=false;try{await job();}catch{rejected=true;}assert(rejected,label);};
  const read=()=>JSON.parse(P.loadState());
  try{
    if(!sessionStorage.getItem('qa-studio-seeded')){
      const s=C.emptyState(),t=C.todayISO();s.settings.prefs.welcomeVersion=1;s.settings.prefs.onboarded=true;s.settings.appearance={homeView:'studio',theme:'light'};
      s.tasks=[{id:'native-task',title:'原生工作室验收',minutes:5,date:t,done:false,spaceId:'space_1',steps:[{title:'第一步',minutes:5,done:false}]}];
      s.sessions=[{id:'native-session',taskId:'native-task',title:'原生工作室验收',date:t,actual:17}];
      s.messages=[{id:'native-msg',role:'user',text:'CHAT-SENSITIVE-FIXTURE',at:Date.now(),spaceId:'space_1'}];
      s.money.entries=[{id:'money',amount:999,note:'MONEY-SENSITIVE-FIXTURE'}];
      P.saveState(JSON.stringify(s));P.saveKey('deepseek','FAKE-SECRET-FIXTURE');sessionStorage.setItem('qa-studio-seeded','1');location.reload();return;
    }
    assert(P.name==='desktop'&&document.querySelector('.studio-room'),'新版桌面原生桥与工作室加载');
    await delay(150);
    assert([...document.querySelectorAll('.connector-brand img')].every(i=>i.complete&&i.naturalWidth>0),'原版图标在桌面包内完整加载');
    click('简洁功能');assert(document.querySelector('.bento')&&read().settings.appearance.homeView==='simple','桌面简洁模式保存');click('立体工作室');
    click('开始专注');await delay(500);bridge.postMessage({kind:'qa-check-mini'});await delay(400);
    assert(read().timer.phase==='paused','立体模式启动真实悬浮窗并同步暂停');
    click('继续',document.querySelector('.studio-next'));assert(read().timer.phase==='running','工作室计时控制恢复');click('结束计时',document.querySelector('.studio-next'));await delay(200);assert(read().timer===null,'工作室结束计时');
    const status=await P.connect('status');assert(!status.config.vaultRoot&&!status.config.shareActivity,'默认未选择知识库且未共享活动');
    await rejects(()=>P.connect('activity'),'未授权的外部活动读取被拒绝');
    await request('qa-choose-vault');
    const notes=await P.connect('search_notes',{query:'source'});assert(notes.notes.length===1,'原生搜索所选知识库');
    assert((await P.connect('read_note',{path:'source.md'})).text.includes('串口'),'原生读取 Markdown');
    await rejects(()=>P.connect('write_note',{path:'报告.md',text:'测试'}),'默认只读，写入被拒绝');
    await P.connect('configure',{vaultWrite:true});
    assert((await P.connect('write_note',{path:'T计划收件箱/报告.md',text:'# 测试报告\n来自隔离验收'})).saved,'中文目录真实写入');
    assert((await P.connect('read_note',{path:'T计划收件箱/报告.md'})).text.includes('隔离验收'),'写后重新读取一致');
    await rejects(()=>P.connect('write_note',{path:'T计划收件箱/报告.md',text:'覆盖'}),'已有文件拒绝覆盖');
    for(const path of ['../outside.md','C:\\outside.md','.obsidian/settings.md','note.md:extra','CON.md','a/../../outside.md'])await rejects(()=>P.connect('write_note',{path,text:'escape'}),'阻止越界/保留名称 '+path);
    await P.connect('configure',{shareActivity:true,allowHandoffs:true});
    const activity=await P.connect('activity'),serialized=JSON.stringify(activity);
    assert(activity.recordedMinutes===17&&activity.tasks.some(x=>x.id==='native-task'),'真实 SQLite 活动读取');
    assert(!serialized.includes('SENSITIVE')&&!serialized.includes('SECRET'),'活动不包含正文、收支或密钥');
    await P.connect('configure',{shareConversations:true});assert(JSON.stringify(await P.connect('activity')).includes('CHAT-SENSITIVE'),'单独开启正文共享才出现对话');
    await P.connect('configure',{shareConversations:false});
    const handoff=await P.connect('handoff',{target:'Codex',prompt:'隔离测试交接'});
    assert((await P.connect('handoffs')).some(x=>x.id===handoff.id),'原生交接队列持久化');
    await P.connect('submit_result',{id:handoff.id,text:'隔离回传结果'});
    assert((await P.connect('handoffs')).find(x=>x.id===handoff.id).result==='隔离回传结果','交接回传持久化');
    await rejects(()=>P.connect('submit_result',{id:handoff.id,text:'重复'}),'交接结果不被重复覆盖');
    await request('qa-capture',{name:'studio-native'});
    click('回看');assert(document.querySelector('.review-editorial').textContent.includes('原生工作室验收'),'桌面叙述回顾显示真实依据');
    click('T计划：打开设置');assert(document.querySelectorAll('.panel-nav [data-settings-label]').length===11,'桌面设置分类全部可达');
    P.saveKey('deepseek','');
    bridge.postMessage({kind:'qa-result',ok:true,checks});
  }catch(e){bridge.postMessage({kind:'qa-result',ok:false,checks,error:e.stack||e.message});}
})();
