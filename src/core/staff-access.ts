import type { Operation } from './club-sync';
export const staffRoles=['owner','manager','staff'] as const;
export type StaffRole=typeof staffRoles[number];
export interface StaffIdentity {id:string;username:string;name:string;role:StaffRole}
export interface StaffGrant {id:string;user:StaffIdentity;expiresAt:string}
export function isStaffRole(value:unknown):value is StaffRole{return staffRoles.includes(value as StaffRole);}
export function mayManageStaff(role:StaffRole){return role==='owner';}
export function mayViewReports(role:StaffRole){return role==='owner'||role==='manager';}
export function mayConfigureClub(role:StaffRole){return role==='owner'||role==='manager';}
export function mayPerform(role:StaffRole,operation:Operation){
 return operation.kind==='settings'||operation.kind==='handover'||operation.kind==='finance'&&operation.action!=='collect'?mayConfigureClub(role):isStaffRole(role);
}
export function grantIsCurrent(grant:StaffGrant|undefined,now=Date.now()){
 return !!grant&&isStaffRole(grant.user.role)&&Number.isFinite(Date.parse(grant.expiresAt))&&Date.parse(grant.expiresAt)>now;
}
