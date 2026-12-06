import { applyEvent, emptyState, type State, type Event, type Operation, type GameType } from '../../../src/core/club-sync';
import type { ClubRepository, ClubTable } from './club-repository';
import type { SqlDatabase } from './sqlite-store';
import { mayPerform, type StaffGrant } from '../../../src/core/staff-access';
import { activeStaff,eventStaff,emptyStaffCache,pruneStaff,type StaffCache } from './staff-session';
export interface Checkpoint {
 staff?:StaffCache;
 deviceId:string; clubId:string; revision:number; state:State; pending:Event[];
 endpoint:string; token:string; error:string; lastSync:string|null; archives: { at:string; clubId?:string; state:State; pending:Event[] }[];
}
export class DurableClubRepository implements ClubRepository {
 private data!:Checkpoint;
 private chain:Promise<unknown> = Promise.resolve();
 private connected = false;
 private networkAvailable:boolean|null = null;
 private networkEpoch = 0;
 private listeners = new Set<() => void>();
 constructor(private db:SqlDatabase, private transport:typeof fetch = (input, init) => globalThis.fetch(input, init), private connectivity?:()=>Promise<boolean>) {}
 subscribe(fn:()=>void) { this.listeners.add(fn); return ()=>{ this.listeners.delete(fn); }; }
 private emit() { this.listeners.forEach(f=>f()); }
 private serial<T>(fn:()=>Promise<T>):Promise<T> {
   const task = this.chain.then(fn); this.chain = task.catch(()=>{}); return task;
 }
 async open() {
   await this.db.execute('CREATE TABLE IF NOT EXISTS cue_schema(version INTEGER NOT NULL);');
   const versions=await this.db.query('SELECT version FROM cue_schema');
   if (!versions.values?.length) await this.db.run('INSERT INTO cue_schema(version) VALUES(?)',[1]);
   await this.db.execute('CREATE TABLE IF NOT EXISTS cue_checkpoint(id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);');
   const version = (await this.db.query('SELECT version FROM cue_schema')).values?.[0]?.version;
   if (version !== 1) throw new Error('Unsupported database version. Do not reset your data.');
   const rows = await this.db.query('SELECT value FROM cue_checkpoint WHERE id=1');
   if (rows.values?.length) this.data = JSON.parse(String(rows.values[0].value));
   else {
     const id = crypto.randomUUID();
     await this.persist({ deviceId:id, clubId:'local-'+id, revision:0, state:emptyState(), pending:[], endpoint:'', token:'', error:'', lastSync:null, archives:[] });
   }
   if(!this.data.staff)await this.persist({...this.data,staff:emptyStaffCache()});
   return this;
 }
 private async persist(next:Checkpoint) {
   // A single SQLite transaction atomically commits operational data AND its outbox.
   await this.db.run('INSERT INTO cue_checkpoint(id,value) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value', [JSON.stringify(next)]);
   this.data = next; this.emit();
 }
 read() { return structuredClone(this.data.state); }
 archives() {
   const staff=activeStaff(this.data.staff!);
   if(this.data.staff!.required)return staff?.user.role==='owner'?structuredClone(this.data.archives.filter(a=>a.clubId===this.data.clubId)):[];
   return structuredClone(this.data.archives);
 }
 pendingLegacyChanges() {
   if(this.data.staff!.required&&activeStaff(this.data.staff!)?.user.role!=='owner')return [];
   return structuredClone(this.data.pending.filter(e=>!e.actor));
 }
 networkLost() { this.setNetworkAvailable(false); }
 setNetworkAvailable(available:boolean) {
   if(this.networkAvailable!==available) this.networkEpoch++;
   this.networkAvailable=available;
   if(!available) this.connected=false;
   this.emit();
 }
 private canConnect(epoch=this.networkEpoch) { return this.networkAvailable!==false && epoch===this.networkEpoch; }
 private async refreshConnectivity() {
   if(!this.connectivity) return;
   const epoch=this.networkEpoch;
   let available=false;
   try {available=await this.connectivity();} catch { /* Unknown native status is conservatively offline. */ }
   if(epoch===this.networkEpoch) this.setNetworkAvailable(available);
 }
 status() {
   const { deviceId,clubId,revision,pending,endpoint,error,lastSync,archives } = this.data;
   const staff=activeStaff(this.data.staff!);
   return { deviceId,clubId,revision,pending:pending.length,paired:!!endpoint,connected:this.connected,error,lastSync,conflicts:archives.length,staffRequired:this.data.staff!.required,currentStaff:staff?structuredClone(staff.user):null,staffExpiresAt:staff?.expiresAt,legacyPending:pending.filter(e=>!e.actor).length,pendingActors:Array.from(new Set(pending.map(e=>e.actor?.name).filter((name):name is string=>!!name))) };
 }
 private change(operation:Operation) {
   return this.serial(async () => {
     await this.refreshConnectivity();
     if (this.data.error.startsWith('Conflict')||(this.data.error.startsWith('Access:')&&this.data.pending.length)) throw new Error('Resolve the preserved pending changes before editing.');
     const staff=activeStaff(this.data.staff!);
     if(this.data.staff!.required&&!staff)throw new Error('Sign in to manage this club. Existing data is saved.');
     if(staff&&!mayPerform(staff.user.role,operation))throw new Error('Your role cannot perform this action.');
     const event:Event = { id:crypto.randomUUID(), deviceId:this.data.deviceId, baseRevision:this.data.revision + this.data.pending.length, occurredAt:new Date().toISOString(), offline:!this.connected, operation,...(staff?{actor:{id:staff.user.id,name:staff.user.name,sessionId:staff.id}}:{}) };
     const next = structuredClone(this.data);
     next.state = applyEvent(next.state,event,next.deviceId); next.pending.push(event);
     await this.persist(next);
   });
 }
 async start(tableId:string,gameType:GameType) { const sessionId=crypto.randomUUID(); await this.change({kind:'start',tableId,gameType,sessionId}); return this.read().sessions.find(s=>s.id===sessionId)!; }
 async stop(sessionId:string) { await this.change({kind:'stop',sessionId}); }
 async log(sessionId:string,gamesCount:number) { const logId=crypto.randomUUID(); await this.change({kind:'log',sessionId,gamesCount,logId}); return this.read().logs.find(l=>l.id===logId)!; }
 async saveSettings(tables:ClubTable[],durations:Record<string,number>) {
   const existing=this.read().tables;
   await this.change({kind:'settings',tables:tables.map(t=>({...t,ownerDeviceId:existing.find(e=>e.id===t.id)?.ownerDeviceId ?? this.data.deviceId})),durations});
 }
 async handover(tableId:string,nextDeviceId:string) {
   await this.sync();
   if (!this.connected || this.data.pending.length) throw new Error('Connect and upload all changes before handover.');
   await this.change({kind:'handover',tableId,nextDeviceId}); await this.sync();
 }
 async pair(endpoint:string,token:string) {
   return this.serial(async()=>{
     await this.refreshConnectivity();
     if(this.networkAvailable===false) throw new Error('No network connection. Your local data is saved.');
     const epoch=this.networkEpoch;
     const url=new URL(endpoint);
     if (url.protocol!=='https:' && !['localhost','127.0.0.1','10.0.2.2'].includes(url.hostname)) throw new Error('Use an HTTPS backend.');
     url.pathname='/api/device-sync'; url.search=''; url.hash='';
     // Check registration BEFORE changing the current local club.
     const response=await this.transport(url.toString(),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({protocol:2,deviceId:this.data.deviceId,events:[]}),signal:AbortSignal.timeout(15000)});
     if (!response.ok) throw new Error('Device registration failed. Check the backend and pairing token.');
     const remote=await response.json();
     const next=structuredClone(this.data);
     next.archives.push({at:new Date().toISOString(),clubId:next.clubId,state:structuredClone(next.state),pending:structuredClone(next.pending)});
     const seedEmptyClub=remote.revision===0 && remote.state?.tables.length===0 && next.revision===0;
     const changingClub=next.clubId!==remote.clubId&&!next.clubId.startsWith('local-');
     if(next.clubId!==remote.clubId)next.staff=emptyStaffCache();
     next.staff!.required=next.staff!.required||remote.staffRequired===true;
     next.endpoint=url.toString(); next.token=token; next.clubId=remote.clubId;
     if (remote.state&&!seedEmptyClub) { next.state=remote.state; next.pending=[]; }
     else if(!remote.state&&changingClub){next.state=emptyState();next.pending=[];}
     next.revision=remote.revision; next.error=''; next.lastSync=new Date().toISOString();
     await this.persist(next); this.connected=this.canConnect(epoch);
   });
 }
 async sync() {
   return this.serial(async()=>{
     if (!this.data.endpoint) return;
     await this.refreshConnectivity();
     if(this.networkAvailable===false) {
       if(!this.data.error.startsWith('Conflict')) await this.persist({...this.data,error:'No network connection. Local data is saved.'});
       this.emit();return;
     }
     try {
       // One event per transaction. Retrying after a lost response uses the same event ID.
       do {
         const epoch=this.networkEpoch;
         const event=this.data.pending[0];
         const credential=eventStaff(this.data.staff!,event);
         if(event&&this.data.staff!.required&&!credential)throw new Error(event.actor?'Access: Sign in as '+event.actor.name+' to upload their preserved changes.':'Access: An owner must review earlier unsigned changes.');
         const response=await this.transport(this.data.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.data.token,...(credential?{'X-Cue-Staff-Token':credential.token}:{})},body:JSON.stringify({protocol:2,deviceId:this.data.deviceId,events:event?[event]:[],approveLegacy:!!event&&!event.actor&&!!credential}),signal:AbortSignal.timeout(15000)});
         if(response.status===401||response.status===403){
           const body=await response.json(),next=structuredClone(this.data);
           if(String(body.code).startsWith('STAFF')||body.code==='LEGACY_REVIEW')next.staff!.required=true;
           if(body.code==='STAFF_EXPIRED'&&credential)next.staff!.sessions[credential.id].invalid=true;
           await this.persist(next);
           throw new Error('Access: '+(body.error||'Sign in again. Local changes are preserved.'));
         }
         if (response.status===409) throw new Error('Conflict: another device changed the club. Local changes are preserved; review before adopting the server state.');
         if (!response.ok) throw new Error('Sync unavailable ('+response.status+'). Local data is saved.');
         const remote=await response.json(), next=structuredClone(this.data);
         if (event) { if (!remote.acknowledged?.includes(event.id)) throw new Error('Server did not acknowledge this change'); next.pending.shift(); }
         next.revision=remote.revision;
         if (!next.pending.length&&remote.state) next.state=remote.state;
         next.staff!.required=next.staff!.required||remote.staffRequired===true;
         if(credential&&remote.staffSession&&next.staff!.sessions[credential.id])next.staff!.sessions[credential.id]={...next.staff!.sessions[credential.id],...remote.staffSession};
         pruneStaff(next.staff!,next.pending);
         next.error=''; next.lastSync=new Date().toISOString();
         await this.persist(next); this.connected=this.canConnect(epoch);
       } while(this.data.pending.length && this.canConnect());
     } catch(error) {
       this.connected=false;
       await this.persist({...this.data,error:error instanceof Error?error.message:'Sync failed. Local data is saved.'});
     }
     this.emit();
   });
 }
 private async staffFetch(payload?:Record<string,unknown>,token=activeStaff(this.data.staff!)?.token){
   if(!this.data.endpoint)throw new Error('Pair this device with your club first.');
   await this.refreshConnectivity();
   if(!this.canConnect())throw new Error('Connect to the development backend to sign in or manage staff.');
   const response=await this.transport(this.data.endpoint.replace(/\/$/,'')+'/staff',{
     method:payload?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.data.token,'X-Cue-Device-Id':this.data.deviceId,...(token?{'X-Cue-Staff-Token':token}:{})},
     body:payload?JSON.stringify({...payload,deviceId:this.data.deviceId}):undefined,signal:AbortSignal.timeout(15000)
   });
   const body=await response.json();
   if(!response.ok){
     if(body.code==='STAFF_EXPIRED'){const next=structuredClone(this.data),session=activeStaff(next.staff!);if(session)session.invalid=true;await this.persist(next);}
     throw new Error(body.error||'Staff request failed. Your saved data is unchanged.');
   }
   return body;
 }
 async signIn(username:string,password:string){
   await this.serial(async()=>{
     const result=await this.staffFetch({action:'login',username,password},undefined);
     const next=structuredClone(this.data),grant=result.session as StaffGrant;
     next.staff!.required=true;next.staff!.sessions[grant.id]={...grant,token:result.token};next.staff!.current=grant.id;
     pruneStaff(next.staff!,next.pending);await this.persist(next);
   });
   await this.sync();
 }
 async signOut(){
   await this.sync();
   await this.serial(async()=>{
     const current=activeStaff(this.data.staff!);
     // Offline queued work retains only the credentials needed for its original actor.
     if(current&&!this.data.pending.some(e=>e.actor?.id===current.user.id||this.data.staff!.legacyApprovals[e.id]===current.user.id)){
       try{await this.staffFetch({action:'logout'},current.token);}catch{/* Local lock still completes. */}
     }
     const next=structuredClone(this.data);next.staff!.current=null;pruneStaff(next.staff!,next.pending);
     await this.persist(next);
   });
 }
 async listStaff(){return this.serial(async()=>{const body=await this.staffFetch();return body.staff as {id:string;username:string;name:string;role:string;disabled:boolean}[];});}
 async manageStaff(input:Record<string,unknown>){
   return this.serial(async()=>{const result=await this.staffFetch(input);return result.staff;});
 }
 async approveLegacyChanges(){
   await this.serial(async()=>{
     const current=activeStaff(this.data.staff!);if(current?.user.role!=='owner')throw new Error('Only an owner can approve earlier unsigned changes.');
     const next=structuredClone(this.data);
     for(const event of next.pending)if(!event.actor)next.staff!.legacyApprovals[event.id]=current.user.id;
     await this.persist(next);
   });
   await this.sync();
 }
 async adoptServer() {
   return this.serial(async()=>{
     if (!this.data.endpoint) throw new Error('Pair the device first');
     await this.refreshConnectivity();
     if(this.networkAvailable===false) throw new Error('Connect before adopting server data.');
     const staff=activeStaff(this.data.staff!);
     if(this.data.staff!.required&&staff?.user.role!=='owner')throw new Error('An owner must review and archive preserved changes.');
     const response=await this.transport(this.data.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.data.token,...(staff?{'X-Cue-Staff-Token':staff.token}:{})},body:JSON.stringify({protocol:2,deviceId:this.data.deviceId,events:[]}),signal:AbortSignal.timeout(15000)});
     if (!response.ok) throw new Error('Cannot read server state');
     const remote=await response.json(), next=structuredClone(this.data);
     next.archives.push({at:new Date().toISOString(),clubId:next.clubId,state:structuredClone(next.state),pending:structuredClone(next.pending)});
     if(!remote.state)throw new Error('Sign in before adopting server data.');
     next.state=remote.state; next.pending=[]; next.revision=remote.revision; next.error=''; next.lastSync=new Date().toISOString();
     pruneStaff(next.staff!,next.pending);
     await this.persist(next);
   });
 }
}
