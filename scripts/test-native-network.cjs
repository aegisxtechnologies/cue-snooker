const assert=require('node:assert/strict');
const {connect,pause,shell}=require('./emulator-ui.cjs');
let a,b;
async function airplane(d,on){
 shell(d.serial,'shell','cmd','connectivity','airplane-mode',on?'enable':'disable');
 shell(d.serial,'shell','svc','wifi',on?'disable':'enable');
 shell(d.serial,'shell','svc','data',on?'disable':'enable');
 await d.wait(async()=>!!shell(d.serial,'shell','ip','route')===!on,20000);
}
async function start(d){
 await d.nav('tables');await d.click('Start');
 await d.evaluate('[...document.querySelectorAll("dialog button")].find(b=>b.innerText.startsWith("6 Ball")).click()');await pause(150);await d.click('Start timer');
}
async function reopen(d,port){
 const serial=d.serial;d.close();shell(serial,'shell','am','force-stop','com.aegisx.cue.dev');shell(serial,'shell','am','start','-n','com.aegisx.cue.dev/.MainActivity');await pause(2500);
 const result=await connect(serial,port);try{await result.wait(async()=>(await result.text()).includes('Device & sync'));return result;}catch(error){result.close();throw error;}
}
async function main(){
 a=await connect('emulator-5554',9223);b=await connect('emulator-5556',9224);
 if(process.argv[2]==='verify-online'){
  for(const d of [a,b])await d.wait(async()=>{await d.sync();return (await d.status()).summary.includes('Connected');},45000);
  const ca=await a.checkpoint(),cb=await b.checkpoint();assert.deepEqual(ca.state,cb.state);assert.equal(ca.pending.length,0);assert.equal(cb.pending.length,0);
  console.log(JSON.stringify({bothConnected:true,revision:ca.revision,tables:ca.state.tables.length,active:ca.state.sessions.length,logs:ca.state.logs.length,revenue:ca.state.logs.reduce((n,l)=>n+l.cashAmount,0),pending:0}));return;
 }
 // Start from confirmed online devices even after an interrupted test.
 for(const d of [a,b]){
  await airplane(d,false);
  await d.wait(async()=>{await d.sync();return (await d.status()).summary.includes('Connected');},45000);
 }
 if((await b.checkpoint()).state.sessions.length){
  await b.nav('tables');await b.stop((await b.text()).includes('Stop without logging')?'Stop without logging':'Stop');await b.sync();await a.sync();
 }
 const before=await b.checkpoint();
 assert.equal(before.state.tables[0].ownerDeviceId,before.deviceId);assert.equal(before.state.sessions.length,0);
 const at=Date.now();await airplane(a,true);
 await a.wait(async()=>(await a.status()).summary.includes('Offline'),5000);
 const native=await a.evaluate('Capacitor.Plugins.Network.getStatus()');
 assert.equal(native.connected,false);assert.equal(native.connectionType,'none');
 console.log(JSON.stringify({nativeOffline:true,notificationMs:Date.now()-at,browserOnline:await a.evaluate('navigator.onLine'),manualSyncBeforeCheck:false}));
 await start(a);assert.equal((await a.checkpoint()).pending.length,0);assert.equal((await a.checkpoint()).state.sessions.length,0);
 assert.ok(a.dialogs.includes('Error starting session.'));await a.click('Cancel');
 console.log('PASS: native loss notification changes UI without Sync now; non-owner start rejected with no new outbox entry.');
 a=await reopen(a,9223);
 await airplane(b,true);await b.wait(async()=>(await b.status()).summary.includes('Offline'),5000);
 await start(b);const started=await b.checkpoint();assert.equal(started.pending.length,1);
 b=await reopen(b,9224);await b.nav('tables');let restored=await b.checkpoint();
 assert.equal(restored.state.sessions[0].id,started.state.sessions[0].id);assert.equal(restored.pending.length,1);
 await b.stop();await b.wait(async()=>(await b.checkpoint()).pending.length===2);
 const reconnect=Date.now();await airplane(a,false);await airplane(b,false);
 for(const d of [a,b])await d.wait(async()=>{const c=await d.checkpoint();return (await d.status()).summary.includes('Connected')&&c.pending.length===0;},45000);
 await a.wait(async()=>JSON.stringify((await a.checkpoint()).state)===JSON.stringify((await b.checkpoint()).state),45000);
 restored=await b.checkpoint();assert.equal(restored.state.sessions.length,0);assert.equal(restored.state.logs.length,before.state.logs.length);
 assert.equal(restored.state.logs.reduce((n,l)=>n+l.cashAmount,0),before.state.logs.reduce((n,l)=>n+l.cashAmount,0));
 console.log(JSON.stringify({automaticReconnectMs:Date.now()-reconnect,revision:restored.revision,revenue:restored.state.logs.reduce((n,l)=>n+l.cashAmount,0),pending:restored.pending.length}));
 console.log('PASS: owner keeps offline operations across force-stop; native reconnect automatically uploads and converges without manual Sync now.');
}
main().catch(e=>{console.error('Native network test failed: '+e.message);process.exitCode=1;}).finally(()=>{a?.close();b?.close();});
