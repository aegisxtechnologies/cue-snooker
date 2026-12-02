import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DurableClubRepository } from '../apps/mobile/src/durable-club';
import { applyEvent, emptyState, stats, type Event } from '../src/core/club-sync';
const { DatabaseSync }=createRequire(import.meta.url)('node:sqlite') as { DatabaseSync:new(path:string)=>{exec(s:string):void;prepare(s:string):{run(...v:unknown[]):unknown;all(...v:unknown[]):Record<string,unknown>[]};close():void} };
function fixture() {
 const dir=mkdtempSync(join(tmpdir(),'cue-sync-'));
 const raw=new DatabaseSync(join(dir,'club.sqlite'));
 const driver={execute:async(s:string)=>raw.exec(s),run:async(s:string,v:unknown[]=[])=>raw.prepare(s).run(...v),query:async(s:string,v:unknown[]=[])=>({values:raw.prepare(s).all(...v)})};
 return {driver,close:()=>{raw.close();rmSync(dir,{recursive:true,force:true});}};
}
const table=(owner:string)=>({id:'table-1',name:'Table 1',ownerDeviceId:owner,rates:{'6 Ball':120,'10 Ball':160,'Full Frame':300,Century:500}});
test('SQLite restores operational data and outbox after reopening; failed writes do not change memory',async()=>{
 const f=fixture();
 try {
   const a=await new DurableClubRepository(f.driver).open();
   await a.saveSettings([table(a.status().deviceId)],a.read().durations);
   await a.start('table-1','6 Ball');
   const b=await new DurableClubRepository(f.driver).open();
   assert.equal(b.read().sessions.length,1);assert.equal(b.status().pending,2);
   const original=f.driver.run;
   f.driver.run=async()=>{throw new Error('Disk full');};
   await assert.rejects(b.stop(b.read().sessions[0].id));
   assert.equal(b.read().sessions.length,1);assert.equal(b.status().pending,2);
   f.driver.run=original;
   await b.log(b.read().sessions[0].id,2);
   const c=await new DurableClubRepository(f.driver).open();
   assert.equal(c.read().logs[0].cashAmount,240);assert.equal(c.read().sessions.length,0);
   assert.equal((c.read() as ReturnType<typeof emptyState>).sessionHistory?.length,1);
 } finally {f.close();}
});
test('two SQLite devices synchronize, retry idempotently, preserve conflicts and enforce offline ownership',async()=>{
 const fa=fixture(),fb=fixture();
 let state=emptyState(),revision=0,network=true,loseResponse=false;
 const receipts=new Map<string,string>();
 const transport:typeof fetch=async(_url,init)=>{
   if(!network) throw new Error('Offline');
   const body=JSON.parse(String(init?.body));
   const ack:string[]=[];
   for(const event of body.events as Event[]) {
     const signature=JSON.stringify(event);
     if(receipts.has(event.id)) {assert.equal(receipts.get(event.id),signature);ack.push(event.id);continue;}
     if(event.baseRevision!==revision)return Response.json({conflict:true},{status:409});
     state=applyEvent(state,event,body.deviceId);revision++;receipts.set(event.id,signature);ack.push(event.id);
   }
   if(loseResponse){loseResponse=false;throw new Error('Response lost after commit');}
   return Response.json({clubId:'club-1',state,revision,acknowledged:ack});
 };
 try {
   const a=await new DurableClubRepository(fa.driver,transport).open(),b=await new DurableClubRepository(fb.driver,transport).open();
   await a.pair('https://dev.example','test-device-a');await b.pair('https://dev.example','test-device-b');
   await a.saveSettings([table(a.status().deviceId)],a.read().durations);
   loseResponse=true;await a.sync();assert.equal(a.status().pending,1);
   await a.sync();assert.equal(a.status().pending,0);assert.equal(revision,1);
   await b.sync();network=false;await b.sync();
   await assert.rejects(b.start('table-1','6 Ball'),/designated/);
   await a.start('table-1','6 Ball');network=true;
   await b.sync();await b.start('table-1','10 Ball');
   await a.sync();await b.sync();
   assert.match(b.status().error,/Conflict/);assert.equal(b.status().pending,1);
   assert.equal(b.read().sessions[0].gameType,'10 Ball');
   await b.adoptServer();assert.equal(b.status().conflicts,2);assert.equal(b.read().sessions[0].gameType,'6 Ball');
   await a.log(a.read().sessions[0].id,2);await a.sync();await b.sync();
   assert.equal(stats(b.read()).revenue,240);assert.equal(stats(state).games,2);
   await a.handover('table-1',b.status().deviceId);await b.sync();
   network=false;await a.sync();await b.sync();
   await assert.rejects(a.start('table-1','6 Ball'),/designated/);
   await b.start('table-1','6 Ball');
   assert.equal(b.read().sessions.length,1);
 } finally {fa.close();fb.close();}
});
test('domain rejects duplicate active sessions, negative rates and forged handovers',()=>{
 const owner='owner-1', base={id:'e-1',deviceId:owner,baseRevision:0,occurredAt:new Date().toISOString(),offline:true};
 const s=applyEvent(emptyState(),{...base,operation:{kind:'settings',tables:[table(owner)],durations:emptyState().durations}},owner);
 const running=applyEvent(s,{...base,operation:{kind:'start',tableId:'table-1',sessionId:'s-1',gameType:'6 Ball'}},owner);
 assert.throws(()=>applyEvent(running,{...base,operation:{kind:'start',tableId:'table-1',sessionId:'s-2',gameType:'6 Ball'}},owner));
 assert.throws(()=>applyEvent(s,{...base,operation:{kind:'handover',tableId:'table-1',nextDeviceId:'other'}},owner));
 const bad=table(owner);bad.rates['6 Ball']=-1;
 assert.throws(()=>applyEvent(s,{...base,operation:{kind:'settings',tables:[bad],durations:s.durations}},owner));
});
