import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DurableClubRepository } from '../apps/mobile/src/durable-club';
import { addStarterTables } from '../apps/mobile/src/starter-tables';
import { WRONG_CODE, WRONG_SIGN_IN, changeAccountPassword, requestPasswordReset, setAuthConfigForTests, setRecoveredPassword, signInAccount, verifyRecoveryCode, verifySignUpCode } from '../apps/mobile/src/club-signup';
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

test('sign-in and code errors use the approved copy (mocked)',async()=>{
 setAuthConfigForTests('https://auth.example.test','publishable-key-for-tests');
 await assert.rejects(signInAccount(owner.email,'nope',mockAuth({signIn:'invalid'}).fetcher),e=>(e as Error).message===WRONG_SIGN_IN);
 assert.equal(WRONG_SIGN_IN,'Wrong email or password. Check them and try again, or reset your password.');
 assert.equal(WRONG_CODE,'That code is wrong or has expired. Check it, or ask for a new one.');
 const badCode=(async()=>Response.json({error_code:'otp_expired'},{status:403})) as unknown as typeof fetch;
 await assert.rejects(verifySignUpCode(owner.email,'482917',badCode),e=>(e as Error).message===WRONG_CODE);
 await assert.rejects(verifyRecoveryCode(owner.email,'482917',badCode),e=>(e as Error).message===WRONG_CODE);
 await assert.rejects(verifySignUpCode(owner.email,'482',badCode),/enter the code/i);
});

test('first sign-in on an empty club adds two zero-rate starter tables once, and never again',async()=>{
 const f=fixture();
 try {
   const memory=new Map<string,string>(), store={getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>{memory.set(k,v);}};
   const repo=await new DurableClubRepository(f.driver).open();
   await repo.setAccount(owner);
   assert.equal(await addStarterTables(repo,owner.userId,store),true);
   const tables=repo.read().tables;
   assert.deepEqual(tables.map(t=>t.name),['Table 1','Table 2']);
   assert.ok(tables.every(t=>Object.values(t.rates).every(r=>r===0)),'no price is invented');
   assert.equal(new Set(tables.map(t=>t.id)).size,2);
   // Signing out and in again, or the owner removing the tables, must not bring them back.
   await repo.saveSettings([],repo.read().durations);
   assert.equal(await addStarterTables(repo,owner.userId,store),false);
   assert.equal(repo.read().tables.length,0);
   // A club that already has tables is left alone.
   const other=new Map<string,string>();
   await repo.saveSettings([{id:'t1',name:'Back room',rates:{'6 Ball':100,'10 Ball':150,'Full Frame':250,'Century':400}}],repo.read().durations);
   assert.equal(await addStarterTables(repo,'u2',{getItem:k=>other.get(k)??null,setItem:(k,v)=>{other.set(k,v);}}),false);
   assert.deepEqual(repo.read().tables.map(t=>t.name),['Back room']);
 } finally {f.close();}
});

test('password reset: email a code, trade it for a short-lived token, set the password once (mocked, no real account)',async()=>{
 setAuthConfigForTests('https://auth.example.test','publishable-key-for-tests');
 const calls:Call[]=[];
 const fetcher=(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const url=String(input),headers=new Headers(init?.headers);
   calls.push({url,method:String(init?.method),auth:headers.get('authorization'),body:JSON.parse(String(init?.body??'{}'))});
   if(url.endsWith('/recover'))return Response.json({});
   if(url.endsWith('/verify'))return Response.json({access_token:'recovery-token',user:{id:'u1'}});
   return Response.json({id:'u1'});
 }) as typeof fetch;
 await requestPasswordReset(' Owner@Example.Test ',fetcher);
 const token=await verifyRecoveryCode(owner.email,'48 29-17',fetcher);
 await setRecoveredPassword(token,'brand-new-pass',fetcher);
 assert.deepEqual(calls.map(c=>c.method+' '+c.url.replace('https://auth.example.test/auth/v1','')),['POST /recover','POST /verify','PUT /user']);
 assert.deepEqual(calls[0].body,{email:owner.email});
 assert.deepEqual(calls[1].body,{type:'recovery',email:owner.email,token:'482917'});
 assert.equal(calls[2].auth,'Bearer recovery-token');
 assert.deepEqual(calls[2].body,{password:'brand-new-pass'});
 await assert.rejects(requestPasswordReset('not-an-email',fetcher),/email/i);
 await assert.rejects(setRecoveredPassword('t','short',fetcher),/at least 8/);
 const limited=(async()=>Response.json({error_code:'over_email_send_rate_limit'},{status:429})) as unknown as typeof fetch;
 await assert.rejects(requestPasswordReset(owner.email,limited),/too many/i);
 const offline=(async()=>{throw new TypeError('network');}) as unknown as typeof fetch;
 await assert.rejects(requestPasswordReset(owner.email,offline),/no connection/i);
 const same=(async()=>Response.json({error_code:'same_password'},{status:422})) as unknown as typeof fetch;
 await assert.rejects(setRecoveredPassword('t','brand-new-pass',same),/different/);
});
