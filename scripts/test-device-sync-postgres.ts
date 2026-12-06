import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { POST, OPTIONS } from '../src/app/api/device-sync/route';
import { POST as register, DELETE as revoke, GET as adminGet } from '../src/app/api/device-sync/admin/route';
import { prisma } from '../src/lib/prisma';
import { stats, type State, type Event } from '../src/core/club-sync';

async function main() {
 const url=new URL(process.env.DATABASE_URL || '');
 assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && ['35439','55439'].includes(url.port) && url.pathname==='/cue_sync_dev','Integration test only permits the isolated localhost DEV database');
 process.env.CUE_SYNC_ADMIN_TOKEN=randomBytes(32).toString('base64url');
 const adminHeaders={Authorization:'Bearer '+process.env.CUE_SYNC_ADMIN_TOKEN,'Content-Type':'application/json'};
 const a=randomUUID(),b=randomUUID();
 let clubId='';
 try {
   assert.equal((await adminGet(new Request('https://dev.invalid/api/device-sync/admin'))).status,401);
   const enrollment=await register(new Request('https://dev.invalid/api/device-sync/admin',{method:'POST',headers:adminHeaders,body:JSON.stringify({deviceId:a,clubName:'Integration test club'})}));
   assert.equal(enrollment.status,201);
   const first=await enrollment.json();clubId=first.clubId;
   const other=await register(new Request('https://dev.invalid/api/device-sync/admin',{method:'POST',headers:adminHeaders,body:JSON.stringify({deviceId:b,clubId})}));
   assert.equal(other.status,201);const second=await other.json();
   const send=(id:string,token:string,event?:Event)=>POST(new Request('https://dev.invalid/api/device-sync',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({deviceId:id,events:event?[event]:[]})}));
   assert.equal((await send(b,first.token)).status,401);
   const event=(id:string,revision:number,operation:Event['operation']):Event=>({id:randomUUID(),deviceId:id,baseRevision:revision,occurredAt:new Date().toISOString(),offline:false,operation});
   const seed=event(a,0,{kind:'settings',tables:[{id:randomUUID(),name:'Test table',ownerDeviceId:a,rates:{'6 Ball':100,'10 Ball':140,'Full Frame':250,Century:450}}],durations:{'6 Ball':420,'10 Ball':600,'Full Frame':1200,Century:1800}});
   assert.equal((await send(a,first.token,seed)).status,200);
   const tableId=seed.operation.kind==='settings'?seed.operation.tables[0].id:'';
   const startA=event(a,1,{kind:'start',tableId,sessionId:randomUUID(),gameType:'6 Ball'});
   const startB=event(b,1,{kind:'start',tableId,sessionId:randomUUID(),gameType:'6 Ball'});
   const starts=await Promise.all([send(a,first.token,startA),send(b,second.token,startB)]);
   assert.deepEqual(starts.map(r=>r.status).sort(),[200,409]);
   const winner=starts[0].status===200?{id:a,token:first.token,event:startA}:{id:b,token:second.token,event:startB};
   const state=(await (await send(a,first.token)).json()).state as State;
   assert.equal(state.sessions.length,1);
   const log=event(winner.id,2,{kind:'log',sessionId:state.sessions[0].id,logId:randomUUID(),gamesCount:2});
   const retries=await Promise.all([send(winner.id,winner.token,log),send(winner.id,winner.token,log)]);
   assert.deepEqual(retries.map(r=>r.status),[200,200]);
   const canonical=await (await send(a,first.token)).json();
   assert.equal(canonical.revision,3);assert.equal(stats(canonical.state).revenue,200);assert.equal(canonical.state.logs.length,1);
   const tampered=structuredClone(log);
   if(tampered.operation.kind==='log')tampered.operation.gamesCount=3;
   assert.equal((await send(winner.id,winner.token,tampered)).status,400);
   assert.equal((await OPTIONS()).headers.get('Access-Control-Allow-Origin'),'https://localhost');
   const report=await (await adminGet(new Request('https://dev.invalid/api/device-sync/admin',{headers:adminHeaders}))).json();
   const club=report.find((c:{id:string})=>c.id===clubId);
   assert.equal(club.devices.filter((d:{online:boolean})=>d.online).length,2);
   assert.ok(!JSON.stringify(club).includes(first.token));
   assert.equal((await revoke(new Request('https://dev.invalid/api/device-sync/admin',{method:'DELETE',headers:adminHeaders,body:JSON.stringify({deviceId:b})}))).status,200);
   assert.equal((await send(b,second.token)).status,401);
   console.log('PostgreSQL integration passed: enrollment, auth isolation, concurrent start, idempotent logging, tamper rejection, presence, CORS headers, token redaction, revocation.');
 } finally {
   if(clubId)await prisma.$transaction([prisma.deviceSyncReceipt.deleteMany({where:{clubId}}),prisma.deviceSyncDevice.deleteMany({where:{clubId}}),prisma.deviceSyncClub.delete({where:{id:clubId}})]);
   await prisma.$disconnect();
 }
}
main().catch((error:unknown)=>{console.error('PostgreSQL integration failed:', error instanceof Error && error.name==='AssertionError' ? error.message : error instanceof Error ? error.name : 'Unknown error');process.exitCode=1;});
