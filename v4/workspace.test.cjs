const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./js/core.js'),W=require('./js/workspace.js');
test('workspace mode, image and pins persist without changing tasks or space chat',()=>{
  const s=C.emptyState();s.settings.appearance={homeView:'simple',theme:'dark'};
  s.workspaceItems=[{id:'a',kind:'image',image:'data:image/png;base64,AA==',x:32,y:45},{id:'b',kind:'chat',ref:'msg'}];
  s.messages=[{id:'msg',text:'private space',role:'user',spaceId:'space_1',at:1}];
  const loaded=C.normalize(JSON.parse(JSON.stringify(s)));
  assert.equal(W.appearance(loaded).homeView,'simple');assert.deepEqual(W.board(loaded),s.workspaceItems);
  assert.deepEqual(loaded.messages,s.messages);assert.equal(C.buildContext(loaded,'2026-11-17','','space_4').history.length,0);
});
test('retrospective distinguishes plans, completion date, real time, and user messages',()=>{
  const s=C.emptyState();s.tasks=[{id:'x',title:'planned only',date:'2026-11-17',done:false},{id:'y',title:'done elsewhere',done:true,doneAt:new Date(2026,10,1).getTime()},{id:'z',title:'finished today',done:true,doneAt:new Date(2026,10,17).getTime()}];
  s.sessions=[{date:'2026-11-17',actual:25,title:'real session'},{date:'2026-11-16',actual:40,title:'outside'}];
  s.messages=[{role:'user',text:'discussion',at:new Date(2026,10,17).getTime()},{role:'assistant',text:'suggestion',at:new Date(2026,10,17).getTime()}];
  const r=W.recap(s,'2026-11-17','2026-11-17');assert.equal(r.evidence.minutes,25);assert.equal(r.evidence.completed.length,1);assert.equal(r.evidence.conversations.length,1);assert.equal(r.evidence.activeDays,1);assert.match(r.title,/real session/);assert.doesNotMatch(r.paragraphs.join(''),/planned only|done elsewhere/);
});
test('empty or attachment-only history makes no invented progress claims',()=>{
  const s=C.emptyState();assert.match(W.recap(s,'2026-11-17','2026-11-17').paragraphs.join(''),/还没有/);
  s.messages.push({role:'user',at:new Date(2026,10,17).getTime(),attachments:[{name:'source.pdf'}]});
  assert.doesNotThrow(()=>W.evidence(s,'2026-11-17','2026-11-17'));
});
