import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DurableClubRepository } from '../apps/mobile/src/durable-club';
import { changeAccountPassword, setAuthConfigForTests } from '../apps/mobile/src/club-signup';
const { DatabaseSync }=createRequire(import.meta.url)('node:sqlite') as { DatabaseSync:new(path:string)=>{exec(s:string):void;prepare(s:string):{run(...v:unknown[]):unknown;all(...v:unknown[]):Record<string,unknown>[]};close():void} };
function fixture() {
 const dir=mkdtempSync(join(tmpdir(),'cue-account-'));
 const raw=new DatabaseSync(join(dir,'club.sqlite'));
 const driver={execute:async(s:string)=>raw.exec(s),run:async(s:string,v:unknown[]=[])=>raw.prepare(s).run(...v),query:async(s:string,v:unknown[]=[])=>({values:raw.prepare(s).all(...v)})};
 return {driver,close:()=>{raw.close();rmSync(dir,{recursive:true,force:true});}};
}
const owner={userId:'u1',email:'owner@example.test',clubName:'Old name',city:'Lahore',signedInAt:'2026-01-01T00:00:00.000Z'};

test('club profile edits persist, survive sign-out and sign-in, and never create club events',async()=>{
 const f=fixture();
 try {
   const repo=await new DurableClubRepository(f.driver).open();
   await repo.setAccount(owner);
   const pending=repo.status().pending;
   await repo.updateProfile({clubName:'  Crystal Cue Club ',city:' Karachi ',address:'DHA Phase 6'});
   assert.deepEqual([repo.status().account?.clubName,repo.status().account?.city,repo.status().account?.address],['Crystal Cue Club','Karachi','DHA Phase 6']);
   assert.equal(repo.status().pending,pending,'profile edits are not club events');
   await assert.rejects(repo.updateProfile({clubName:' A ',city:'',address:''}),/club name/i);
   assert.equal(repo.status().account?.clubName,'Crystal Cue Club','a rejected edit changes nothing');
   // Signing out and back in must not bring back the name the server returns.
   await repo.clearAccount();
   assert.equal(repo.status().account,null);
   await repo.setAccount({...owner,signedInAt:'2026-02-01T00:00:00.000Z'});
   assert.deepEqual([repo.status().account?.clubName,repo.status().account?.address],['Crystal Cue Club','DHA Phase 6']);
   const reopened=await new DurableClubRepository(f.driver).open();
   assert.equal(reopened.status().account?.address,'DHA Phase 6','survives a restart');
   // A different owner on the same phone does not inherit it.
   await reopened.setAccount({userId:'u2',email:'other@example.test',clubName:'Other club',city:'',signedInAt:'2026-03-01T00:00:00.000Z'});
   assert.deepEqual([reopened.status().account?.clubName,reopened.status().account?.address],['Other club',undefined]);
 } finally {f.close();}
});
test('profile edit needs a signed-in account',async()=>{
 const f=fixture();
 try { await assert.rejects((await new DurableClubRepository(f.driver).open()).updateProfile({clubName:'Club',city:'',address:''}),/sign in/i); }
 finally {f.close();}
});

type Call={url:string;method:string;auth:string|null;body:Record<string,unknown>};
function mockAuth(options:{signIn?:'ok'|'invalid'|'down';update?:'ok'|'same'|'weak'}={}) {
 const calls:Call[]=[];
 const fetcher=(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const url=String(input),headers=new Headers(init?.headers);
   calls.push({url,method:String(init?.method),auth:headers.get('authorization'),body:JSON.parse(String(init?.body??'{}'))});
   if(url.includes('/token')) {
     if(options.signIn==='down')throw new TypeError('network');
     return options.signIn==='invalid'?Response.json({error_code:'invalid_credentials'},{status:400}):Response.json({access_token:'short-lived-token',user:{id:'u1',email:owner.email}});
   }
   if(options.update==='same')return Response.json({error_code:'same_password'},{status:422});
   if(options.update==='weak')return Response.json({error_code:'weak_password'},{status:422});
   return Response.json({id:'u1'});
 }) as typeof fetch;
 return {calls,fetcher};
}
test('change password checks the current password first, then updates with that short-lived token (mocked, no real account)',async()=>{
 setAuthConfigForTests('https://auth.example.test','publishable-key-for-tests');
 const ok=mockAuth();
 await changeAccountPassword(owner.email,'old-password','new-password-1',ok.fetcher);
 assert.equal(ok.calls.length,2);
 assert.match(ok.calls[0].url,/\/auth\/v1\/token\?grant_type=password$/);
 assert.deepEqual(ok.calls[0].body,{email:owner.email,password:'old-password'});
 assert.equal(ok.calls[1].method,'PUT');
 assert.match(ok.calls[1].url,/\/auth\/v1\/user$/);
 assert.equal(ok.calls[1].auth,'Bearer short-lived-token');
 assert.deepEqual(ok.calls[1].body,{password:'new-password-1'});

 const wrong=mockAuth({signIn:'invalid'});
 await assert.rejects(changeAccountPassword(owner.email,'nope','new-password-1',wrong.fetcher),/current password is incorrect/i);
 assert.equal(wrong.calls.length,1,'no update is attempted when the current password is wrong');

 const offline=mockAuth({signIn:'down'});
 await assert.rejects(changeAccountPassword(owner.email,'old-password','new-password-1',offline.fetcher),/no connection/i);

 await assert.rejects(changeAccountPassword(owner.email,'old-password','short',mockAuth().fetcher),/at least 8/);
 await assert.rejects(changeAccountPassword(owner.email,'same-password-1','same-password-1',mockAuth().fetcher),/different/);
 await assert.rejects(changeAccountPassword(owner.email,'',"new-password-1",mockAuth().fetcher),/current password/i);
 await assert.rejects(changeAccountPassword(owner.email,'old-password','new-password-1',mockAuth({update:'weak'}).fetcher),/stronger password/i);
 await assert.rejects(changeAccountPassword(owner.email,'old-password','new-password-1',mockAuth({update:'same'}).fetcher),/different/);
});
