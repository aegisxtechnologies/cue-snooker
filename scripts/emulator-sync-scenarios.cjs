const assert=require('node:assert/strict');
const {connect,control,pause,shell}=require('./emulator-ui.cjs');
const mode=process.argv[2]||'core';
let a,b;
const revenue=c=>c.state.logs.reduce((n,l)=>n+l.cashAmount,0);
async function openDevices(){a=await connect('emulator-5554',9223);b=await connect('emulator-5556',9224);for(const d of [a,b]){await d.wait(async()=>(await d.text()).includes('Device & sync'));await d.open();}}
async function begin(d,type='6 Ball'){
 await d.nav('tables');await d.click('Start');
 await d.evaluate('(()=>{const b=[...document.querySelectorAll("dialog button")].find(e=>e.innerText.startsWith('+JSON.stringify(type)+'));if(!b)throw Error("Game selector missing");b.click();})()');
 await pause(150);await d.click('Start timer');await pause(200);
}
async function log(d,count=1){await d.click('Log early');for(let n=1;n<count;n++)await d.click('+');await d.click('Save to log');await pause(200);}
async function offline(d,on){
 shell(d.serial,'shell','cmd','connectivity','airplane-mode',on?'enable':'disable');
 shell(d.serial,'shell','svc','wifi',on?'disable':'enable');
 shell(d.serial,'shell','svc','data',on?'disable':'enable');
 // Android WebView's navigator.onLine can stay true in airplane mode. Verify native routing instead.
 await d.wait(async()=>!!shell(d.serial,'shell','ip','route')===!on,25000);
 if(!on)await d.wait(async()=>{await d.sync();return (await d.status()).summary.includes('Connected');},45000);
}
async function adopt(d){await d.open();await d.click('Archive local conflict & use server');await d.wait(async()=>!(await d.checkpoint()).pending.length);await d.sync();}
async function main(){
 await openDevices();
 if(mode==='restore'){
  const ca=await a.checkpoint(),cb=await b.checkpoint();assert.equal(ca.clubId,cb.clubId);assert.equal(ca.revision,cb.revision);assert.equal(ca.pending.length,0);assert.equal(cb.pending.length,0);assert.deepEqual(ca.state,cb.state);
  const devices=[];
  for(const d of [a,b])devices.push(await d.evaluate('(async()=>{const r=await Capacitor.Plugins.CapacitorSQLite.query({database:"cue_club_v1",statement:"SELECT value FROM cue_checkpoint WHERE id=1",values:[]});const c=JSON.parse(r.values[0].value);const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(c.token));return {id:c.deviceId,tokenHash:[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,"0")).join("")};})()'));
  console.log(JSON.stringify(await control('restore',{clubId:ca.clubId,revision:ca.revision,state:ca.state,devices})));
  await a.sync();await b.sync();assert.equal((await a.checkpoint()).error,'');assert.equal((await b.checkpoint()).error,'');
  console.log('PASS: both SQLite states survived host shutdown; disposable DEV fixture restored; both HTTPS connections resumed.');
 }else if(mode==='core'){
  await a.sync();await b.sync();const baseline=await a.checkpoint();assert.deepEqual(baseline.state,(await b.checkpoint()).state);assert.equal(baseline.state.sessions.length,0);
  const initial=revenue(baseline);
  await begin(a);await a.sync();await b.sync();
  const started=await a.checkpoint();assert.equal(started.state.sessions.length,1);assert.deepEqual(started.state.sessions,(await b.checkpoint()).state.sessions);
  console.log('PASS: A starts a table; B receives the identical session ID and start timestamp.');
  const beforeTimer=await b.evaluate('document.querySelector("[aria-label=\\"Live tables\\"]").innerText');await pause(2200);assert.notEqual(await b.evaluate('document.querySelector("[aria-label=\\"Live tables\\"]").innerText'),beforeTimer);
  console.log('PASS: B renders a live countdown.');
  await log(a,2);const eventId=(await a.checkpoint()).pending[0].id;
  await control('fault',{dropNext:true});await a.sync();
  // WebView can transparently retry a POST when its socket closes before response headers.
  const lost=await a.checkpoint();assert.ok(lost.pending.length<=1);
  await a.sync();await b.sync();
  const logged=await a.checkpoint();assert.equal(logged.pending.length,0);assert.equal(revenue(logged),initial+200);assert.equal(revenue(await b.checkpoint()),initial+200);
  const attempts=(await control('uploads')).filter(u=>u.eventId===eventId);assert.ok(attempts.filter(u=>u.status===200).length>=2);
  await b.nav('dashboard');assert.ok((await b.text()).includes(String(initial+200)));
  console.log('PASS: response dropped after PostgreSQL commit; same log retried and acknowledged; totals increase exactly PKR 200 once.');
  await a.sync();await b.sync();await control('fault',{blocked:true});
  await begin(a,'6 Ball');await begin(b,'10 Ball');
  assert.equal((await a.checkpoint()).pending.length,1);assert.equal((await b.checkpoint()).pending.length,1);
  await control('fault',{});await a.sync();await b.sync();
  const conflict=await b.checkpoint();assert.match(conflict.error,/Conflict/);assert.equal(conflict.pending.length,1);assert.equal(conflict.state.sessions[0].gameType,'10 Ball');
  const reports=await control('report');assert.equal(reports[0].state.sessions.length,1);
  await adopt(b);assert.deepEqual((await a.checkpoint()).state.sessions,(await b.checkpoint()).state.sessions);assert.ok((await b.checkpoint()).archives>=2);
  await a.nav('tables');await a.click('Stop');await a.sync();await b.sync();
  console.log('PASS: competing starts accept one canonical session; loser retains its change; archive-and-adopt resolves without double counting.');
  console.log(JSON.stringify({revision:(await a.checkpoint()).revision,revenue:revenue(await a.checkpoint()),logs:(await a.checkpoint()).state.logs.length}));
 }else if(mode==='offline'){
  await a.sync();await b.sync();
  // A failed harness run can leave its test session active; stop it through the UI before retrying.
  if((await a.checkpoint()).state.sessions.length){await a.nav('tables');await a.click('Stop');await a.sync();await b.sync();}
  const base=await a.checkpoint(),bid=(await b.checkpoint()).deviceId;
  assert.equal(base.state.sessions.length,0);assert.equal(base.state.tables[0].ownerDeviceId,base.deviceId);
  await offline(a,true);await offline(b,true);await a.sync();await b.sync();
  await begin(b);assert.equal((await b.checkpoint()).state.sessions.length,0);assert.equal((await b.checkpoint()).pending.length,0);assert.ok(b.dialogs.includes('Error starting session.'));await b.click('Cancel');
  await begin(a);let queued=await a.checkpoint();assert.equal(queued.pending.length,1);const sid=queued.state.sessions[0].id,startedAt=queued.state.sessions[0].startedAt;
  a.close();shell('emulator-5554','shell','am','force-stop','com.aegisx.cue.dev');await pause(3000);shell('emulator-5554','shell','am','start','-n','com.aegisx.cue.dev/.MainActivity');await pause(3000);
  a=await connect('emulator-5554',9223);await a.wait(async()=>(await a.text()).includes('Device & sync'));await a.nav('tables');queued=await a.checkpoint();
  assert.equal(queued.pending.length,1);assert.equal(queued.state.sessions[0].id,sid);assert.equal(queued.state.sessions[0].startedAt,startedAt);assert.ok(Date.now()-Date.parse(startedAt)>5000);
  console.log('PASS: offline owner starts; non-owner is rejected; active session and outbox survive force-stop/reopen with original timestamp.');
  await offline(a,false);await offline(b,false);await a.sync();await b.sync();assert.deepEqual((await a.checkpoint()).state.sessions,(await b.checkpoint()).state.sessions);
  await a.click('Stop');await a.sync();await b.sync();
  await a.open();await a.evaluate('(()=>{const s=document.querySelector("[aria-label=\\"Table to hand over\\"]");s.value=s.options[1].value;s.dispatchEvent(new Event("change",{bubbles:true}));})()');await a.input('Receiving device ID',bid);await a.click('Hand over idle table');
  await a.wait(async()=>(await a.checkpoint()).state.tables[0].ownerDeviceId===bid);await b.sync();assert.equal((await b.checkpoint()).state.tables[0].ownerDeviceId,bid);
  await offline(a,true);await offline(b,true);await a.sync();await b.sync();
  await begin(a);assert.equal((await a.checkpoint()).state.sessions.length,0);assert.ok(a.dialogs.includes('Error starting session.'));await a.click('Cancel');
  await begin(b,'10 Ball');assert.equal((await b.checkpoint()).state.sessions.length,1);await log(b);
  assert.equal((await b.checkpoint()).pending.length,2);
  await offline(a,false);await offline(b,false);await b.sync();await a.sync();
  assert.equal(revenue(await a.checkpoint()),revenue(base)+140);assert.deepEqual((await a.checkpoint()).state,(await b.checkpoint()).state);
  console.log('PASS: idle table handover A to B; offline A blocked and B allowed; offline start/log uploads once; both devices converge.');
  console.log(JSON.stringify({revision:(await a.checkpoint()).revision,revenue:revenue(await a.checkpoint()),logs:(await a.checkpoint()).state.logs.length}));
 }else if(mode==='background'){
  await a.sync();await b.sync();await begin(b,'10 Ball');await b.sync();await a.sync();
  const original=(await b.checkpoint()).state.sessions[0];assert.ok(original);
  shell(b.serial,'shell','input','keyevent','KEYCODE_HOME');await pause(5500);
  shell(b.serial,'shell','am','start','-n','com.aegisx.cue.dev/.MainActivity');await pause(1500);
  const resumed=(await b.checkpoint()).state.sessions[0];assert.equal(resumed.id,original.id);assert.equal(resumed.startedAt,original.startedAt);
  assert.ok(Date.now()-Date.parse(resumed.startedAt)>6000);await b.nav('tables');
  assert.ok((await b.text()).includes('remaining'));await b.click('Stop');await b.sync();await a.sync();
  assert.equal((await a.checkpoint()).state.sessions.length,0);console.log('PASS: native Home/background/resume preserves session identity and elapsed time; Stop synchronizes to A.');
 }else if(mode==='reset-revocation'){
  const checkpoint=await b.checkpoint(),report=await control('report');
  assert.ok(report.some(c=>c.id===checkpoint.clubId&&c.name.startsWith('Two-emulator DEV test')));
  assert.match(checkpoint.deviceId,/^[a-f0-9-]{36}$/);
  const sql='UPDATE "DeviceSyncDevice" SET revoked=false WHERE id=\''+checkpoint.deviceId+'\';';
  require('node:child_process').execFileSync('docker',['exec','-i','cue-emulator-sync-dev','psql','-U','cue_dev','-d','cue_sync_dev','-v','ON_ERROR_STOP=1'],{input:sql,stdio:['pipe','pipe','pipe']});
  await b.sync();await a.sync();assert.equal((await b.checkpoint()).error,'');
  assert.deepEqual((await a.checkpoint()).state,(await b.checkpoint()).state);
  console.log('Test cleanup: development device B re-enabled; both devices connected with matching data.');
 }else if(mode==='presence'){
  await a.sync();await b.sync();let report=await control('report');assert.equal(report.length,1);assert.equal(report[0].devices.filter(d=>d.online).length,2);
  console.log('PASS: protected admin HTTP report counts one club and two online devices.');
  shell(b.serial,'shell','am','force-stop','com.aegisx.cue.dev');b.close();b=null;
  console.log('Waiting 95 seconds for device presence expiry; A remains active.');
  await pause(48000);await a.sync();console.log('Presence expiry check: 48/95 seconds elapsed.');await pause(47000);
  await a.sync();report=await control('report');assert.equal(report[0].devices.filter(d=>d.online).length,1);
  const bid=report[0].devices.find(d=>!d.online).id;await control('revoke',{deviceId:bid});
  shell('emulator-5556','shell','am','start','-n','com.aegisx.cue.dev/.MainActivity');await pause(3000);b=await connect('emulator-5556',9224);await b.wait(async()=>(await b.text()).includes('Device & sync'));await b.sync();
  const revoked=await b.checkpoint();assert.match(revoked.error,/401/);assert.ok(revoked.state.tables.length);assert.equal(revoked.pending.length,0);
  console.log('PASS: stopped device expires from online count after 90 seconds; revocation returns HTTP 401 while preserving its SQLite data.');
  report=await control('report');console.log(JSON.stringify({clubs:report.length,online:report[0].devices.filter(d=>d.online).length,revoked:report[0].devices.filter(d=>d.revoked).length,revision:report[0].revision,revenue:report[0].state.logs.reduce((n,l)=>n+l.cashAmount,0)}));
 }else throw Error('Unknown scenario');
}
main().catch(e=>{console.error('SCENARIO FAILED: '+e.message);process.exitCode=1;}).finally(()=>{a?.close();b?.close();});
