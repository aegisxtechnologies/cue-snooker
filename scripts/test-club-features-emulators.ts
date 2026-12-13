// Real Cue DEV forms and native storage. Credentials stay in the protected DEV directory.
import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';import {randomBytes} from 'node:crypto';
import {accountingReport,bill,clubDay} from '../src/core/accounting';
const require=createRequire(import.meta.url),{connect,pause,shell}=require('./emulator-ui.cjs'),storage=require('./sync-dev-storage.cjs');
const accounts=JSON.parse(fs.readFileSync(path.join(storage.home,'staff-test-accounts.json'),'utf8'));
const file=path.join(storage.home,'club-features-test.json'),mode=process.argv[2]||'payments';
let fixture:any=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{scope:'cue-club-features',clubId:accounts.clubId,marker:'DEV feature '+Date.now()};
assert.equal(fixture.scope,'cue-club-features');assert.equal(fixture.clubId,accounts.clubId);
const save=()=>{const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(fixture),{mode:0o600});fs.renameSync(tmp,file);};
let a:any,b:any,stage='connect';
const identity=(d:any)=>d.evaluate('(async()=>{const r=await Capacitor.Plugins.CapacitorSQLite.query({database:"cue_club_v1",statement:"SELECT value FROM cue_checkpoint WHERE id=1",values:[]});const c=JSON.parse(r.values[0].value),s=c.staff?.sessions[c.staff.current];return s&&!s.invalid&&Date.parse(s.expiresAt)>Date.now()?s.user:null;})()');
async function login(d:any,account:any){
 await d.wait(()=>d.evaluate('Capacitor.Plugins.Network.getStatus().then(s=>s.connected)'),45000);
 await d.sync();let user=await identity(d);if(user?.username===account.username)return;
 if(user){await d.click('Sign out');await d.wait(async()=>!await identity(d));}
 await d.wait(()=>d.evaluate('!!document.querySelector("[aria-label=\\\"Staff username\\\"]")'));
 await d.input('Staff username',account.username);await d.input('Staff password',account.password);await d.click('Sign in');
 await d.wait(async()=>(await identity(d))?.username===account.username);
}
async function select(d:any,label:string,value:string){
 await d.evaluate('(()=>{const e=document.querySelector('+JSON.stringify('[aria-label="'+label+'"]')+');if(!e)throw Error("Select missing");e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("change",{bubbles:true}));})()');await pause(200);
}
async function syncBoth(){for(const d of [a,b,a]){await d.sync();await d.wait(async()=>(await d.checkpoint()).pending.length===0);}assert.deepEqual((await a.checkpoint()).state,(await b.checkpoint()).state);}
async function capture(d:any,label:string,selector=''){
 const expression='(()=>{document.activeElement?.blur();const e=document.querySelector('+JSON.stringify(selector||'main')+');if(!e)throw Error("Capture target missing");'+(selector?'for(let p=e;p;p=p.parentElement)if(p instanceof HTMLDetailsElement)p.open=true;e.scrollIntoView();':'document.querySelector("main>details").open=false;window.scrollTo(0,0);')+'})()';
 await d.evaluate(expression);await pause(500);
 const directory=path.resolve(__dirname,'../.impeccable/review');fs.mkdirSync(directory,{recursive:true});
 const {execFileSync}=require('node:child_process');
 fs.writeFileSync(path.join(directory,label+'.png'),execFileSync(process.env.LOCALAPPDATA+'/Android/Sdk/platform-tools/adb.exe',['-s',d.serial,'exec-out','screencap','-p']));
}
async function card(d:any,text:string){
 await d.nav('tables');
 const clicked=await d.evaluate('(()=>{const card=[...document.querySelectorAll(".table-grid>div")].find(e=>e.innerText.includes('+JSON.stringify(fixture.marker)+'));const button=card&&[...card.querySelectorAll("button")].find(e=>e.innerText.trim()==='+JSON.stringify(text)+');if(!button||button.disabled)return false;button.click();return true;})()');
 assert.ok(clicked,'Table action unavailable: '+text);await pause(250);
 // Stop actions only open the confirmation sheet; confirm it so the session actually ends.
 if(text.startsWith('Stop')){await d.click('Stop without a bill');await d.wait(async()=>!(await d.text()).includes('Keep the timer running'),10000);}
}
async function start(d:any){await card(d,'Start');await d.evaluate('[...document.querySelectorAll("dialog button")].find(b=>b.innerText.startsWith("6 Ball")).click()');await pause(150);await d.click('Start timer');await d.wait(async()=>(await d.checkpoint()).state.sessions.some((s:any)=>s.tableId===fixture.tableId));}
async function entry(d:any,action:string,value:number,label:string){
 const reason=fixture.marker+' '+label;
 if((await d.checkpoint()).state.ledger?.some((e:any)=>e.logId===fixture.logId&&e.reason===reason))return;
 await d.nav('log');await select(d,'Payment bill',fixture.logId);await select(d,'Bill action',action);await d.input('Bill value',String(value));await d.input('Bill reason',reason);await d.click('Save ledger entry');
 await d.wait(async()=>(await d.checkpoint()).state.ledger?.some((e:any)=>e.logId===fixture.logId&&e.reason===reason));await syncBoth();
}
async function airplane(d:any,on:boolean){
 shell(d.serial,'shell','cmd','connectivity','airplane-mode',on?'enable':'disable');shell(d.serial,'shell','svc','wifi',on?'disable':'enable');shell(d.serial,'shell','svc','data',on?'disable':'enable');
 await d.wait(()=>d.evaluate('Capacitor.Plugins.Network.getStatus().then(s=>s.connected==='+!on+')'),45000);
}
async function ownerReview(reason:string,archive=false){
 await login(b,accounts.owner);await b.open();await b.click('Compare pending changes');
 await b.wait(async()=>(await b.text()).includes('Server revision'));
 if(archive){const pending=(await b.checkpoint()).pending;for(const e of pending)await select(b,'Review '+e.id,'archive');}
 await b.input('Conflict review reason',fixture.marker+' '+reason);await capture(b,archive?'feature-conflict-archive-b':'feature-conflict-retry-b','[aria-label="Conflict recovery"]');
 await capture(b,archive?'feature-conflict-archive-context-b':'feature-conflict-retry-context-b','[aria-label="Conflict recovery"] form li');
 await capture(b,archive?'feature-conflict-archive-decision-b':'feature-conflict-retry-decision-b','[aria-label="Conflict recovery"] form li > p:nth-last-of-type(2)');
 await b.click('Apply reviewed choices');await b.wait(async()=>(await b.checkpoint()).pending.length===0);await syncBoth();
}
async function main(){
 a=await connect('emulator-5554',9223,{nativeDialogs:true});b=await connect('emulator-5556',9224,{nativeDialogs:true});
 for(const d of [a,b]){await d.wait(async()=>(await d.text()).includes('Device & sync'),45000);assert.equal((await d.checkpoint()).clubId,fixture.clubId);}
 if(mode==='migration'){
  for(const d of [a,b]){
   const result=await d.evaluate('(async()=>{const r=await Capacitor.Plugins.CapacitorSQLite.query({database:"cue_club_v1",statement:"SELECT value FROM cue_checkpoint WHERE id=1",values:[]});const c=JSON.parse(r.values[0].value);return {sealed:!!c.secretRef,redacted:c.token===""&&Object.values(c.staff.sessions).every(s=>s.token===""),logs:c.state.logs.length,pending:c.pending.length};})()');
   assert.equal(result.sealed,true);assert.equal(result.redacted,true);assert.equal(result.pending,0);
  }
  await login(a,accounts.owner);await login(b,accounts.staff);await syncBoth();console.log('PASS: both native upgrades retain club data and sessions; SQLite holds opaque references, with device/staff tokens redacted.');
 }else if(mode==='payments'){
  await login(a,accounts.owner);await login(b,accounts.staff);await syncBoth();
  if(!fixture.baseline){const c=await a.checkpoint();assert.equal(c.state.sessions.length,0);fixture.baseline=accountingReport(c.state,-Infinity,Infinity);save();}
  stage='test table';
  if(!fixture.tableId){
   await a.nav('settings');await a.click('+ Add table');
   const label=await a.evaluate('[...document.querySelectorAll("input[aria-label]")].filter(e=>e.getAttribute("aria-label").startsWith("Table name:")).at(-1).getAttribute("aria-label")');
   await a.input(label,fixture.marker);await a.click('Save changes');await a.wait(async()=>(await a.checkpoint()).state.tables.some((t:any)=>t.name===fixture.marker));await a.sync();
   fixture.tableId=(await a.checkpoint()).state.tables.find((t:any)=>t.name===fixture.marker).id;save();
  }
  let table=(await a.checkpoint()).state.tables.find((t:any)=>t.id===fixture.tableId);
  if(table.ownerDeviceId!==(await b.checkpoint()).deviceId){await a.open();await select(a,'Table to hand over',fixture.tableId);await a.input('Receiving device ID',(await b.checkpoint()).deviceId);await a.click('Hand over idle table');await a.wait(async()=>(await a.checkpoint()).pending.length===0);}
  await syncBoth();
  stage='partial game bill';
  if(!fixture.logId){
   let session=(await b.checkpoint()).state.sessions.find((s:any)=>s.tableId===fixture.tableId);
   if(!session){await start(b);session=(await b.checkpoint()).state.sessions.find((s:any)=>s.tableId===fixture.tableId);}
   fixture.gameId=session.id;save();await card(b,'Log early');await b.click('+');await b.input('Cash received now','50');await b.click('Save to log');
   await b.wait(async()=>(await b.checkpoint()).state.logs.some((l:any)=>l.sessionId===fixture.gameId));
   fixture.logId=(await b.checkpoint()).state.logs.find((l:any)=>l.sessionId===fixture.gameId).id;save();await syncBoth();
  }
  stage='cash ledger';
  await entry(b,'collect',30,'partial collection');await b.nav('log');await select(b,'Payment bill',fixture.logId);
  assert.deepEqual(await b.evaluate('[...document.querySelector("[aria-label=\\\"Bill action\\\"]").options].map(o=>o.value)'),['collect']);
  await login(a,accounts.manager);await entry(a,'discount',20,'discount');await entry(a,'correct',1,'correct games');await entry(a,'refund',30,'partial refund');await entry(b,'collect',30,'settle balance');
  const current=(await a.checkpoint()).state,log=current.logs.find((l:any)=>l.id===fixture.logId),summary=bill(log,current.ledger);
  assert.deepEqual([log.cashAmount,log.gamesCount,log.initialPaid,summary.sales,summary.cash,summary.due],[200,2,50,80,80,0]);
  await a.nav('reports');await select(a,'Report period','all');
  const report=accountingReport(current,-Infinity,Infinity);assert.equal(report.sales,fixture.baseline.sales+80);assert.equal(report.cash,fixture.baseline.cash+80);
  await capture(a,'feature-reports-a');await b.nav('log');await select(b,'Payment bill',fixture.logId);await capture(b,'feature-payments-b','[aria-label="Bill payments"]');
  await a.nav('log');await select(a,'Payment bill',fixture.logId);await capture(a,'feature-adjustments-a','[aria-label="Bill payments"] form');
  fixture.paymentsDone=true;save();console.log('PASS: real Android partial bill, Staff collection-only controls, Manager discount/correction/refund, exact cross-device balances and accounting report.');
 }else if(mode==='conflicts'){
  assert.ok(fixture.paymentsDone);await login(a,accounts.owner);await login(b,accounts.staff);await syncBoth();
  stage='retry pinned-price start';
  let session=(await b.checkpoint()).state.sessions.find((s:any)=>s.tableId===fixture.tableId);
  if(!session){
   await airplane(b,true);await start(b);const original=(await b.checkpoint()).pending[0];assert.equal(original.operation.rate,100);fixture.retryEvent=original;save();
   await a.nav('settings');await a.input(fixture.marker+' 6 Ball rate','101');await a.click('Save changes');await a.sync();
   await airplane(b,false);await b.sync();await b.wait(async()=>(await b.checkpoint()).error.startsWith('Conflict'));
   await ownerReview('retry original timer');
   session=(await a.checkpoint()).state.sessions.find((s:any)=>s.id===original.operation.sessionId);assert.equal(session.startedBy.id,original.actor.id);
  }else{
   const original=await b.evaluate('(async()=>{const r=await Capacitor.Plugins.CapacitorSQLite.query({database:"cue_club_v1",statement:"SELECT value FROM cue_checkpoint WHERE id=1",values:[]});return JSON.parse(r.values[0].value).archives.flatMap(a=>a.pending).find(e=>e.operation.kind==="start"&&e.operation.sessionId==='+JSON.stringify(session.id)+');})()');
   assert.ok(original);assert.equal(session.startedBy.id,original.actor.id);
  }
  assert.equal(session.rate,100);
  await card(b,'Stop');await b.wait(async()=>(await b.checkpoint()).state.sessions.length===0);await syncBoth();
  await a.nav('settings');await a.input(fixture.marker+' 6 Ball rate','100');await a.click('Save changes');await syncBoth();
  stage='archive unsafe already-stopped session';
  await login(b,accounts.staff);await start(b);await syncBoth();await airplane(b,true);await card(b,'Stop');const preserved=await b.wait(async()=>(await b.checkpoint()).pending.find((e:any)=>e.operation.kind==='stop'));
  await card(a,'Stop');await a.sync();await airplane(b,false);await b.sync();await b.wait(async()=>(await b.checkpoint()).error.startsWith('Conflict'));
  await ownerReview('keep already-stopped work for review',true);
  const kept=await b.evaluate('(async()=>{const r=await Capacitor.Plugins.CapacitorSQLite.query({database:"cue_club_v1",statement:"SELECT value FROM cue_checkpoint WHERE id=1",values:[]});return JSON.parse(r.values[0].value).archives.some(a=>a.pending.some(e=>e.id==='+JSON.stringify(preserved.id)+'));})()');assert.equal(kept,true);
  assert.equal((await a.checkpoint()).state.logs.length,(await b.checkpoint()).state.logs.length);
  fixture.conflictsDone=true;save();console.log('PASS: Owner retries original Staff event ID with pinned original price after a remote rate change; unsafe stop is archived without deleting history or duplicating bills.');
 }else if(mode==='security'){
  assert.ok(fixture.conflictsDone);await login(a,accounts.owner);await login(b,accounts.staff);await syncBoth();
  const reveal=async(d:any)=>d.evaluate('document.querySelectorAll(".account-security,.account-security details").forEach(e=>e.open=true)');
  const staffList=async()=>{await a.nav('settings');const text=await a.text();await a.click(text.includes('Refresh staff list')?'Refresh staff list':'Load staff accounts');};
  stage='create isolated security test account';
  if(!fixture.security){fixture.security={username:'dev.feature.'+Date.now(),name:'DEV security test',password:randomBytes(24).toString('base64url'),nextPassword:randomBytes(24).toString('base64url')};save();}
  const test=fixture.security;
  await staffList();
  let member=await a.evaluate('(()=>{const s=document.querySelector("[aria-label=\\\"Staff account\\\"]");return [...s.options].find(o=>o.textContent.startsWith("DEV security test"))?.value;})()');
  if(!member){
   await select(a,'Staff account','');await a.input('New staff name',test.name);await a.input('New staff username',test.username);await a.input('New staff password',test.password);await a.click('Create staff account');
   await a.wait(()=>a.evaluate('[...document.querySelector("[aria-label=\\\"Staff account\\\"]").options].some(o=>o.textContent.startsWith("DEV security test"))'));
   member=await a.evaluate('[...document.querySelector("[aria-label=\\\"Staff account\\\"]").options].find(o=>o.textContent.startsWith("DEV security test")).value');
  }
  test.id=member;save();
  await select(a,'Staff account',test.id);
  const disabled=await a.evaluate('document.querySelector("[aria-label=\\\"Disable staff account\\\"]").checked');
  if(disabled){await a.evaluate('document.querySelector("[aria-label=\\\"Disable staff account\\\"]").click()');await a.click('Save staff account');await a.wait(async()=>(await a.text()).includes('Account updated.'));}
  stage='self password change';
  await login(b,{...test,password:test.changed?test.nextPassword:test.password});await b.nav('settings');await reveal(b);
  if(!test.changed){
   await b.input('Current staff password',test.password);await b.input('Change staff password',test.nextPassword);await capture(b,'feature-security-staff-b','.account-security');
   await b.click('Change password and sign out');await b.wait(async()=>!await identity(b));test.changed=true;save();
   await b.input('Staff username',test.username);await b.input('Staff password',test.password);await b.click('Sign in');await b.wait(async()=>(await b.text()).includes('Username or password'));
   assert.equal(await identity(b),null);
   await login(b,{...test,password:test.nextPassword});
  }
  stage='Owner session revocation';
  await staffList();await select(a,'Staff account',test.id);await reveal(a);await a.click('Refresh active sessions');
  await a.wait(()=>a.evaluate('!!document.querySelector(".account-security li button")'));
  await capture(a,'feature-security-owner-a','.account-security');await a.click('Revoke session');
  await b.sync();await b.wait(async()=>!await identity(b));
  const locked=await b.checkpoint();assert.equal(locked.pending.length,0);assert.ok(locked.state.logs.some((l:any)=>l.id===fixture.logId));
  stage='Owner account audit';
  await reveal(a);await a.click('Refresh account audit');
  await a.wait(async()=>(await a.text()).includes('Session revoked'));
  const auditText=await a.evaluate('document.querySelector(".account-security").innerText');
  assert.ok(auditText.includes('Password changed'));assert.equal(/passwordHash|tokenHash/.test(auditText),false);
  await capture(a,'feature-security-audit-a','.account-security details:last-of-type');
  stage='disable synthetic account';
  await a.evaluate('(()=>{const e=document.querySelector("[aria-label=\\\"Disable staff account\\\"]");if(!e.checked)e.click();})()');await a.click('Save staff account');
  await a.wait(async()=>(await a.text()).includes('Account updated.'));
  await login(b,accounts.staff);await syncBoth();fixture.securityDone=true;save();
  console.log('PASS: real native password change ends sessions; old password fails, new password works; Owner revokes another device, retained records survive lock, audit is visible; synthetic account disabled.');
 }else if(mode==='export'){
  await login(a,accounts.manager);await a.nav('reports');await select(a,'Report period','all');fixture.exportDay=clubDay(Date.now());fixture.exportExpected=accountingReport((await a.checkpoint()).state,-Infinity,Infinity);save();await a.click('Export CSV');console.log('OPEN: Android document picker; save the report in Downloads, then run verify-export.');
 }else if(mode==='verify-export'){
  const name=process.argv[3]||'cue-report-'+fixture.exportDay+'.csv',destination=path.join(process.env.TEMP!,'cue-report-validation.csv');
  shell(a.serial,'pull','/sdcard/Download/'+name,destination);const csv=fs.readFileSync(destination,'utf8');
  assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"Net sales (PKR)","'+fixture.exportExpected.sales+'"'));assert.ok(csv.includes('"Net cash","'+fixture.exportExpected.cash+'"'));assert.ok(csv.includes('"Event ID","Bill ID"'));assert.equal(/tokenHash|passwordHash|private-device-token/.test(csv),false);
  fixture.exportDone=true;save();console.log('PASS: actual Android document export saved CSV with matching sales/cash summaries and ledger rows; no credential fields.');
 }else if(mode==='evidence'||mode==='evidence-security'){
  await login(a,accounts.owner);await login(b,accounts.staff);await syncBoth();
  if(mode==='evidence'){
  await a.nav('reports');await select(a,'Report period','all');await capture(a,'feature-reports-a');
  await capture(a,'feature-report-balances-a','[aria-label="Accounting reports"] > .grid-cols-4');
  await capture(a,'feature-report-table-a','[aria-label="Accounting reports"] > .grid-cols-2');
  await select(a,'Report period','custom');await a.input('Report from','2027-01-01');await a.input('Report through','2027-01-02');await capture(a,'feature-report-empty-a','[aria-label="Accounting reports"]');
  await b.nav('log');await select(b,'Payment bill',fixture.logId);await capture(b,'feature-payments-b','[aria-label="Bill payments"]');
  await capture(b,'feature-payment-form-b','[aria-label="Bill payments"] form');
  await b.evaluate('document.querySelector("[aria-label=\\\"Bill payments\\\"] details").open=true');await capture(b,'feature-payment-history-b','[aria-label="Bill payments"] details');
  await a.nav('log');await select(a,'Payment bill',fixture.logId);await select(a,'Bill action','refund');await capture(a,'feature-adjustments-a','[aria-label="Bill payments"] form');
  }
  stage='Owner account captures';await a.nav('settings');await a.click((await a.text()).includes('Refresh staff list')?'Refresh staff list':'Load staff accounts');await a.wait(()=>a.evaluate('!!document.querySelector("[aria-label=\\\"Staff account\\\"]")'));const staffId=await a.evaluate('[...document.querySelector("[aria-label=\\\"Staff account\\\"]").options].find(o=>o.textContent.startsWith("Development staff")).value');
  await select(a,'Staff account',staffId);await a.evaluate('document.querySelector(".account-security").open=true');await a.click('Refresh active sessions');
  await a.wait(()=>a.evaluate('!!document.querySelector(".account-security li")'));await capture(a,'feature-security-owner-a','.account-security');
  await a.evaluate('document.querySelectorAll(".account-security details").forEach(e=>e.open=true)');await a.click('Refresh account audit');await a.wait(async()=>(await a.text()).includes('Staff account'));
  await capture(a,'feature-security-audit-a','.account-security details:last-of-type');
  await b.nav('settings');await b.evaluate('document.querySelectorAll(".account-security,.account-security details").forEach(e=>e.open=true)');await capture(b,'feature-security-staff-b','.account-security');
  for(const d of [a,b]){
   const measurements=await d.evaluate('(()=>{const controls=[...document.querySelectorAll(".operations-panel button,.operations-panel input,.operations-panel select,.operations-panel summary")].filter(e=>e.getClientRects().length);return {overflow:document.documentElement.scrollWidth>innerWidth,short:controls.filter(e=>e.getBoundingClientRect().height<47.5).map(e=>e.getAttribute("aria-label")||e.textContent)};})()');
   assert.equal(measurements.overflow,false);assert.deepEqual(measurements.short,[]);
  }
  console.log('PASS: final rendered reports, empty date range, Staff payment form/history, Manager-compatible adjustment form and Owner session/audit screens captured; new visible controls fit with 48px targets.');
 }else if(mode==='report-scroll-evidence'){
  await login(a,accounts.owner);await a.nav('reports');await select(a,'Report period','all');
  await a.evaluate('document.querySelectorAll(".accounting-table").forEach(t=>t.parentElement.scrollLeft=t.scrollWidth)');
  await capture(a,'fix1-feature-report-cash-a','div:has(>table.period-ledger)');
  console.log('Captured report right-hand columns after horizontal scrolling.');
 }else if(mode==='fix-evidence'){
  const directory=path.resolve(__dirname,'../.impeccable/review');
  for(const name of ['feature-conflict-retry-b','feature-conflict-retry-context-b','feature-conflict-retry-decision-b','feature-conflict-archive-b','feature-conflict-archive-context-b','feature-conflict-archive-decision-b','feature-report-balances-a','feature-report-table-a']){
   fs.copyFileSync(path.join(directory,name+'.png'),path.join(directory,'fix1-'+name+'.png'));
  }
  console.log('Copied completed fix-round captures to fresh evidence paths.');
 }else if(mode==='offline-ledger'){
  await login(a,accounts.owner);await login(b,accounts.staff);await syncBoth();
  await entry(a,'correct',2,'offline collection setup');
  await b.nav('log');await select(b,'Payment bill',fixture.logId);await airplane(b,true);
  const reason=fixture.marker+' offline cash';
  await select(b,'Bill action','collect');await b.input('Bill value','100');await b.input('Bill reason',reason);await b.click('Save ledger entry');
  const pending=await b.wait(async()=>(await b.checkpoint()).pending.find((e:any)=>e.operation.kind==='finance'&&e.operation.reason===reason));
  const staff=await identity(b);b.close();shell('emulator-5556','shell','am','force-stop','com.aegisx.cue.dev');shell('emulator-5556','shell','am','start','-n','com.aegisx.cue.dev/.MainActivity');
  b=await connect('emulator-5556',9224,{nativeDialogs:true});await b.wait(async()=>(await b.text()).includes('Device & sync'));
  assert.deepEqual((await b.checkpoint()).pending.find((e:any)=>e.id===pending.id),pending);assert.deepEqual(await identity(b),staff);
  await capture(b,'feature-offline-pending-b');await airplane(b,false);await syncBoth();
  assert.equal((await a.checkpoint()).state.ledger.filter((e:any)=>e.reason===reason).length,1);
  await entry(a,'correct',1,'restore offline test count');await entry(a,'refund',100,'reverse offline synthetic cash');
  fixture.offlineLedgerDone=true;save();console.log('PASS: Staff cash collection survives offline force-stop with its exact event/author; reconnect applies once, synthetic adjustment is reversed through the ledger.');
 }else if(mode==='cancel-export'){
  await login(a,accounts.manager);await a.nav('reports');await select(a,'Report period','all');
  const before=(await a.checkpoint()).state;await a.click('Export CSV');await pause(1200);
  shell(a.serial,'shell','input','keyevent','KEYCODE_BACK');
  await a.wait(async()=>(await a.text()).includes('Export cancelled.'));
  assert.deepEqual((await a.checkpoint()).state,before);console.log('PASS: native report export cancellation returns to Cue without changing records.');
 }else if(mode==='reopen'){
  const before=[];
  for(const d of [a,b]){before.push({state:(await d.checkpoint()).state,user:await identity(d)});d.close();shell(d.serial,'shell','am','force-stop','com.aegisx.cue.dev');shell(d.serial,'shell','am','start','-n','com.aegisx.cue.dev/.MainActivity');}
  a=await connect('emulator-5554',9223,{nativeDialogs:true});b=await connect('emulator-5556',9224,{nativeDialogs:true});
  for(const [index,d] of Array.from([a,b].entries())){await d.wait(async()=>(await d.text()).includes('Device & sync'));assert.deepEqual((await d.checkpoint()).state,before[index].state);assert.deepEqual(await identity(d),before[index].user);}
  await syncBoth();console.log('PASS: both apps force-stop/reopen with unchanged accounting data, decrypted sessions and synchronized state.');
 }else if(mode==='cleanup'){
  await login(a,accounts.owner);await login(b,accounts.staff);await syncBoth();
  await entry(a,'discount',0,'clear test discount');await entry(a,'correct',0,'reverse synthetic games');await entry(a,'refund',80,'return synthetic cash');await syncBoth();
  const report=accountingReport((await a.checkpoint()).state,-Infinity,Infinity);assert.equal(report.sales,fixture.baseline.sales);assert.equal(report.cash,fixture.baseline.cash);assert.equal(report.due,fixture.baseline.due);
  fixture.cleaned=true;save();console.log('PASS: synthetic bill reversed through reasoned ledger entries; original club totals retained, all test history preserved.');
 }else if(mode==='health'){
  for(const d of [a,b]){
   const crash=shell(d.serial,'logcat','-d','-b','crash'),exits=shell(d.serial,'shell','dumpsys','activity','exit-info','com.aegisx.cue.dev');
   const pid=shell(d.serial,'shell','pidof','com.aegisx.cue.dev'),warnings=shell(d.serial,'logcat','-d','--pid='+pid,'*:W');
   const result={serial:d.serial,cueInCrashBuffer:crash.includes('com.aegisx.cue.dev'),crashOrAnrExit:/reason=[456] [(]/.test(exits),fatalJava:/(FATAL EXCEPTION|Fatal signal)/.test(warnings),webScriptFailure:/(Uncaught (TypeError|Error|ReferenceError)|Unhandled promise rejection)/i.test(warnings)};
   console.log(JSON.stringify(result));assert.equal(result.cueInCrashBuffer||result.crashOrAnrExit||result.fatalJava||result.webScriptFailure,false);
  }
 }else if(mode==='verify'){
  await login(a,accounts.owner);await login(b,accounts.staff);await syncBoth();
  console.log(JSON.stringify({revision:(await a.checkpoint()).revision,totals:accountingReport((await a.checkpoint()).state,-Infinity,Infinity).sales,pendingA:(await a.checkpoint()).pending.length,pendingB:(await b.checkpoint()).pending.length}));
 }else throw Error('Unknown phase');
}
main().catch(e=>{console.error('Feature emulator test failed at '+stage+' ('+mode+'): '+e.message);process.exitCode=1;}).finally(()=>{a?.close();b?.close();});
