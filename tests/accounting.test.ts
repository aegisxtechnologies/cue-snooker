import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent,emptyState,type Event,type Operation } from '../src/core/club-sync';
import { bill,accountingReport,dayStart,periodRange,reportCsv } from '../src/core/accounting';
import { mayPerform } from '../src/core/staff-access';
const actor='device-a';let seq=0;
const ev=(operation:Operation,time='2026-12-06T10:00:00Z'):Event=>({id:'event-'+(++seq),deviceId:actor,baseRevision:0,occurredAt:time,offline:false,operation});
function fixture(paid=50){
 let s=emptyState();s=applyEvent(s,ev({kind:'settings',tables:[{id:'t',name:'=Untrusted, table',ownerDeviceId:actor,rates:{'6 Ball':100,'10 Ball':140,'Full Frame':250,Century:450}}],durations:s.durations}),actor);
 s=applyEvent(s,ev({kind:'start',tableId:'t',sessionId:'session',gameType:'6 Ball'}),actor);
 return applyEvent(s,ev({kind:'log',sessionId:'session',logId:'log',gamesCount:2,paidAmount:paid}),actor);
}
test('charges, partial collections, discounts, corrections and refunds remain separate and auditable',()=>{
 let s=fixture();assert.deepEqual([bill(s.logs[0]).sales,bill(s.logs[0]).due],[200,150]);
 s=applyEvent(s,ev({kind:'finance',logId:'log',entryId:'discount',action:'discount',amount:20,reason:'Member offer'}),actor);
 s=applyEvent(s,ev({kind:'finance',logId:'log',entryId:'collect',action:'collect',amount:130}),actor);
 assert.equal(bill(s.logs[0],s.ledger).due,0);
 assert.throws(()=>applyEvent(s,ev({kind:'finance',logId:'log',entryId:'over',action:'collect',amount:1}),actor),/exceeds/);
 s=applyEvent(s,ev({kind:'finance',logId:'log',entryId:'correct',action:'correct',gamesCount:1,reason:'Count correction'}),actor);
 assert.equal(bill(s.logs[0],s.ledger).credit,100);
 s=applyEvent(s,ev({kind:'finance',logId:'log',entryId:'refund',action:'refund',amount:100,reason:'Return excess cash'}),actor);
 const b=bill(s.logs[0],s.ledger);assert.deepEqual([b.games,b.sales,b.cash,b.due,b.credit],[1,80,80,0,0]);
 assert.equal(s.logs[0].gamesCount,2);assert.equal(s.logs[0].cashAmount,200);assert.equal(s.ledger!.length,4);
 assert.throws(()=>applyEvent(s,ev({kind:'finance',logId:'log',entryId:'refund',action:'refund',amount:1,reason:'Again'}),actor),/duplicate/);
 assert.throws(()=>applyEvent(s,ev({kind:'finance',logId:'log',entryId:'bad',action:'refund',amount:81,reason:'Over refund'}),actor),/exceeds/);
 assert.throws(()=>applyEvent(s,ev({kind:'finance',logId:'log',entryId:'why',action:'correct',gamesCount:0}),actor),/reason/);
 assert.equal(mayPerform('staff',{kind:'finance',logId:'log',entryId:'x',action:'refund'}),false);
 assert.equal(mayPerform('staff',{kind:'finance',logId:'log',entryId:'x',action:'collect'}),true);
});
test('periods use Karachi half-open boundaries; late cash and adjustments belong to their actual dates',()=>{
 let s=fixture(0);
 s=applyEvent(s,ev({kind:'finance',logId:'log',entryId:'pay',action:'collect',amount:100},'2026-12-07T19:00:00Z'),actor);
 s=applyEvent(s,ev({kind:'finance',logId:'log',entryId:'cut',action:'discount',amount:20,reason:'Adjustment'},'2026-12-08T05:00:00Z'),actor);
 const before=accountingReport(s,dayStart('2026-12-06'),dayStart('2026-12-07'),Date.parse('2026-12-09T00:00Z'));
 assert.deepEqual([before.sales,before.cash,before.due],[200,0,200]);
 const day=accountingReport(s,dayStart('2026-12-08'),dayStart('2026-12-09'),Date.parse('2026-12-09T00:00Z'));
 assert.deepEqual([day.sales,day.collected,day.cash,day.due],[-20,100,100,80]);
 const weekly=periodRange('weekly',Date.parse('2026-12-06T20:00Z'));assert.equal(weekly.first,'2026-12-07');assert.equal(weekly.last,'2026-12-14');
 const monthly=periodRange('monthly',Date.parse('2026-12-31T20:00Z'));assert.equal(monthly.first,'2027-01-01');assert.equal(monthly.last,'2027-02-01');
 const future=accountingReport(s,-Infinity,Infinity,Date.parse('2026-12-06T10:00Z'));assert.equal(future.collected,0);
 const csv=reportCsv(s,-Infinity,Infinity,Date.parse('2026-12-09T00:00Z'));assert.ok(csv.includes("'=Untrusted, table"));assert.ok(csv.includes('"Net sales (PKR)","180"'));
});
test('legacy logs remain paid; zero rates and invalid amounts do not become invented charges',()=>{
 const legacy={...fixture().logs[0]};delete legacy.initialPaid;delete legacy.rate;
 assert.equal(bill(legacy).cash,200);assert.equal(bill(legacy).due,0);
 assert.throws(()=>fixture(-1),/Payment/);assert.throws(()=>fixture(201),/Payment/);
 const s=fixture();assert.throws(()=>applyEvent(s,ev({kind:'finance',logId:'log',entryId:'early',action:'collect',amount:1},'2026-12-05T00:00Z'),actor),/clock/);
});
