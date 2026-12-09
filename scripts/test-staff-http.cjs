// Real HTTP + isolated DEV PostgreSQL authorization tests. Never prints passwords or session tokens.
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const storage=require('./sync-dev-storage.cjs');
const {PrismaClient}=require('../src/generated/client');
const config=storage.configuration(),connection=new URL('postgresql://127.0.0.1:35439/cue_sync_dev');
connection.username='cue_dev';connection.password=config.password;const url=connection.toString();
const db=new PrismaClient({datasources:{db:{url}}}),base='http://127.0.0.1:3101';
const clubs=[],devices=[];let step='start';
const secret=()=>randomBytes(24).toString('base64url');
async function admin(path,body,authorized=true){
 const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(authorized?{Authorization:'Bearer '+config.admin}:{Cookie:'cuecloud-mock-session=true'})},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
 return {status:r.status,data:await r.json()};
}
async function device(clubId){
 const id=randomUUID(),r=await admin('/api/device-sync/admin',clubId?{deviceId:id,clubId}:{deviceId:id,clubName:'Staff HTTP test '+randomUUID()});
 assert.equal(r.status,201);if(!clubId)clubs.push(r.data.clubId);const value={id,clubId:r.data.clubId,token:r.data.token};devices.push(value);return value;
}
async function call(d,path,body,session,method='POST'){
 const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+d.token,'X-Cue-Device-Id':d.id,...(session?{'X-Cue-Staff-Token':session.token}:{})},body:method==='POST'?JSON.stringify({...body,deviceId:d.id}):undefined,signal:AbortSignal.timeout(30000)});
 return {status:r.status,data:await r.json()};
}
const staff=(d,body,s)=>call(d,'/api/device-sync/staff',body,s);
const login=async(d,user,password)=>{const r=await staff(d,{action:'login',username:user,password});assert.equal(r.status,200);return r.data;};
const event=(d,revision,s,operation)=>({id:randomUUID(),deviceId:d.id,baseRevision:revision,occurredAt:new Date().toISOString(),offline:false,operation,...(s?{actor:{id:s.session.user.id,name:'untrusted supplied name',sessionId:s.session.id}}:{})});
const send=(d,s,e,extra={})=>call(d,'/api/device-sync',{protocol:3,events:e?[e]:[],...extra},s);
async function main(){
 const a=await device(),b=await device(a.clubId),c=await device(),ownerPass=secret(),otherPass=secret(),managerPass=secret(),staffPass=secret();
 step='initial owner and anonymous policy';
 assert.equal((await admin('/api/device-sync/admin/staff',{clubId:a.clubId,username:'owner',name:'Test owner',password:ownerPass,expectedRevision:0},false)).status,401);
 assert.equal((await admin('/api/device-sync/admin/staff',{clubId:a.clubId,username:'owner',name:'Test owner',password:ownerPass,expectedRevision:0})).status,201);
 assert.equal((await admin('/api/device-sync/admin/staff',{clubId:a.clubId,username:'owner2',name:'Another owner',password:secret(),expectedRevision:0})).status,409);
 assert.equal((await admin('/api/device-sync/admin/staff',{clubId:c.clubId,username:'owner',name:'Other owner',password:otherPass,expectedRevision:0})).status,201);
 assert.equal((await call(a,'/api/device-sync',{events:[]})).status,426);
 let response=await send(a);assert.equal(response.status,200);assert.equal(response.data.state,null);assert.equal(response.data.staffRequired,true);
 const durations={'6 Ball':420,'10 Ball':600,'Full Frame':1200,Century:1800};
 assert.equal((await send(a,null,event(a,0,null,{kind:'settings',tables:[],durations}))).status,401);
 assert.equal((await staff(a,{action:'login',username:'owner',password:secret()})).status,401);
 assert.equal((await staff(a,{action:'login',username:'unknown',password:secret()})).status,401);
 const owner=await login(a,'owner',ownerPass),otherOwner=await login(c,'owner',otherPass);
 assert.equal((await send(b,owner)).status,401);assert.equal((await send(a,otherOwner)).status,401);
 step='staff creation and role limits';
 const managerUser=await staff(a,{action:'create',username:'manager',name:'Test manager',role:'manager',password:managerPass},owner);
 const staffUser=await staff(a,{action:'create',username:'staff',name:'Test staff',role:'staff',password:staffPass},owner);
 assert.equal(managerUser.status,201);assert.equal(staffUser.status,201);
 const manager=await login(b,'manager',managerPass),worker=await login(a,'staff',staffPass);
 for(const [d,s] of [[a,worker],[b,manager]])assert.equal((await staff(d,{action:'create',username:'forged',name:'Forged user',role:'owner',password:secret()},s)).status,403);
 const roster=await call(b,'/api/device-sync/staff',null,manager,'GET');assert.equal(roster.status,200);assert.deepEqual(roster.data.staff,[]);
 const table={id:randomUUID(),name:'Auth test table',ownerDeviceId:b.id,rates:{'6 Ball':100,'10 Ball':140,'Full Frame':250,Century:450}};
 const settings=event(b,0,manager,{kind:'settings',tables:[table],durations});
 assert.equal((await send(b,manager,settings)).status,200);
 const deniedSettings=event(a,1,worker,{kind:'settings',tables:[table],durations});deniedSettings.actor.role='owner';
 assert.equal((await send(a,worker,deniedSettings)).status,403);
 step='actor binding and idempotent money';
 const start=event(a,1,worker,{kind:'start',tableId:table.id,sessionId:randomUUID(),gameType:'6 Ball'});
 const forged=structuredClone(start);forged.actor.id=owner.session.user.id;
 assert.equal((await send(a,worker,forged)).status,403);
 const wrongSession=structuredClone(start);wrongSession.actor.sessionId=owner.session.id;
 assert.equal((await send(a,worker,wrongSession)).status,403);
 response=await send(a,worker,start);assert.equal(response.status,200);
 assert.equal(response.data.state.sessions[0].startedBy.id,worker.session.user.id);assert.equal(response.data.state.sessions[0].startedBy.name,'Test staff');
 const log=event(a,2,worker,{kind:'log',sessionId:start.operation.sessionId,logId:randomUUID(),gamesCount:2});
 assert.equal((await send(a,worker,log)).status,200);assert.equal((await send(a,worker,log)).status,200);
 response=await send(a,worker);assert.equal(response.data.revision,3);assert.equal(response.data.state.logs.length,1);assert.equal(response.data.state.logs[0].cashAmount,200);assert.equal(response.data.state.logs[0].loggedBy.id,worker.session.user.id);
 const changed=structuredClone(log);changed.operation.gamesCount=3;assert.equal((await send(a,worker,changed)).status,400);
 const receipt=await db.deviceSyncReceipt.findUnique({where:{clubId_eventId:{clubId:a.clubId,eventId:log.id}}});
 assert.equal(receipt.actorId,worker.session.user.id);assert.equal(receipt.staffSessionId,worker.session.id);
 const deniedHandover=event(a,3,worker,{kind:'handover',tableId:table.id,nextDeviceId:a.id});assert.equal((await send(a,worker,deniedHandover)).status,403);
 const handover=event(b,3,manager,{kind:'handover',tableId:table.id,nextDeviceId:a.id});assert.equal((await send(b,manager,handover)).status,200);
 step='tenant boundaries and last owner';
 assert.equal((await staff(a,{action:'update',staffId:otherOwner.session.user.id,disabled:true},owner)).status,404);
 assert.equal((await staff(a,{action:'update',staffId:owner.session.user.id,role:'manager'},owner)).status,409);
 assert.equal((await staff(a,{action:'update',staffId:owner.session.user.id,disabled:true},owner)).status,409);
 step='expired and renewed actor';
 await db.deviceSyncStaffSession.update({where:{id:worker.session.id},data:{expiresAt:new Date(Date.now()-1000)}});
 const offlineStart=event(a,4,worker,{kind:'start',tableId:table.id,sessionId:randomUUID(),gameType:'6 Ball'});offlineStart.offline=true;
 assert.equal((await send(a,worker,offlineStart)).status,401);
 const renewed=await login(a,'staff',staffPass);
 assert.equal((await send(a,owner,offlineStart)).status,403);
 assert.equal((await send(a,renewed,offlineStart)).status,200);
 assert.equal((await send(a,renewed,event(a,5,renewed,{kind:'stop',sessionId:offlineStart.operation.sessionId}))).status,200);
 step='revocation, reset and demotion';
 assert.equal((await staff(a,{action:'update',staffId:worker.session.user.id,disabled:true},owner)).status,200);
 assert.equal((await send(a,renewed)).status,401);
 assert.equal((await staff(a,{action:'login',username:'staff',password:staffPass})).status,401);
 assert.equal((await staff(a,{action:'update',staffId:worker.session.user.id,disabled:false},owner)).status,200);
 const newPass=secret();assert.equal((await staff(a,{action:'update',staffId:worker.session.user.id,password:newPass},owner)).status,200);
 assert.equal((await staff(a,{action:'login',username:'staff',password:staffPass})).status,401);
 await login(a,'staff',newPass);
 const queuedSettings=event(b,6,manager,{kind:'settings',tables:[{...table,ownerDeviceId:a.id}],durations});
 assert.equal((await staff(a,{action:'update',staffId:manager.session.user.id,role:'staff'},owner)).status,200);
 assert.equal((await send(b,manager,queuedSettings)).status,401);
 const demoted=await login(b,'manager',managerPass);assert.equal(demoted.session.user.role,'staff');
 assert.equal((await send(b,demoted,queuedSettings)).status,403);
 step='persistent login throttle';
 for(let i=0;i<8;i++)assert.equal((await staff(c,{action:'login',username:'owner',password:secret()})).status,401);
 assert.equal((await staff(c,{action:'login',username:'owner',password:otherPass})).status,429);
 const locked=await db.deviceSyncDevice.findUnique({where:{id:c.id}});assert.equal(locked.loginFailures,8);assert.ok(locked.loginLockedUntil.getTime()>Date.now());
 await db.deviceSyncDevice.update({where:{id:c.id},data:{loginLockedUntil:new Date(Date.now()-1000)}});
 await login(c,'owner',otherPass);
 console.log('PASS: real HTTP staff sign-in; role enforcement; Manager settings; actor audit; duplicate money protection; cross-device/club denial; expiry/renewal; disable/reset/demotion; last-owner protection; persistent login throttling.');
}
async function cleanup(){
 if(clubs.length)await db.$transaction([
  db.deviceSyncStaffSession.deleteMany({where:{deviceId:{in:devices.map(d=>d.id)}}}),
  db.deviceSyncStaff.deleteMany({where:{clubId:{in:clubs}}}),
  db.deviceSyncReceipt.deleteMany({where:{clubId:{in:clubs}}}),
  db.deviceSyncDevice.deleteMany({where:{clubId:{in:clubs}}}),
  db.deviceSyncClub.deleteMany({where:{id:{in:clubs}}})
 ]);
 await db.$disconnect();
}
module.exports={device,staff,login,event,send,call,admin,db,secret,cleanup};
if(require.main===module)main().catch(error=>{console.error('Staff HTTP test failed at '+step+': '+(error.code==='ERR_ASSERTION'?error.message:error.name));process.exitCode=1;}).finally(cleanup);
