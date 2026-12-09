import { randomUUID } from 'node:crypto';
import type { Prisma } from '../generated/client';
export function accessAudit(tx:Prisma.TransactionClient,clubId:string,actorId:string|null,deviceId:string|null,action:string,targetId:string|null=null,details:Record<string,unknown>={}){
 // Only call with explicit non-secret metadata. No request bodies, tokens or password hashes.
 return tx.deviceSyncAccessAudit.create({data:{id:randomUUID(),clubId,actorId,deviceId,action,targetId,details:JSON.parse(JSON.stringify(details))}});
}
