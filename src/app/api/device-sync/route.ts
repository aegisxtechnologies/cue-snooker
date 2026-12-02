import { prisma } from '@/lib/prisma';
import { digest } from '@/lib/device-sync';
import { applyEvent, type State, type Event } from '@/core/club-sync';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={ 'Cache-Control':'no-store', 'Access-Control-Allow-Origin':'https://localhost', 'Access-Control-Allow-Headers':'Authorization, Content-Type', 'Access-Control-Allow-Methods':'POST, OPTIONS', Vary:'Origin' };
export async function OPTIONS() { return new Response(null,{status:204,headers}); }
export async function POST(request:Request) {
 try {
   const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
   if (!token || token.length>256) return Response.json({error:'Unauthorized'},{status:401,headers});
   const text=await request.text();
   if (text.length>1000000) return Response.json({error:'Request too large'},{status:413,headers});
   const body=JSON.parse(text);
   if (!Array.isArray(body.events) || body.events.length>1) throw new Error('Send at most one event');
   const device=await prisma.deviceSyncDevice.findUnique({where:{tokenHash:digest(token)}});
   if (!device || device.revoked || device.id!==body.deviceId) return Response.json({error:'Unauthorized'},{status:401,headers});
   const result=await prisma.$transaction(async tx=>{
     // Serialize every read/mutation per club; idempotency and state updates share the transaction.
     await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${device.clubId} FOR UPDATE`;
     const currentDevice=await tx.deviceSyncDevice.findUniqueOrThrow({where:{id:device.id}});
     if (currentDevice.revoked) throw new Error('Device revoked');
     await tx.deviceSyncDevice.update({where:{id:device.id},data:{lastSeen:new Date()}});
     const club=await tx.deviceSyncClub.findUniqueOrThrow({where:{id:device.clubId}});
     let state=club.state as unknown as State, revision=club.revision;
     const acknowledged:string[]=[];
     for (const event of body.events as Event[]) {
       const receipt=await tx.deviceSyncReceipt.findUnique({where:{clubId_eventId:{clubId:club.id,eventId:event.id}}});
       const hash=digest(JSON.stringify(event));
       if (receipt) {
         if (receipt.deviceId!==device.id || receipt.digest!==hash) throw new Error('Event ID already used');
         acknowledged.push(event.id); continue;
       }
       if (event.baseRevision!==revision) return {conflict:true};
       if (event.operation.kind==='handover') {
         const target=await tx.deviceSyncDevice.findUnique({where:{id:event.operation.nextDeviceId}});
         if (!target || target.revoked || target.clubId!==club.id) throw new Error('Target device is not registered to this club');
       }
       state=applyEvent(state,event,device.id); revision++;
       await tx.deviceSyncReceipt.create({data:{clubId:club.id,eventId:event.id,deviceId:device.id,digest:hash}});
       acknowledged.push(event.id);
     }
     await tx.deviceSyncClub.update({where:{id:club.id},data:{state:JSON.parse(JSON.stringify(state)),revision}});
     await tx.deviceSyncDevice.update({where:{id:device.id},data:{lastSeen:new Date()}});
     return {clubId:club.id,state,revision,acknowledged};
   });
   return Response.json(result,{status:'conflict' in result?409:200,headers});
 } catch { return Response.json({error:'Sync request rejected'},{status:400,headers}); }
}
