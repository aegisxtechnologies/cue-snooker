import { reconcile,type ReviewChoice } from '../../../src/core/reconciliation';
import type { SecretStore } from './secure-secrets';
import type { FinanceAction } from '../../../src/core/accounting';
import type { Customer } from '../../../src/core/customer';
import { applyEvent, emptyState, type State, type Event, type Operation, type GameType } from '../../../src/core/club-sync';
import type { ClubRepository, ClubTable } from './club-repository';
import type { SqlDatabase } from './sqlite-store';
import { mayPerform, type StaffGrant } from '../../../src/core/staff-access';
import { activeStaff,eventStaff,emptyStaffCache,pruneStaff,type StaffCache } from './staff-session';
import type { Entitlement } from '../../../src/core/entitlements';
import { readProCache, writeProCache } from './pro-gate';
import type { CloudBackup, SummarySettings } from '../../../src/core/pro-cloud';
import type { SettingsBase } from '../../../src/core/sync-view';
/** Labels the owner sees for this phone on the Devices screens. They never grant access. */
export interface DeviceLabels { deviceName?:string; model?:string; appVersion?:string; proClubId?:string }
/** Free-tier owner identity: who signed in on this phone. No tokens are kept. */
export interface LocalAccount { userId:string; email:string; clubName:string; city:string; address?:string; signedInAt:string }
/** Club name, city and address the owner edited on this phone. Kept across sign-out so a new sign-in doesn't undo the edit. */
export interface LocalProfile { userId:string; clubName:string; city:string; address:string }
export interface Checkpoint {
 account?:LocalAccount;
 /** Last Free-tier owner whose club data is on this device (kept after sign-out). */
 accountUserId?:string;
 profile?:LocalProfile;
 secretRef?:string;
 review?:{ownerId:string;ids:string[];revision:number};
 staff?:StaffCache;
 /** The server's tables and durations as of the last reply this phone saw. Lets a conflict say who changed what. */
 base?:SettingsBase;
 /** Set while a Free club is being moved to the cloud: how many saved changes there were to upload. */
 uploadTotal?:number;
 /** Name the owner gave this phone. */
 deviceName?:string;
 proClubId?:string;
 retainedOwnerId?:string;
 cloudPaused?:boolean;
 deviceId:string; clubId:string; revision:number; state:State; pending:Event[];
 endpoint:string; token:string; error:string; lastSync:string|null; archives: { at:string; clubId?:string; state:State; pending:Event[] }[];
}
export class DurableClubRepository implements ClubRepository {
 private data!:Checkpoint;
 private chain:Promise<unknown> = Promise.resolve();
 private syncInFlight:Promise<void>|null = null;
 private connected = false;
 private networkAvailable:boolean|null = null;
 private networkEpoch = 0;
 /** When this phone last lost the server (in memory only), for "Offline since 6:02 PM". */
 private offlineSince:string|null = null;
 private listeners = new Set<() => void>();
 constructor(private db:SqlDatabase, private transport:typeof fetch = (input, init) => globalThis.fetch(input, init), private connectivity?:()=>Promise<boolean>,private secrets?:SecretStore) {}
 subscribe(fn:()=>void) { this.listeners.add(fn); return ()=>{ this.listeners.delete(fn); }; }
 private emit() { this.listeners.forEach(f=>f()); }
 private serial<T>(fn:()=>Promise<T>):Promise<T> {
   const task = this.chain.then(fn); this.chain = task.catch(()=>{}); return task;
 }
 async open() {
   await this.db.query('PRAGMA secure_delete=ON;');
   await this.db.execute('PRAGMA synchronous=FULL;',false);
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
   if(this.data.secretRef){
     if(!this.secrets)throw Error('Secure credential storage is required.');
     let saved:{deviceToken:string;staffTokens:Record<string,string>};
     try{saved=JSON.parse(await this.secrets.get(this.data.secretRef));}
     catch(error){
       // A club that was never paired holds no credentials, so a missing secret loses nothing. A paired club still fails closed.
       if(this.data.endpoint||Object.keys(this.data.staff?.sessions??{}).length)throw error;
       saved={deviceToken:'',staffTokens:{}};
     }
     this.data.token=saved.deviceToken;
     for(const [id,session] of Object.entries(this.data.staff?.sessions??{}))session.token=saved.staffTokens[id]??'';
   }
   const migrate=!!this.secrets&&!this.data.secretRef;
   if(!this.data.staff||migrate)await this.persist({...this.data,staff:this.data.staff??emptyStaffCache()});
   if(migrate){await this.db.query('PRAGMA wal_checkpoint(TRUNCATE);');await this.db.execute('VACUUM;',false);}
   return this;
 }
 private async persist(next:Checkpoint) {
   // A single SQLite transaction atomically commits operational data AND its outbox.
   const saved=structuredClone(next);
   if(this.secrets){
     const reference=crypto.randomUUID(),staffTokens=Object.fromEntries(Object.entries(next.staff?.sessions??{}).map(([id,s])=>[id,s.token]));
     await this.secrets.put(reference,JSON.stringify({deviceToken:next.token,staffTokens}));
     saved.secretRef=reference;saved.token='';
     for(const session of Object.values(saved.staff?.sessions??{}))session.token='';
   }
   await this.db.run('INSERT INTO cue_checkpoint(id,value) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value', [JSON.stringify(saved)]);
   next.secretRef=saved.secretRef;this.data = next; this.emit();
   if(this.secrets&&saved.secretRef)await this.secrets.retain(saved.secretRef).catch(()=>{});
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
 /** Records the server's tables and durations from a reply, so a later conflict can tell "only I changed this" from "we both did". */
 private retainedSession() {
   const { account, staff, retainedOwnerId } = this.data;
   if (!account || retainedOwnerId !== account.userId || !staff?.current) return undefined;
   const last = staff.sessions[staff.current];
   return last?.user.role === 'owner' && !last.invalid ? last : undefined;
 }
 private rememberPlan(plan?: { ownerId: string; entitlement: Entitlement }) {
   const ownerId = this.data.account?.userId;
   if (!ownerId || plan?.ownerId !== ownerId || !plan.entitlement) return;
   const history = readProCache(ownerId)?.entitlement.history ?? [];
   writeProCache(ownerId, { ...plan.entitlement, history });
 }
 private remember(next:Checkpoint,state:State|null|undefined) { if(state) next.base={tables:structuredClone(state.tables),durations:{...state.durations}}; }
 /** Saved changes the server has not acknowledged yet (a copy). */
 pendingEvents() { return structuredClone(this.data.pending); }
 settingsBase() { return this.data.base?structuredClone(this.data.base):undefined; }
 networkLost() { this.setNetworkAvailable(false); }
 setNetworkAvailable(available:boolean) {
   if(this.networkAvailable!==available) this.networkEpoch++;
   this.networkAvailable=available;
   if(!available) { this.connected=false; this.offlineSince??=new Date().toISOString(); }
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
   return { account:this.data.account?{...this.data.account}:null,proClubId:this.data.proClubId,localOnly:!!this.retainedSession(),cloudPaused:!!this.data.cloudPaused,deviceId,clubId,revision,pending:pending.length,paired:!!endpoint,connected:this.connected,error,lastSync,conflicts:archives.length,conflict:error.startsWith('Conflict'),offlineSince:this.offlineSince,uploadTotal:this.data.uploadTotal??0,deviceName:this.data.deviceName??'',staffRequired:this.data.staff!.required&&!this.retainedSession(),currentStaff:staff&&(!this.data.cloudPaused||this.retainedSession())?structuredClone(staff.user):null,staffExpiresAt:staff?.expiresAt,legacyPending:pending.filter(e=>!e.actor).length,pendingActors:Array.from(new Set(pending.map(e=>e.actor?.name).filter((name):name is string=>!!name))) };
 }
 private change(operation:Operation) {
   return this.serial(async () => {
     await this.refreshConnectivity();
     if (this.data.error.startsWith('Conflict')||(this.data.error.startsWith('Access:')&&this.data.pending.length)) throw new Error('Resolve the preserved pending changes before editing.');
     const staff=activeStaff(this.data.staff!)??this.retainedSession();
     if(this.data.cloudPaused&&!this.retainedSession())throw new Error('This club is paused on this phone. Existing data is saved.');
     if(this.data.staff!.required&&!staff)throw new Error('Sign in to manage this club. Existing data is saved.');
     if(staff&&!mayPerform(staff.user.role,operation))throw new Error('Your role cannot perform this action.');
     const event:Event = { id:crypto.randomUUID(), deviceId:this.data.deviceId, baseRevision:this.data.revision + this.data.pending.length, occurredAt:new Date().toISOString(), offline:!this.connected, operation,...(staff?{actor:{id:staff.user.id,name:staff.user.name,sessionId:staff.id}}:{}) };
     const next = structuredClone(this.data);
     next.state = applyEvent(next.state,event,next.deviceId); next.pending.push(event);
     await this.persist(next);
   });
 }
 async start(tableId:string,gameType:GameType) { const sessionId=crypto.randomUUID(),table=this.read().tables.find(t=>t.id===tableId);await this.change({kind:'start',tableId,gameType,sessionId,rate:table?.rates[gameType],duration:this.data.state.durations[gameType]}); return this.read().sessions.find(s=>s.id===sessionId)!; }
 async stop(sessionId:string) { await this.change({kind:'stop',sessionId}); }
 async log(sessionId:string,gamesCount:number,paidAmount?:number,customer?:Customer) { const logId=crypto.randomUUID(); await this.change({kind:'log',sessionId,gamesCount,logId,...(paidAmount===undefined?{}:{paidAmount}),...(customer?{customer}:{})}); return this.read().logs.find(l=>l.id===logId)!; }
 async setCustomer(logId:string,customer:Customer|null){await this.change({kind:'customer',logId,customer});}
 async finance(logId:string,action:FinanceAction,value:number,reason:string){await this.change({kind:'finance',logId,action,entryId:crypto.randomUUID(),reason,...(action==='correct'?{gamesCount:value}:{amount:value})});}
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
     const response=await this.transport(url.toString(),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({protocol:3,deviceId:this.data.deviceId,events:[]}),signal:AbortSignal.timeout(15000)});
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
     this.remember(next,remote.state);
     next.revision=remote.revision; next.error=''; next.lastSync=new Date().toISOString();
     await this.persist(next); this.connected=this.canConnect(epoch);
   });
 }
 /**
  * Owner sign-in with the website account: the server verifies the Supabase access token,
  * links this owner's club, registers the device and opens an owner session in one step.
  * The Supabase token is used once here and never stored.
  */
 async ownerSignIn(endpoint:string,accessToken:string,options:DeviceLabels&{keepLocal?:boolean}={}){
   await this.serial(async()=>{
     await this.refreshConnectivity();
     if(this.networkAvailable===false) throw new Error('No network connection. Your local data is saved.');
     const epoch=this.networkEpoch;
     const url=new URL(endpoint);
     const proClubId=options.proClubId??this.data.proClubId;
     if (url.protocol!=='https:' && !['localhost','127.0.0.1','10.0.2.2'].includes(url.hostname)) throw new Error('Use an HTTPS server.');
     url.pathname='/api/device-sync/owner'; url.search=''; url.hash='';
     let response:Response;
     try{response=await this.transport(url.toString(),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+accessToken},body:JSON.stringify({deviceId:this.data.deviceId,...(options.deviceName?{deviceName:options.deviceName}:{}),...(options.model?{model:options.model}:{}),...(options.appVersion?{appVersion:options.appVersion}:{}),...(proClubId?{proClubId}:{})}),signal:AbortSignal.timeout(20000)});}
     catch{throw new Error('Can’t reach the CueCloud server. Check your connection and try again.');}
     const remote=await response.json().catch(()=>({}));
     if(!response.ok)throw new Error(remote.error||'Owner sign-in failed. Try again.');
     if((remote.proClubId??undefined)!==proClubId)throw new Error('CueCloud returned a different club. The records on this phone are saved.');
     const next=structuredClone(this.data);
     const sameClub=next.clubId===remote.clubId;
     // Moving a Free club to the cloud: the server club is brand new (revision 0), so this phone's saved changes ARE the club.
     // Keep the state and the outbox and upload them event by event. Anything else (a club that already has history) is never merged here.
     // The one exception: the club was already set up before this sign-in (the owner used it on the website) and this phone only has its
     // two empty starter tables (every price 0, no games or bills). There is nothing on the phone to keep, so the club's tables win.
     const emptyStarter=next.state.tables.every(t=>Object.values(t.rates).every(rate=>rate===0))&&!next.state.logs.length&&!next.state.sessions.length&&!next.state.sessionHistory?.length&&!next.state.ledger?.length;
     const adoptClub=remote.clubExisted===true&&emptyStarter&&Array.isArray(remote.state?.tables)&&remote.state.tables.length>0;
     const keepLocal=!!options.keepLocal&&!sameClub&&remote.revision===0&&next.pending.length>0&&!adoptClub;
     if(keepLocal){
       next.staff=emptyStaffCache();delete next.review;next.uploadTotal=next.pending.length;
     }else if(!sameClub){
       // Keep everything from the previous club in the local archive before switching.
       if(!adoptClub&&(next.state.tables.length||next.pending.length))next.archives.push({at:new Date().toISOString(),clubId:next.clubId,state:structuredClone(next.state),pending:structuredClone(next.pending)});
       next.staff=emptyStaffCache();next.state=remote.state;next.pending=[];delete next.review;
     }else if(!next.pending.length)next.state=remote.state;
     if(options.deviceName)next.deviceName=options.deviceName;
     this.remember(next,remote.state);
     url.pathname='/api/device-sync';
     delete next.retainedOwnerId;delete next.cloudPaused;
     if (remote.proClubId) next.proClubId=remote.proClubId;
     else delete next.proClubId;
     next.endpoint=url.toString();next.token=remote.deviceToken;next.clubId=remote.clubId;next.revision=remote.revision;
     const grant=remote.session as StaffGrant;
     next.staff!.required=true;next.staff!.sessions[grant.id]={...grant,token:remote.staffToken};next.staff!.current=grant.id;
     if (options.keepLocal && (keepLocal || sameClub)) {
       for (const event of next.pending) if (!event.actor) next.staff!.legacyApprovals[event.id]=grant.user.id;
     }
     pruneStaff(next.staff!,next.pending);
     next.error='';next.lastSync=new Date().toISOString();
     await this.persist(next);this.connected=this.canConnect(epoch);
   });
   await this.sync();
 }
 /** Records the Free-tier owner on this device. Club data stays as it is. */
 async setAccount(account:LocalAccount){
   await this.serial(async()=>{
     const next=structuredClone(this.data);
     if(next.accountUserId&&next.accountUserId!==account.userId){
       // Another owner's club is on this phone: keep it in the local archive, start empty.
       if(next.state.tables.length||next.state.logs.length||next.pending.length)next.archives.push({at:new Date().toISOString(),clubId:next.clubId,state:structuredClone(next.state),pending:structuredClone(next.pending)});
       const id=crypto.randomUUID();next.clubId='local-'+id;next.state=emptyState();next.pending=[];next.revision=0;delete next.review;
     }
     next.account={...account};next.accountUserId=account.userId;
     // Edits made on this phone win over the name the sign-in returns.
     if(next.profile?.userId===account.userId)Object.assign(next.account,{clubName:next.profile.clubName,city:next.profile.city,address:next.profile.address});
     await this.persist(next);
   });
 }
 /** Club profile edited in Settings. Only touches the local account record, never club events. */
 async updateProfile(profile:{clubName:string;city:string;address:string}){
   await this.serial(async()=>{
     const next=structuredClone(this.data);
     if(!next.account)throw new Error('Sign in first.');
     const clubName=profile.clubName.trim(),city=profile.city.trim().slice(0,60),address=profile.address.trim().slice(0,160);
     if(clubName.length<2||clubName.length>80)throw new Error('Enter your club name (2 to 80 characters).');
     Object.assign(next.account,{clubName,city,address});
     next.profile={userId:next.account.userId,clubName,city,address};
     await this.persist(next);
   });
 }
 /** Signs the owner out of this phone. Club data stays on the device for the next sign-in. */
 async clearAccount(){
   await this.serial(async()=>{const next=structuredClone(this.data);delete next.account;await this.persist(next);});
 }
 sync():Promise<void> {
   if (!this.syncInFlight) this.syncInFlight = this.drainOutbox().finally(()=>{ this.syncInFlight=null; });
   return this.syncInFlight;
 }
 private async drainOutbox() {
   // Release the repository queue after every event so local edits can run during large uploads.
   while (await this.serial(()=>this.syncOne())) { /* Drain until caught up or interrupted. */ }
 }
 private async syncOne():Promise<boolean> {
   if (!this.data.endpoint) return false;
   await this.refreshConnectivity();
   if(this.networkAvailable===false) {
     if(!this.data.error.startsWith('Conflict')) await this.persist({...this.data,error:'No network connection. Local data is saved.'});
     this.emit();return false;
   }
   try {
     // One event per transaction. Retrying after a lost response uses the same event ID.
     const epoch=this.networkEpoch;
     const event=this.data.pending[0];
     const credential=eventStaff(this.data.staff!,event);
     const reviewer=activeStaff(this.data.staff!);
     const reviewed=!!event&&reviewer?.user.role==='owner'&&this.data.review?.ownerId===reviewer.user.id&&this.data.review.ids.includes(event.id);
     const needsSignIn=!!event&&this.data.staff!.required&&!credential;
     const response=await this.transport(this.data.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.data.token,...(credential?{'X-Cue-Staff-Token':credential.token}:{}),...(reviewed?{'X-Cue-Review-Token':reviewer!.token}:{})},body:JSON.stringify({protocol:3,deviceId:this.data.deviceId,events:event&&!needsSignIn?[event]:[],approveLegacy:!!event&&!event.actor&&!!credential,...(reviewed?{reviewRevision:this.data.review!.revision}:{})}),signal:AbortSignal.timeout(15000)});
     if(response.status===401||response.status===403){
       const body=await response.json(),next=structuredClone(this.data);
       if(String(body.code).startsWith('STAFF')||body.code==='LEGACY_REVIEW')next.staff!.required=true;
       if(body.code==='DEVICE_REQUIRED')delete next.retainedOwnerId;
       if(body.code==='STAFF_EXPIRED'&&credential)next.staff!.sessions[credential.id].invalid=true;
       if(body.code==='REVIEW_EXPIRED'&&reviewer)next.staff!.sessions[reviewer.id].invalid=true;
       await this.persist(next);
       throw new Error('Access: '+(body.error||'Sign in again. Local changes are preserved.'));
     }
     if (response.status===402) {
       const body=await response.json().catch(()=>({}));
       const next=structuredClone(this.data);
       if (body.retainedDevice && body.plan?.ownerId === next.account?.userId && next.account) next.retainedOwnerId=next.account.userId;
       else delete next.retainedOwnerId;
       this.rememberPlan(body.plan);
       next.cloudPaused=true;
       this.connected=false;
       next.error=body.error || 'Cloud sync is paused. Your changes stay on this phone.';
       await this.persist(next);
       return false;
     }
     if (response.status===409) throw new Error('Conflict: another device changed the club. Local changes are preserved; review before adopting the server state.');
     if (!response.ok) throw new Error('Sync unavailable ('+response.status+'). Local data is saved.');
     const remote=await response.json(), next=structuredClone(this.data);
     this.rememberPlan(remote.plan);
     delete next.retainedOwnerId;delete next.cloudPaused;
     if (needsSignIn) {
       next.error=event?.actor?'Access: Sign in as '+event.actor.name+' to upload their preserved changes.':'Access: An owner must review earlier unsigned changes.';
       this.connected=false;
       await this.persist(next);
       return false;
     }
     if (event) { if (!remote.acknowledged?.includes(event.id)) throw new Error('Server did not acknowledge this change'); next.pending.shift(); }
     next.revision=remote.revision;
     this.remember(next,remote.state);
     this.offlineSince=null;
     if(!next.pending.length)delete next.uploadTotal;
     if(next.review){next.review.revision=remote.revision;next.review.ids=next.review.ids.filter(id=>next.pending.some(e=>e.id===id));if(!next.review.ids.length)delete next.review;}
     if (!next.pending.length&&remote.state) next.state=remote.state;
     next.staff!.required=next.staff!.required||remote.staffRequired===true;
     if(credential&&remote.staffSession&&next.staff!.sessions[credential.id])next.staff!.sessions[credential.id]={...next.staff!.sessions[credential.id],...remote.staffSession};
     pruneStaff(next.staff!,next.pending);
     next.error=''; next.lastSync=new Date().toISOString();
     await this.persist(next); this.connected=this.canConnect(epoch);
   } catch(error) {
     this.connected=false;
     const message=error instanceof Error?error.message:'Sync failed. Local data is saved.';
     if(!message.startsWith('Access')&&!message.startsWith('Conflict'))this.offlineSince??=new Date().toISOString();
     await this.persist({...this.data,error:message});
   }
   this.emit();
   return !this.data.error && this.data.pending.length > 0 && this.canConnect();
 }
 private async staffFetch(payload?:Record<string,unknown>,token:string|null|undefined=activeStaff(this.data.staff!)?.token){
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
 async listPinStaff(){
   return this.serial(async()=>{
     const {staff}=await this.staffFetch({action:'pin-directory'});
     return staff as {id:string;name:string;role:string}[];
   });
 }
 signIn(username:string,password:string){return this.startStaffSession({action:'login',username,password});}
 signInWithPin(staffId:string,pin:string){return this.startStaffSession({action:'pin-login',staffId,pin});}
 private async startStaffSession(payload:Record<string,unknown>){
   await this.serial(async()=>{
     const result=await this.staffFetch(payload,null);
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
     const next=structuredClone(this.data);next.staff!.current=null;delete next.retainedOwnerId;pruneStaff(next.staff!,next.pending);
     await this.persist(next);
   });
 }
 async accountAction(input:Record<string,unknown>){
   if(input.action==='shift-close')await this.sync();
   return this.serial(async()=>{
    if(input.action==='shift-close'){
     const actor=activeStaff(this.data.staff!)?.user.id;
     if(this.data.pending.some(event=>event.actor?.id===actor))throw new Error('Upload this shift’s waiting changes before closing it.');
    }
    const result=await this.staffFetch(input);
    const current=activeStaff(this.data.staff!);
    if(input.action==='change-password'||input.action==='revoke-session'&&input.sessionId===current?.id){
     const next=structuredClone(this.data);if(next.staff!.current)next.staff!.sessions[next.staff!.current].invalid=true;next.staff!.current=null;
     pruneStaff(next.staff!,next.pending);await this.persist(next);
    }
    return result;
   });
 }
 private async cloudFetch<T>(path:string,method:'GET'|'POST'|'PUT'='GET',body?:object):Promise<T>{
   const staff=activeStaff(this.data.staff!);
   if(staff?.user.role!=='owner'||!this.data.endpoint)throw new Error('Sign in as the owner of a connected club.');
   await this.refreshConnectivity();
   if(!this.canConnect())throw new Error('Connect to CueCloud and try again.');
   const url=new URL(this.data.endpoint);
   url.pathname='/api/pro/'+path;
   const response=await this.transport(url.toString(),{
     method,cache:'no-store',headers:{Authorization:'Bearer '+this.data.token,'X-Cue-Device-Id':this.data.deviceId,'X-Cue-Staff-Token':staff.token,...(body?{'Content-Type':'application/json'}:{})},
     ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000),
   });
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||'CueCloud could not complete this request.');
   return result as T;
 }
 listCloudBackups(){return this.serial(()=>this.cloudFetch<{revision:number;backups:CloudBackup[]}>('backups'));}
 createCloudBackup(){
   return this.serial(()=>{
     if(this.data.pending.length)throw new Error('Upload waiting changes before backing up.');
     return this.cloudFetch<{backup:CloudBackup}>('backups','POST');
   });
 }
 restoreCloudBackup(id:string,expectedRevision:number){
   return this.serial(async()=>{
     if(this.data.pending.length)throw new Error('Upload waiting changes before restoring.');
     if(expectedRevision!==this.data.revision)throw new Error('The club changed. Refresh the backup list before restoring.');
     const next=structuredClone(this.data);
     next.archives.push({at:new Date().toISOString(),clubId:next.clubId,state:structuredClone(next.state),pending:[]});
     await this.persist(next);
     const restored=await this.cloudFetch<{clubId:string;state:State;revision:number}>('backups/'+encodeURIComponent(id)+'/restore','POST',{expectedRevision});
     if(restored.clubId!==next.clubId||restored.revision!==expectedRevision+1||!restored.state)throw new Error('Unexpected restore response. The local archive is saved.');
     const adopted=structuredClone(this.data);
     adopted.state=restored.state;adopted.revision=restored.revision;adopted.lastSync=new Date().toISOString();adopted.error='';
     this.remember(adopted,restored.state);
     await this.persist(adopted);
   });
 }
 getSummary(){return this.serial(()=>this.cloudFetch<{settings:SummarySettings}>('summary'));}
 updateSummary(settings:SummarySettings){return this.serial(()=>this.cloudFetch<{settings:SummarySettings}>('summary','PUT',settings));}
 previewSummary(){return this.serial(()=>this.cloudFetch<{text:string;sendAt:string;delivery:string}>('summary/preview'));}
 testSummary(){return this.serial(()=>this.cloudFetch<{status:string}>('summary/test','POST'));}
 private async conflictSnapshot(){
   const owner=activeStaff(this.data.staff!);
   if(owner?.user.role!=='owner')throw Error('An owner must review conflicting work.');
   await this.refreshConnectivity();if(!this.canConnect())throw Error('Connect to review the server copy.');
   const response=await this.transport(this.data.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.data.token,'X-Cue-Staff-Token':owner.token},body:JSON.stringify({protocol:3,deviceId:this.data.deviceId,events:[],inspectEvents:this.data.pending}),signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error('Conflict review unavailable ('+response.status+'). Saved changes are preserved.');
   const remote=await response.json();
   if(remote.clubId!==this.data.clubId||!remote.state)throw Error('Wrong club response; no local changes made.');
   return {remote,owner};
 }
 async reviewConflict(){
   return this.serial(async()=>{const {remote}=await this.conflictSnapshot();return {state:remote.state as State,revision:remote.revision as number,applied:remote.applied as string[],pending:structuredClone(this.data.pending),local:this.read()};});
 }
 async resolveConflict(revision:number,choices:Record<string,ReviewChoice>,reason:string){
   await this.serial(async()=>{
    if(reason.trim().length<3||reason.trim().length>300)throw Error('Explain this review in 3–300 characters.');
    const {remote,owner}=await this.conflictSnapshot();
    if(remote.revision!==revision)throw Error('Server changed since review. Refresh the comparison and review again.');
    const resolved=reconcile(remote.state,this.data.pending,remote.applied,choices,this.data.deviceId);
    await this.staffFetch({action:'record-review',revision,reason:reason.trim(),archivedIds:this.data.pending.filter(e=>!remote.applied.includes(e.id)&&choices[e.id]==='archive').map(e=>e.id),retriedIds:resolved.pending.map(e=>e.id)});
    const next=structuredClone(this.data);
    next.archives.push({at:new Date().toISOString(),clubId:next.clubId,state:structuredClone(next.state),pending:structuredClone(next.pending),review:{by:owner.user.name,reason:reason.trim(),choices,applied:remote.applied}} as Checkpoint['archives'][number]);
    next.state=resolved.state;next.pending=resolved.pending;next.revision=revision;next.error='';this.remember(next,remote.state);
    next.review={ownerId:owner.user.id,ids:resolved.pending.map(e=>e.id),revision};
    pruneStaff(next.staff!,next.pending);await this.persist(next);
   });
   await this.sync();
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
 /**
  * Free to Pro: signs the owner in on this phone with the club's saved changes kept, then uploads them. The owner just proved
  * who they are and chose to move the club to the cloud, so that is also the review the server asks for before it accepts
  * changes made before anyone was signed in. Nothing is archived or merged; a club with history on the server is never overwritten.
  */
 async upgradeToCloud(endpoint:string,accessToken:string,labels:DeviceLabels={}){
   await this.ownerSignIn(endpoint,accessToken,{...labels,keepLocal:true});

 }
 /** Signs this phone out of the cloud club. Club data and any saved changes stay on the phone; only the server link and sign-ins end. */
 async unlink(){
   await this.serial(async()=>{
     const next=structuredClone(this.data);
     next.endpoint='';next.token='';next.staff=emptyStaffCache();delete next.retainedOwnerId;delete next.cloudPaused;next.error='';delete next.review;delete next.uploadTotal;
     this.connected=false;this.offlineSince=null;
     await this.persist(next);
   });
 }
 /** The name shown for this phone. Only a label on this phone; the server copy is renamed through /api/pro/devices. */
 async nameThisDevice(name:string){
   await this.serial(async()=>{const next=structuredClone(this.data);next.deviceName=name.trim().slice(0,40);await this.persist(next);});
 }
 async adoptServer() {
   return this.serial(async()=>{
     if (!this.data.endpoint) throw new Error('Pair the device first');
     await this.refreshConnectivity();
     if(this.networkAvailable===false) throw new Error('Connect before adopting server data.');
     const staff=activeStaff(this.data.staff!);
     if(this.data.staff!.required)throw new Error('Use Compare pending changes and record the Owner’s review choices.');
     const response=await this.transport(this.data.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.data.token,...(staff?{'X-Cue-Staff-Token':staff.token}:{})},body:JSON.stringify({protocol:3,deviceId:this.data.deviceId,events:[]}),signal:AbortSignal.timeout(15000)});
     if (!response.ok) throw new Error('Cannot read server state');
     const remote=await response.json(), next=structuredClone(this.data);
     next.archives.push({at:new Date().toISOString(),clubId:next.clubId,state:structuredClone(next.state),pending:structuredClone(next.pending)});
     if(!remote.state)throw new Error('Sign in before adopting server data.');
     next.state=remote.state; next.pending=[]; delete next.review; next.revision=remote.revision; next.error=''; next.lastSync=new Date().toISOString();
     this.remember(next,remote.state);
     pruneStaff(next.staff!,next.pending);
     await this.persist(next);
   });
 }
}
