// Isolated DEV fixtures only. Imported harness never prints credentials.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {device,staff,login,event,send,call,admin,db,secret,cleanup}=require('./test-staff-http.cjs');
let step='setup';
async function main(){
 const a=await device(),b=await device(a.clubId),ownerPass=secret(),workerPass=secret(),managerPass=secret();
 assert.equal((await admin('/api/device-sync/admin/staff',{clubId:a.clubId,username:'owner',name:'Test owner',password:ownerPass,expectedRevision:0})).status,201);
 const owner=await login(a,'owner',ownerPass);
 const workerUser=await staff(a,{action:'create',username:'worker',name:'Test worker',role:'staff',password:workerPass},owner);
 const managerUser=await staff(a,{action:'create',username:'manager',name:'Test manager',role:'manager',password:managerPass},owner);
 assert.equal(workerUser.status,201);assert.equal(managerUser.status,201);
 const worker=await login(b,'worker',workerPass),manager=await login(a,'manager',managerPass);
 const table={id:randomUUID(),name:'Feature test table',ownerDeviceId:a.id,rates:{'6 Ball':100,'10 Ball':140,'Full Frame':250,Century:450}},durations={'6 Ball':420,'10 Ball':600,'Full Frame':1200,Century:1800};
 assert.equal((await send(a,owner,event(a,0,owner,{kind:'settings',tables:[table],durations}))).status,200);
 assert.equal((await send(a,owner,event(a,1,owner,{kind:'handover',tableId:table.id,nextDeviceId:b.id}))).status,200);
 step='ledger payments';
 const sessionId=randomUUID(),logId=randomUUID();
 assert.equal((await send(b,worker,event(b,2,worker,{kind:'start',tableId:table.id,sessionId,gameType:'6 Ball'}))).status,200);
 assert.equal((await send(b,worker,event(b,3,worker,{kind:'log',sessionId,logId,gamesCount:2,paidAmount:50}))).status,200);
 const finance=(d,s,revision,action,value,reason='Reviewed adjustment')=>event(d,revision,s,{kind:'finance',logId,entryId:randomUUID(),action,...(action==='correct'?{gamesCount:value}:{amount:value}),reason});
 assert.equal((await send(b,worker,finance(b,worker,4,'discount',20))).status,403);
 assert.equal((await send(b,worker,finance(b,worker,4,'collect',30))).status,200);
 assert.equal((await send(a,manager,finance(a,manager,5,'discount',20))).status,200);
 assert.equal((await send(a,manager,finance(a,manager,6,'refund',80))).status,200);
 assert.equal((await send(a,manager,finance(a,manager,7,'correct',1))).status,200);
 assert.equal((await send(b,worker,finance(b,worker,8,'collect',81))).status,400);
 const payment=finance(b,worker,8,'collect',80);assert.equal((await send(b,worker,payment)).status,200);assert.equal((await send(b,worker,payment)).status,200);
 let response=await send(a,owner);assert.equal(response.data.revision,9);assert.equal(response.data.state.logs[0].cashAmount,200);assert.equal(response.data.state.logs[0].initialPaid,50);assert.equal(response.data.state.ledger.length,5);
 step='owner-reviewed immutable retry';
 const retry=event(b,4,worker,{kind:'start',tableId:table.id,sessionId:randomUUID(),gameType:'6 Ball',rate:100,duration:420});retry.offline=true;
 assert.equal((await send(b,worker,retry)).status,409);
 const reviewer=await login(b,'owner',ownerPass),managerB=await login(b,'manager',managerPass);
 const reviewed=async(token,revision)=>call(b,'/api/device-sync',{protocol:3,events:[retry],reviewRevision:revision},worker,'POST').then(r=>r);
 // Separate original staff and reviewing Owner headers, same registered device.
 async function retryCall(s,revision){
  const storage=require('./sync-dev-storage.cjs'); // device token stays inside the harness.
  const r=await fetch('http://127.0.0.1:3101/api/device-sync',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+b.token,'X-Cue-Staff-Token':worker.token,'X-Cue-Review-Token':s.token},body:JSON.stringify({protocol:3,deviceId:b.id,events:[retry],reviewRevision:revision})});
  return {status:r.status,data:await r.json()};
 }
 assert.equal((await retryCall(managerB,9)).status,403);assert.equal((await retryCall(reviewer,8)).status,409);
 const original=JSON.stringify(retry);assert.equal((await retryCall(reviewer,9)).status,200);assert.equal((await retryCall(reviewer,9)).status,200);assert.equal(JSON.stringify(retry),original);
 response=await send(b,worker);assert.equal(response.data.revision,10);assert.equal(response.data.state.sessions[0].startedBy.id,worker.session.user.id);
 const inspected=await call(b,'/api/device-sync',{protocol:3,events:[],inspectEvents:[retry]},reviewer);assert.deepEqual(inspected.data.applied,[retry.id]);
 assert.equal((await call(b,'/api/device-sync',{protocol:3,events:[],inspectEvents:[retry]},worker)).status,403);
 assert.equal((await send(b,worker,event(b,10,worker,{kind:'stop',sessionId:retry.operation.sessionId}))).status,200);
 step='session controls and password recovery';
 assert.equal((await staff(b,{action:'sessions',staffId:owner.session.user.id},worker)).status,403);
 assert.equal((await staff(b,{action:'revoke-session',sessionId:reviewer.session.id},worker)).status,403);
 const own=await staff(b,{action:'sessions'},worker);assert.ok(own.data.sessions.some(s=>s.id===worker.session.id));assert.ok(!JSON.stringify(own.data).includes(worker.token));
 assert.equal((await staff(a,{action:'revoke-session',sessionId:worker.session.id},owner)).status,200);assert.equal((await send(b,worker)).status,401);
 const renewed=await login(b,'worker',workerPass),newWorkerPass=secret();
 assert.equal((await staff(b,{action:'change-password',currentPassword:secret(),password:newWorkerPass},renewed)).status,401);
 assert.equal((await staff(b,{action:'change-password',currentPassword:workerPass,password:newWorkerPass},renewed)).status,200);
 assert.equal((await send(b,renewed)).status,401);assert.equal((await staff(b,{action:'login',username:'worker',password:workerPass})).status,401);
 const changed=await login(b,'worker',newWorkerPass);assert.equal((await staff(b,{action:'audit'},changed)).status,403);
 const newOwnerPass=secret(),recovery={action:'recover-owner',clubId:a.clubId,username:'owner',password:newOwnerPass,expectedRevision:11,reason:'Verified development owner recovery'};
 assert.equal((await admin('/api/device-sync/admin/staff',recovery,false)).status,401);
 assert.equal((await admin('/api/device-sync/admin/staff',{...recovery,expectedRevision:10})).status,409);
 assert.equal((await admin('/api/device-sync/admin/staff',recovery)).status,200);
 assert.equal((await send(a,owner)).status,401);assert.equal((await send(b,reviewer)).status,401);
 assert.equal((await staff(a,{action:'login',username:'owner',password:ownerPass})).status,401);
 const recovered=await login(a,'owner',newOwnerPass);
 step='audit privacy and pagination';
 let audit=(await staff(a,{action:'audit'},recovered)).data.audit;
 for(const action of ['staff.created','session.revoked','password.changed','owner.recovered','conflict.retried'])assert.ok(audit.some(e=>e.action===action),action);
 const serialized=JSON.stringify(audit);for(const value of [ownerPass,newOwnerPass,workerPass,newWorkerPass,recovered.token])assert.equal(serialized.includes(value),false);assert.equal(/passwordHash|tokenHash/.test(serialized),false);
 await db.deviceSyncAccessAudit.createMany({data:Array.from({length:55},()=>({id:randomUUID(),clubId:a.clubId,action:'test.pagination',details:{fixture:true}}))});
 const first=(await staff(a,{action:'audit'},recovered)).data,second=(await staff(a,{action:'audit',beforeId:first.audit.at(-1).id},recovered)).data;
 assert.equal(first.audit.length,50);assert.equal(first.hasMore,true);assert.ok(second.audit.length>0);assert.equal(first.audit.some(e=>second.audit.some(x=>x.id===e.id)),false);
 console.log('PASS: partial/unpaid cash ledger, Manager-only adjustments, duplicate protection, immutable Owner-reviewed retries, role/session isolation, password changes, administrator recovery, sanitized audit and stable pagination.');
}
main().catch(e=>{console.error('Feature HTTP test failed at '+step+': '+(e.code==='ERR_ASSERTION'?e.message:e.name));process.exitCode=1;}).finally(cleanup);
