// Actual Android WebView forms + native SQLite/HTTPS; development credentials are never printed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {connect,pause,shell}=require('./emulator-ui.cjs');
const storage=require('./sync-dev-storage.cjs');
const accounts=JSON.parse(fs.readFileSync(path.join(storage.home,'staff-test-accounts.json'),'utf8'));
assert.equal(accounts.scope,'cue-staff-development');
const mode=process.argv[2]||'setup';let a,b;
async function identity(d){
 return d.evaluate('(async()=>{const r=await Capacitor.Plugins.CapacitorSQLite.query({database:"cue_club_v1",statement:"SELECT value FROM cue_checkpoint WHERE id=1",values:[]});const c=JSON.parse(r.values[0].value);const s=c.staff?.sessions[c.staff.current];return s&&!s.invalid&&Date.parse(s.expiresAt)>Date.now()?s.user:null;})()');
}
async function select(d,label,value){await d.evaluate('(()=>{const e=document.querySelector('+JSON.stringify('[aria-label="'+label+'"]')+');if(!e)throw Error("Select missing");e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("change",{bubbles:true}));})()');await pause(200);}
async function ready(d,label){await d.wait(()=>d.evaluate('[...document.querySelectorAll("button")].some(b=>b.innerText.trim()==='+JSON.stringify(label)+'&&!b.disabled)'));}
async function login(d,account){
 await d.wait(()=>d.evaluate('Capacitor.Plugins.Network.getStatus().then(s=>s.connected)'),45000);
 const current=await identity(d);if(current?.username===account.username)return;
 if(current){await ready(d,'Sign out');await d.click('Sign out');await d.wait(async()=>!await identity(d));}
 await d.wait(()=>d.evaluate('!!document.querySelector("[aria-label=\\"Staff username\\"]")'));
 await d.input('Staff username',account.username);await d.input('Staff password',account.password);await d.click('Sign in');
 await d.wait(async()=>(await identity(d))?.username===account.username,30000);await ready(d,'Sign out');
}
async function capture(d,label,scroll=false){
 const targets=await d.evaluate('[...document.querySelectorAll(".staff-panel button,.staff-form input:not([type=checkbox]),.staff-form select,.staff-toggle")].filter(e=>e.getClientRects().length).map(e=>({tag:e.tagName,height:e.getBoundingClientRect().height,width:e.getBoundingClientRect().width}))');
 assert.ok(targets.length>0&&targets.every(t=>t.height>=48&&t.width>=48),'Staff targets must be at least 48 CSS px');
 const directory=path.resolve(__dirname,'../.impeccable/review');fs.mkdirSync(directory,{recursive:true});
 await d.evaluate('document.activeElement?.blur();document.querySelector("main>details").open=false;window.scrollTo(0,'+(scroll?'document.body.scrollHeight':'0')+')');await pause(500);
 fs.writeFileSync(path.join(directory,label+'.png'),execFileSync(process.env.LOCALAPPDATA+'/Android/Sdk/platform-tools/adb.exe',['-s',d.serial,'exec-out','screencap','-p']));
}
async function loadMembers(){
 await a.nav('settings');
 const text=await a.text();await a.click(text.includes('Load staff accounts')?'Load staff accounts':'Refresh staff list');await ready(a,'Refresh staff list');
}
async function pickMember(account){
 const id=await a.evaluate('[...document.querySelector("[aria-label=\\"Staff account\\"]").options].find(o=>o.textContent.startsWith('+JSON.stringify(account.name)+'))?.value');
 if(!id)throw Error('Test staff account was not found');await select(a,'Staff account',id);return id;
}
async function saveMember(){await a.click('Save staff account');await ready(a,'Save staff account');}
async function airplane(d,on){
 shell(d.serial,'shell','cmd','connectivity','airplane-mode',on?'enable':'disable');shell(d.serial,'shell','svc','wifi',on?'disable':'enable');shell(d.serial,'shell','svc','data',on?'disable':'enable');
 await d.wait(async()=>!!shell(d.serial,'shell','ip','route')===!on,20000);
}
async function reopen(d,port){
 const serial=d.serial;d.close();shell(serial,'shell','am','force-stop','com.aegisx.cue.dev');shell(serial,'shell','am','start','-n','com.aegisx.cue.dev/.MainActivity');
 const next=await connect(serial,port);await next.wait(async()=>(await next.text()).includes('Device & sync'));return next;
}
async function start(d){await d.nav('tables');await d.click('Start');await d.evaluate('[...document.querySelectorAll("dialog button")].find(b=>b.innerText.startsWith("6 Ball")).click()');await pause(150);await d.click('Start timer');}
async function main(){
 a=await connect('emulator-5554',9223);b=await connect('emulator-5556',9224);
 for(const d of [a,b]){await d.wait(async()=>(await d.text()).includes('Device & sync'));assert.equal((await d.checkpoint()).clubId,accounts.clubId);}
 if(mode==='setup'){
  await a.sync();await b.sync();
  for(const [d,label] of [[a,'staff-signin-a'],[b,'staff-signin-b']]){
   if(!await identity(d)){await capture(d,label);await capture(d,label+'-submit',true);}
  }
  if(!await identity(a)){
   await a.input('Staff username',accounts.owner.username);await a.input('Staff password',accounts.owner.password+'wrong');await a.click('Sign in');
   await a.wait(async()=>(await a.text()).includes('not accepted'));assert.equal(await identity(a),null);
  }
  await login(a,accounts.owner);await loadMembers();
  for(const account of [accounts.manager,accounts.staff]){
   const exists=await a.evaluate('[...document.querySelector("[aria-label=\\"Staff account\\"]").options].some(o=>o.textContent.startsWith('+JSON.stringify(account.name)+'))');
   if(exists)continue;
   await select(a,'Staff account','');await a.input('New staff name',account.name);await a.input('New staff username',account.username);await a.input('New staff password',account.password);await select(a,'Staff role',account.role);await a.click('Create staff account');
   await a.wait(async()=>(await a.text()).includes('Staff account created.'));await ready(a,'Create staff account');
  }
  await capture(a,'staff-owner-settings-a');
  console.log('PASS: wrong-password sign-in denied; Owner signs in and creates Manager/Staff accounts through Android forms.');
 }else if(mode==='roles'){
  await login(a,accounts.owner);await login(b,accounts.manager);await b.nav('settings');
  assert.ok((await b.text()).includes('Table names & rates'));assert.equal(await b.evaluate('!!document.querySelector("[aria-label=\\"Manage staff\\"]")'),false);
  const before=await b.checkpoint(),table=before.state.tables[0],rate=table.rates['10 Ball'];
  await b.input(table.name+' 10 Ball rate',String(rate+1));await b.click('Save changes');await b.sync();
  assert.equal((await b.checkpoint()).state.tables[0].rates['10 Ball'],rate+1);
  await b.input(table.name+' 10 Ball rate',String(rate));await b.click('Save changes');await b.sync();await a.sync();
  assert.equal((await a.checkpoint()).state.tables[0].rates['10 Ball'],rate);
  await capture(b,'staff-manager-settings-b');
  await login(b,accounts.staff);await b.nav('reports');
  assert.equal(await b.evaluate('[...document.querySelectorAll("nav a")].some(e=>e.textContent.includes("Reports")||e.textContent.includes("Settings"))'),false);
  assert.ok((await b.text()).includes('Live tables'));assert.equal(await b.evaluate('!!document.querySelector("[aria-label=\\"Manage staff\\"]")'),false);
  await capture(b,'staff-limited-tables-b');
  console.log('PASS: Manager edits and restores table rates; Staff has Tables/History access and cannot navigate to Reports, Settings or staff management.');
 }else if(mode==='offline'){
  await login(a,accounts.owner);await login(b,accounts.staff);await b.sync();await a.sync();
  const before=await a.checkpoint(),staffId=(await identity(b)).id;assert.equal(before.state.sessions.length,0);assert.equal(before.state.tables[0].ownerDeviceId,(await b.checkpoint()).deviceId);
  await airplane(b,true);await b.wait(async()=>(await b.status()).summary.includes('Offline'));
  await start(b);await b.click('Log early');await b.click('Save to log');assert.equal((await b.checkpoint()).pending.length,2);
  await b.click('Sign out');await b.wait(async()=>!await identity(b));
  assert.equal(await b.evaluate('!!document.querySelector("nav[aria-label=\\"Club navigation\\"]")'),false);
  assert.equal(await b.evaluate('document.querySelectorAll("main pre").length'),0);
  await b.input('Staff username',accounts.owner.username);await b.input('Staff password',accounts.owner.password);await b.click('Sign in');
  await b.wait(async()=>(await b.text()).includes('Connect to the development backend'));
  assert.equal(await identity(b),null);b=await reopen(b,9224);assert.equal((await b.checkpoint()).pending.length,2);assert.equal(await identity(b),null);
  await airplane(b,false);await login(b,accounts.owner);
  await b.wait(async()=>(await b.checkpoint()).pending.length===0,45000);await a.sync();
  const after=await a.checkpoint(),newLog=after.state.logs.find(l=>!before.state.logs.some(old=>old.id===l.id));
  assert.ok(newLog);assert.equal(newLog.loggedBy.id,staffId);assert.equal(newLog.cashAmount,100);
  assert.equal(after.state.logs.reduce((n,l)=>n+l.cashAmount,0),before.state.logs.reduce((n,l)=>n+l.cashAmount,0)+100);
  await a.nav('log');assert.ok((await a.text()).includes('Logged by '+accounts.staff.name));await capture(a,'staff-attributed-history-a');
  console.log('PASS: Staff logs offline; offline sign-out locks the UI; queue survives force-close; Owner sign-in never relabels Staff work; one PKR 100 log uploads once with its original author.');
 }else if(mode==='accounts'){
  await login(a,accounts.owner);await login(b,accounts.staff);await loadMembers();await pickMember(accounts.staff);
  await a.evaluate('document.querySelector("[aria-label=\\"Disable staff account\\"]").click()');await saveMember();await b.sync();
  await b.wait(async()=>!await identity(b));assert.equal((await b.checkpoint()).state.logs.length,(await a.checkpoint()).state.logs.length);
  await b.input('Staff username',accounts.staff.username);await b.input('Staff password',accounts.staff.password);await b.click('Sign in');await b.wait(async()=>(await b.text()).includes('not accepted'));
  await a.evaluate('document.querySelector("[aria-label=\\"Disable staff account\\"]").click()');await saveMember();await login(b,accounts.staff);
  await pickMember(accounts.owner);await select(a,'Staff role','manager');await saveMember();assert.ok((await a.text()).includes('at least one active owner'));assert.equal((await identity(a)).role,'owner');
  await select(a,'Staff role','owner');await capture(a,'staff-last-owner-protection-a');
  console.log('PASS: Owner disables/re-enables Staff; server revocation locks the second emulator and preserves its data; last active Owner cannot be demoted.');
 }else if(mode==='capture'){
  for(const [d,label] of [[a,'staff-signin-a'],[b,'staff-signin-b']]){
   assert.equal((await d.checkpoint()).pending.length,0);
   if(await identity(d)){await d.click('Sign out');await d.wait(async()=>!await identity(d));}
   await capture(d,label);await capture(d,label+'-submit',true);
  }
  await login(a,accounts.owner);await loadMembers();await pickMember(accounts.staff);
  await capture(a,'staff-owner-settings-a');
  await a.evaluate('document.querySelector("[aria-label=\\"Manage staff\\"]").scrollIntoView()');
  await pause(500);
  fs.writeFileSync(path.resolve(__dirname,'../.impeccable/review/staff-owner-accounts-a.png'),execFileSync(process.env.LOCALAPPDATA+'/Android/Sdk/platform-tools/adb.exe',['-s',a.serial,'exec-out','screencap','-p']));
  await login(b,accounts.manager);await b.nav('settings');await capture(b,'staff-manager-settings-b');
  await login(b,accounts.staff);await b.nav('tables');await capture(b,'staff-limited-tables-b');
  await a.nav('log');
  await a.evaluate('(()=>{const e=[...document.querySelectorAll("select")].find(s=>[...s.options].some(o=>o.textContent==="All time"));e.value="All time";e.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await a.wait(async()=>(await a.text()).includes('Logged by '+accounts.staff.name));
  await capture(a,'staff-attributed-history-a');
  for(const d of [a,b]){
   const crash=shell(d.serial,'logcat','-b','crash','-d','-v','brief');
   assert.equal(/com\.aegisx\.cue\.dev|FATAL EXCEPTION/.test(crash),false);
   const exits=shell(d.serial,'shell','dumpsys','activity','exit-info','com.aegisx.cue.dev');
   assert.equal(/reason=(4|5|6)\s/.test(exits),false);
  }
  console.log('PASS: final sign-in, Owner/Manager/Staff screenshots captured on both sizes; crash buffer and app exit history contain no crash/ANR entries.');
 }else if(mode==='verify'){
  await login(a,accounts.owner);await login(b,accounts.staff);await a.sync();await b.sync();assert.deepEqual((await a.checkpoint()).state,(await b.checkpoint()).state);
  console.log(JSON.stringify({owner:(await identity(a)).role,secondDevice:(await identity(b)).role,revision:(await a.checkpoint()).revision,revenue:(await a.checkpoint()).state.logs.reduce((n,l)=>n+l.cashAmount,0),pendingA:(await a.checkpoint()).pending.length,pendingB:(await b.checkpoint()).pending.length}));
 }else throw Error('Unknown phase');
}
main().catch(error=>{console.error('Staff emulator test failed ('+mode+'): '+error.message);process.exitCode=1;}).finally(()=>{a?.close();b?.close();});
