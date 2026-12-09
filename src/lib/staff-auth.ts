import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import type { Prisma, DeviceSyncDevice, DeviceSyncStaff } from '../generated/client';
import { prisma } from './prisma';
import { digest } from './device-sync';
import { isStaffRole, type StaffGrant, type StaffIdentity } from '../core/staff-access';

export const staffHeaders={'Cache-Control':'no-store','Access-Control-Allow-Origin':'https://localhost','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Cue-Staff-Token, X-Cue-Device-Id, X-Cue-Review-Token','Access-Control-Allow-Methods':'GET, POST, OPTIONS',Vary:'Origin'};
export class AccessError extends Error {
 constructor(public status:number,public code:string,message:string){super(message);}
}
export function accessResponse(error:unknown){
 const databaseError=error as {code?:string;meta?:{target?:unknown}};
 if(databaseError?.code==='P2002'&&Array.isArray(databaseError.meta?.target)&&databaseError.meta.target.includes('username'))error=new AccessError(409,'USERNAME_TAKEN','That username is already used in this club. Choose another.');
 return Response.json({error:error instanceof AccessError?error.message:'Request rejected',code:error instanceof AccessError?error.code:'REJECTED'},{status:error instanceof AccessError?error.status:400,headers:staffHeaders});
}
export async function deviceFor(request:Request,id?:unknown){
 const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
 if(!token||token.length>256)throw new AccessError(401,'DEVICE_REQUIRED','Register this device first.');
 const device=await prisma.deviceSyncDevice.findUnique({where:{tokenHash:digest(token)}});
 if(!device||device.revoked||(id!==undefined&&device.id!==id))throw new AccessError(401,'DEVICE_REQUIRED','Device access was rejected.');
 return device;
}
type StaffDb=Pick<Prisma.TransactionClient,'deviceSyncStaffSession'>;
export async function staffFor(db:StaffDb,device:DeviceSyncDevice,token:string|null){
 if(!token||token.length>256)throw new AccessError(401,'STAFF_REQUIRED','Staff sign-in is required.');
 const session=await db.deviceSyncStaffSession.findUnique({where:{tokenHash:digest(token)},include:{staff:true}});
 if(!session||session.deviceId!==device.id||session.staff.clubId!==device.clubId||session.revoked||session.staff.disabled||session.authVersion!==session.staff.authVersion||session.expiresAt.getTime()<=Date.now()||!isStaffRole(session.staff.role)){
  throw new AccessError(401,'STAFF_EXPIRED','Sign in again. Your local changes are preserved.');
 }
 return session;
}
export function publicStaff(staff:Pick<DeviceSyncStaff,'id'|'username'|'name'|'role'>):StaffIdentity{
 if(!isStaffRole(staff.role))throw new AccessError(403,'ROLE_REJECTED','This staff role is not supported.');
 return {id:staff.id,username:staff.username,name:staff.name,role:staff.role};
}
export function publicGrant(session:{id:string;staff:DeviceSyncStaff;expiresAt:Date}):StaffGrant{
 return {id:session.id,user:publicStaff(session.staff),expiresAt:session.expiresAt.toISOString()};
}
export function username(value:unknown){
 if(typeof value!=='string'||! /^[a-z0-9][a-z0-9._-]{2,39}$/.test(value.trim().toLowerCase()))throw new AccessError(400,'INVALID_USERNAME','Use a username of 3–40 letters, digits, dots, dashes or underscores.');
 return value.trim().toLowerCase();
}
function passwordValue(value:unknown):asserts value is string{
 if(typeof value!=='string'||value.length<12||value.length>128)throw new AccessError(400,'INVALID_PASSWORD','Use a password of 12–128 characters.');
}
async function derive(password:string,salt:Buffer){
 return new Promise<Buffer>((resolve,reject)=>scryptCallback(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},(error,key)=>error?reject(error):resolve(key)));
}
export async function hashPassword(value:unknown){
 passwordValue(value);const salt=randomBytes(16),key=await derive(value,salt);
 return 'scrypt-v1$'+salt.toString('hex')+'$'+key.toString('hex');
}
export async function verifyPassword(value:unknown,stored:string|undefined){
 const valid=typeof value==='string'&&value.length>=12&&value.length<=128;
 const parts=stored?.split('$');
 const format=parts?.length===3&&parts[0]==='scrypt-v1'&&/^[a-f0-9]{32}$/.test(parts[1])&&/^[a-f0-9]{128}$/.test(parts[2]);
 // Unknown/disabled usernames still pay the same password-work cost.
 const key=await derive(valid?value as string:'invalid-password-value',format?Buffer.from(parts![1],'hex'):Buffer.alloc(16));
 return !!valid&&!!format&&timingSafeEqual(key,Buffer.from(parts![2],'hex'));
}
export function displayName(value:unknown){
 if(typeof value!=='string'||value.trim().length<2||value.trim().length>80)throw new AccessError(400,'INVALID_NAME','Use a staff name of 2–80 characters.');
 return value.trim();
}
