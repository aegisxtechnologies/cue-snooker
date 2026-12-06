import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DurableClubRepository } from '../apps/mobile/src/durable-club';
import { applyEvent,emptyState,type State,type Event } from '../src/core/club-sync';
import { mayPerform,mayConfigureClub,mayManageStaff,mayViewReports,type StaffRole,type StaffGrant } from '../src/core/staff-access';
const {DatabaseSync}=createRequire(import.meta.url)('node:sqlite');
function fixture(){
 const directory=mkdtempSync(join(tmpdir(),'cue-staff-')),raw=new DatabaseSync(join(directory,'club.sqlite'));
 const db={execute:async(s:string)=>raw.exec(s),run:async(s:string,v:unknown[]=[])=>raw.prepare(s).run(...v),query:async(s:string,v:unknown[]=[])=>({values:raw.prepare(s).all(...v)})};
 return {db,close(){raw.close();rmSync(directory,{recursive:true,force:true});}};
}
async function setup(){
 const f=fixture();let state:State=emptyState(),revision=0,clubId='club-staff',metadataOnly=false,online=true;
 const sessions=new Map<string,StaffGrant>(),sent:{event:Event;staffId:string;legacy:boolean}[]=[];
 const transport:typeof fetch=async(url,init)=>{
  if(!online)throw Error('Offline');
  const body=init?.body?JSON.parse(String(init.body)):{},headers=new Headers(init?.headers);
  if(String(url).endsWith('/staff')){
   if(body.action==='login'){
    const role=body.username as StaffRole,grant:StaffGrant={id:crypto.randomUUID(),expiresAt:new Date(Date.now()+12*3600000).toISOString(),user:{id:role+'-id',username:role,name:role+' person',role}};
    const token='private-'+crypto.randomUUID();sessions.set(token,grant);return Response.json({session:grant,token});
   }
   return Response.json({});
  }
  const staff=sessions.get(headers.get('X-Cue-Staff-Token')||'');
  const acknowledged:string[]=[];
  for(const event of body.events as Event[]){
   assert.ok(staff);sent.push({event:structuredClone(event),staffId:staff.user.id,legacy:body.approveLegacy});
   state=applyEvent(state,{...event,actor:{id:staff.user.id,name:staff.user.name,sessionId:staff.id}},event.deviceId);
   revision++;acknowledged.push(event.id);
  }
  return Response.json({clubId,revision,state:metadataOnly||!staff?null:state,acknowledged,staffRequired:true,staffSession:staff??null});
 };
 const repo=await new DurableClubRepository(f.db,transport).open();
 state.tables=[{id:'table-1',name:'Table 1',ownerDeviceId:repo.status().deviceId,rates:{'6 Ball':100,'10 Ball':140,'Full Frame':250,Century:450}}];
 await repo.pair('https://dev.example','device-only');
 return {f,repo,transport,sent,get state(){return state;},set online(value:boolean){online=value;repo.setNetworkAvailable(value);},otherClub(){clubId='another-club';metadataOnly=true;}};
}
test('Managers configure rates; only Owners manage staff; Staff cannot use configuration or reports',()=>{
 for(const role of ['owner','manager'] as StaffRole[]){
  assert.equal(mayConfigureClub(role),true);assert.equal(mayViewReports(role),true);
  assert.equal(mayPerform(role,{kind:'settings',tables:[],durations:{}}),true);
 }
 assert.equal(mayManageStaff('owner'),true);assert.equal(mayManageStaff('manager'),false);assert.equal(mayManageStaff('staff'),false);
 assert.equal(mayConfigureClub('staff'),false);assert.equal(mayViewReports('staff'),false);
 assert.equal(mayPerform('staff',{kind:'settings',tables:[],durations:{}}),false);
 assert.equal(mayPerform('staff',{kind:'start',tableId:'t',sessionId:'s',gameType:'6 Ball'}),true);
});
test('paired staff policy locks writes, persists a session, and enforces Staff versus Manager configuration',async()=>{
 const x=await setup();try{
  await assert.rejects(x.repo.start('table-1','6 Ball'),/Sign in/);
  await x.repo.signIn('staff','not-stored-password');
  await assert.rejects(x.repo.saveSettings(x.repo.read().tables,x.repo.read().durations),/role/);
  await x.repo.signOut();await x.repo.signIn('manager','not-stored-password');
  await x.repo.saveSettings(x.repo.read().tables,x.repo.read().durations);
  assert.equal(x.repo.status().pending,1);
  const reopened=await new DurableClubRepository(x.f.db,x.transport).open();
  assert.equal(reopened.status().currentStaff?.role,'manager');assert.equal(reopened.status().pending,1);
  assert.ok(!JSON.stringify(reopened.status()).includes('private-'));assert.ok(!JSON.stringify(reopened.archives()).includes('private-'));
 }finally{x.f.close();}
});
test('switching users never relabels queued work; sign-out locks new writes but preserves original upload credentials',async()=>{
 const x=await setup();try{
  await x.repo.signIn('staff','not-stored-password');x.online=false;
  await x.repo.start('table-1','6 Ball');await x.repo.signOut();
  await assert.rejects(x.repo.stop(x.repo.read().sessions[0].id),/Sign in/);
  assert.equal(x.repo.status().pending,1);x.online=true;await x.repo.signIn('owner','not-stored-password');
  assert.equal(x.sent[0].staffId,'staff-id');assert.equal(x.sent[0].event.actor?.id,'staff-id');
  assert.equal(x.repo.read().sessions[0].startedBy?.id,'staff-id');assert.equal(x.repo.status().currentStaff?.id,'owner-id');
  assert.equal(x.repo.status().pending,0);
 }finally{x.f.close();}
});
test('unsigned pre-sign-in changes require explicit owner approval without changing their event IDs',async()=>{
 const f=fixture();let state=emptyState(),revision=0,uploaded=0;const ownerId='initial-owner',sessionId=crypto.randomUUID();
 const transport:typeof fetch=async(url,init)=>{
  const body=JSON.parse(String(init?.body));
  if(String(url).endsWith('/staff'))return Response.json({token:'private-owner-token',session:{id:sessionId,user:{id:ownerId,name:'Owner',username:'owner',role:'owner'},expiresAt:new Date(Date.now()+3600000).toISOString()}});
  const acknowledged:string[]=[];
  for(const e of body.events as Event[]){
   assert.equal(body.approveLegacy,true);assert.equal(e.actor,undefined);uploaded++;
   state=applyEvent(state,{...e,actor:{id:ownerId,name:'Owner',sessionId}},e.deviceId);revision++;acknowledged.push(e.id);
  }
  return Response.json({clubId:'configured-club',revision,staffRequired:true,state:uploaded?state:null,acknowledged});
 };
 try {
  const repo=await new DurableClubRepository(f.db,transport).open();
  await repo.saveSettings([{id:'legacy-table',name:'Saved table',rates:{'6 Ball':100,'10 Ball':140,'Full Frame':250,Century:450}}],repo.read().durations);
  await repo.pair('https://dev.example','device-only');const original=repo.pendingLegacyChanges();
  assert.deepEqual(original,[]);
  await repo.signIn('owner','not-stored-password');
  assert.equal(uploaded,0);assert.equal(repo.status().pending,1);
  const id=repo.pendingLegacyChanges()[0].id;
  await repo.approveLegacyChanges();assert.equal(uploaded,1);assert.equal(repo.status().pending,0);
  assert.equal(repo.read().tables[0].name,'Saved table');
  const stored=JSON.parse(String((await f.db.query('SELECT value FROM cue_checkpoint WHERE id=1')).values[0].value));
  assert.equal(stored.archives[0].pending[0].id,id);
 }finally{f.close();}
});
test('expired cached sessions cannot authorize offline writes',async()=>{
 const x=await setup(),now=Date.now;try{
  await x.repo.signIn('owner','not-stored-password');x.online=false;
  Date.now=()=>now()+13*3600000;
  await assert.rejects(x.repo.start('table-1','6 Ball'),/Sign in/);assert.equal(x.repo.status().pending,0);
 }finally{Date.now=now;x.f.close();}
});
test('pairing to another protected club archives data and clears old staff credentials instead of importing it',async()=>{
 const x=await setup();try{
  await x.repo.signIn('owner','not-stored-password');assert.equal(x.repo.read().tables.length,1);
  x.otherClub();await x.repo.pair('https://other-dev.example','another-device-token');
  assert.equal(x.repo.status().currentStaff,null);assert.equal(x.repo.read().tables.length,0);
  assert.deepEqual(x.repo.archives(),[]);
  const stored=JSON.parse(String((await x.f.db.query('SELECT value FROM cue_checkpoint WHERE id=1')).values[0].value));
  assert.equal(stored.archives.at(-1).state.tables.length,1);assert.equal(stored.archives.at(-1).clubId,'club-staff');
  assert.deepEqual(stored.staff.sessions,{});assert.ok(!JSON.stringify(stored.archives).includes('private-'));
 }finally{x.f.close();}
});
