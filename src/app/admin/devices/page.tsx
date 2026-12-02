import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerComponentClient } from '@supabase/auth-helpers-nextjs';
import { overview } from '@/lib/device-sync';
import { stats, type State } from '@/core/club-sync';
import DeviceSyncReports from '@/components/club/DeviceSyncReports';
export const dynamic='force-dynamic';
export default async function DevicesPage() {
 const cookieStore=cookies();
 const supabase=createServerComponentClient({cookies:()=>cookieStore});
 const {data:{user}}=await supabase.auth.getUser();
 // Independent verified identity check; mock admin cookies never authorize this page.
 if (!process.env.SUPER_ADMIN_EMAIL || !user || user.email!==process.env.SUPER_ADMIN_EMAIL) redirect('/login');
 const clubs=await overview();
 return <div><h1 className="text-xl font-medium mb-4">Club devices & statistics</h1>
 <p className="text-textSecondary mb-4">Online means a check-in within 90 seconds while Cue is connected and active. Offline clubs may still be operating. Reload for current status. Values are device-reported, not audited accounts.</p>
 <p className="mb-4">{clubs.filter(c=>c.devices.some(d=>d.online)).length} clubs online · {clubs.flatMap(c=>c.devices).filter(d=>d.online).length} devices online</p>
 {clubs.map(club=>{const state=club.state as unknown as State, s=stats(state);return <section key={club.id} className="bg-primary border border-border rounded-lg p-4 mb-4">
 <h2 className="font-medium">{club.name}</h2><p>{s.tables} tables · {s.running} running · {s.games} games · PKR {s.revenue.toLocaleString()} recorded</p>
 <p className="text-textSecondary">Revision {club.revision} · {club.devices.filter(d=>d.online).length} devices online</p>
 <ul>{club.devices.map(device=><li key={device.id}>{device.id}: {device.online?'Online':device.revoked?'Revoked':'Offline / stale'} · Last seen {device.lastSeen?.toISOString() ?? 'Never'}</li>)}</ul>
 <div className="overflow-x-auto"><table className="w-full text-left mt-3"><thead><tr><th>Table</th><th>Status</th><th>Designated device</th><th>Recorded PKR</th></tr></thead><tbody>{state.tables.map(table=><tr key={table.id}><td>{table.name}</td><td>{state.sessions.some(s=>s.tableId===table.id)?'Running':'Idle'}</td><td>{table.ownerDeviceId}</td><td>{state.logs.filter(l=>l.tableId===table.id).reduce((n,l)=>n+l.cashAmount,0)}</td></tr>)}</tbody></table></div>
 <DeviceSyncReports state={state}/>
 </section>})}{!clubs.length && <p>No devices enrolled. Register devices using the protected device-sync admin API.</p>}</div>;
}
