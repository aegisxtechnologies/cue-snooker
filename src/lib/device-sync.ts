import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { prisma } from './prisma';
export const digest = (value:string) => createHash('sha256').update(value).digest('hex');
export function adminToken(request:Request) {
 const expected=process.env.CUE_SYNC_ADMIN_TOKEN;
 const given=request.headers.get('authorization')?.replace(/^Bearer /,'') ?? '';
 return !!expected && expected.length>=32 && timingSafeEqual(Buffer.from(digest(given)),Buffer.from(digest(expected)));
}
export const newDeviceToken = () => randomBytes(32).toString('base64url');
export async function overview() {
 const clubs=await prisma.deviceSyncClub.findMany({include:{devices:{select:{id:true,lastSeen:true,revoked:true}}}});
 const now=Date.now();
 return clubs.map(c=>({id:c.id,name:c.name,revision:c.revision,state:c.state,
   devices:c.devices.map(d=>({...d,online:!d.revoked && !!d.lastSeen && now-d.lastSeen.getTime()<90000})),
 }));
}
