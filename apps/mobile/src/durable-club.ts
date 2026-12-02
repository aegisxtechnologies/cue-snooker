import { applyEvent, emptyState, type State, type Event, type Operation, type GameType } from '../../../src/core/club-sync';
import type { ClubRepository, ClubTable } from './club-repository';
import type { SqlDatabase } from './sqlite-store';
export interface Checkpoint {
 deviceId:string; clubId:string; revision:number; state:State; pending:Event[];
 endpoint:string; token:string; error:string; lastSync:string|null; archives: { at:string; state:State; pending:Event[] }[];
}
export class DurableClubRepository implements ClubRepository {
 private data!:Checkpoint;
 private chain:Promise<unknown> = Promise.resolve();
 private connected = false;
 private listeners = new Set<() => void>();
 constructor(private db:SqlDatabase, private transport:typeof fetch = fetch) {}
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
   return this;
 }
 private async persist(next:Checkpoint) {
   // A single SQLite transaction atomically commits operational data AND its outbox.
   await this.db.run('INSERT INTO cue_checkpoint(id,value) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value', [JSON.stringify(next)]);
   this.data = next; this.emit();
 }
 read() { return structuredClone(this.data.state); }
 archives() { return structuredClone(this.data.archives); }
 networkLost() { this.connected=false; this.emit(); }
 status() {
   const { deviceId,clubId,revision,pending,endpoint,error,lastSync,archives } = this.data;
   return { deviceId,clubId,revision,pending:pending.length,paired:!!endpoint,connected:this.connected,error,lastSync,conflicts:archives.length };
 }
 private change(operation:Operation) {
   return this.serial(async () => {
     if (this.data.error.startsWith('Conflict')) throw new Error('Resolve the sync conflict before editing.');
     const event:Event = { id:crypto.randomUUID(), deviceId:this.data.deviceId, baseRevision:this.data.revision + this.data.pending.length, occurredAt:new Date().toISOString(), offline:!this.connected, operation };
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
     const url=new URL(endpoint);
     if (url.protocol!=='https:' && !['localhost','127.0.0.1','10.0.2.2'].includes(url.hostname)) throw new Error('Use an HTTPS backend.');
     url.pathname='/api/device-sync'; url.search=''; url.hash='';
     // Check registration BEFORE changing the current local club.
     const response=await this.transport(url.toString(),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({deviceId:this.data.deviceId,events:[]}),signal:AbortSignal.timeout(15000)});
     if (!response.ok) throw new Error('Device registration failed. Check the backend and pairing token.');
     const remote=await response.json();
     const next=structuredClone(this.data);
     next.archives.push({at:new Date().toISOString(),state:next.state,pending:next.pending});
     const seedEmptyClub=remote.revision===0 && remote.state.tables.length===0 && next.revision===0;
     next.endpoint=url.toString(); next.token=token; next.clubId=remote.clubId;
     if (!seedEmptyClub) { next.state=remote.state; next.pending=[]; }
     next.revision=remote.revision; next.error=''; next.lastSync=new Date().toISOString();
     await this.persist(next); this.connected=true;
   });
 }
 async sync() {
   return this.serial(async()=>{
     if (!this.data.endpoint) return;
     try {
       // One event per transaction. Retrying after a lost response uses the same event ID.
       do {
         const event=this.data.pending[0];
         const response=await this.transport(this.data.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.data.token},body:JSON.stringify({deviceId:this.data.deviceId,events:event?[event]:[]}),signal:AbortSignal.timeout(15000)});
         if (response.status===409) throw new Error('Conflict: another device changed the club. Local changes are preserved; review before adopting the server state.');
         if (!response.ok) throw new Error('Sync unavailable ('+response.status+'). Local data is saved.');
         const remote=await response.json(), next=structuredClone(this.data);
         if (event) { if (!remote.acknowledged?.includes(event.id)) throw new Error('Server did not acknowledge this change'); next.pending.shift(); }
         next.revision=remote.revision;
         if (!next.pending.length) next.state=remote.state;
         next.error=''; next.lastSync=new Date().toISOString();
         await this.persist(next); this.connected=true;
       } while(this.data.pending.length);
     } catch(error) {
       this.connected=false;
       await this.persist({...this.data,error:error instanceof Error?error.message:'Sync failed. Local data is saved.'});
     }
     this.emit();
   });
 }
 async adoptServer() {
   return this.serial(async()=>{
     if (!this.data.endpoint) throw new Error('Pair the device first');
     const response=await this.transport(this.data.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.data.token},body:JSON.stringify({deviceId:this.data.deviceId,events:[]}),signal:AbortSignal.timeout(15000)});
     if (!response.ok) throw new Error('Cannot read server state');
     const remote=await response.json(), next=structuredClone(this.data);
     next.archives.push({at:new Date().toISOString(),state:next.state,pending:next.pending});
     next.state=remote.state; next.pending=[]; next.revision=remote.revision; next.error=''; next.lastSync=new Date().toISOString();
     await this.persist(next);
   });
 }
}
