import type { Event } from '../../../src/core/club-sync';
import { grantIsCurrent, type StaffGrant } from '../../../src/core/staff-access';
export interface SavedStaffSession extends StaffGrant { token:string; invalid?:boolean }
export interface StaffCache {required:boolean;current:string|null;sessions:Record<string,SavedStaffSession>;legacyApprovals:Record<string,string>}
export const emptyStaffCache=():StaffCache=>({required:false,current:null,sessions:{},legacyApprovals:{}});
export function activeStaff(cache:StaffCache){
 const session=cache.current?cache.sessions[cache.current]:undefined;
 return session&&!session.invalid&&grantIsCurrent(session)?session:undefined;
}
export function eventStaff(cache:StaffCache,event?:Event){
 if(!event)return activeStaff(cache);
 const id=event.actor?.id??cache.legacyApprovals[event.id];
 const sessions=Object.values(cache.sessions);
 const current=activeStaff(cache);
 return [current,...sessions].find(s=>s&&s.user.id===id&&!s.invalid&&grantIsCurrent(s)&&
  (!!event.actor||s.user.role==='owner'));
}
export function pruneStaff(cache:StaffCache,pending:Event[]){
 const users=new Set(pending.map(e=>e.actor?.id??cache.legacyApprovals[e.id]));
 for(const [id,session] of Object.entries(cache.sessions)){
  if(id!==cache.current&&(!users.has(session.user.id)||session.invalid||!grantIsCurrent(session)))delete cache.sessions[id];
 }
 const eventIds=new Set(pending.map(e=>e.id));
 for(const id of Object.keys(cache.legacyApprovals))if(!eventIds.has(id))delete cache.legacyApprovals[id];
}
