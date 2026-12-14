import AccountSecurity from './AccountSecurity';
import SignUpPanel from './SignUpPanel';
import OwnerSignIn from './OwnerSignIn';
import StaffPinSignIn from './StaffPinSignIn';
import { useEffect,useState,type FormEvent } from 'react';
import type { DurableClubRepository } from './durable-club';
import { mayManageStaff,type StaffRole } from '../../../src/core/staff-access';
type Member={id:string;username:string;name:string;role:string;disabled:boolean};
export default function StaffPanel({repository,manage=false,onShift}:{repository:DurableClubRepository;manage?:boolean;onShift?:()=>void}){
 const status=repository.status(),user=status.currentStaff;
 const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
 const [members,setMembers]=useState<Member[]>([]),[loaded,setLoaded]=useState(false),[selected,setSelected]=useState('');
 const [name,setName]=useState(''),[newUsername,setNewUsername]=useState(''),[newPassword,setNewPassword]=useState(''),[role,setRole]=useState<StaffRole>('staff'),[disabled,setDisabled]=useState(false);
 const [signingUp,setSigningUp]=useState(false),[ownerMode,setOwnerMode]=useState(false),[pinMode,setPinMode]=useState(false);
 useEffect(()=>{setMembers([]);setLoaded(false);setSelected('');setMessage('');},[user?.id]);
 const newClub=<p className="signup-switch">New club? <button type="button" className="link-button" onClick={()=>setSigningUp(true)}>Create an account</button></p>;
 if(!user&&signingUp)return <SignUpPanel onBack={()=>{setSigningUp(false);setOwnerMode(true);}}/>;
 const toOwner=<p className="signup-switch">Club owner? <button type="button" className="link-button" onClick={()=>setOwnerMode(true)}>Sign in with email</button></p>;
 const toStaff=status.paired&&status.staffRequired?<p className="signup-switch">Staff member? <button type="button" className="link-button" onClick={()=>setOwnerMode(false)}>Sign in with username</button></p>:<p className="signup-switch"><button type="button" className="link-button" onClick={()=>setOwnerMode(false)}>Not now</button></p>;
 if(!user&&pinMode)return <StaffPinSignIn repository={repository} onBack={()=>setPinMode(false)}/>;
 if(!user&&ownerMode)return <OwnerSignIn repository={repository} footer={<>{toStaff}{newClub}</>}/>;
 const act=async(fn:()=>Promise<unknown>,done='')=>{setBusy(true);setMessage('');setFailed(false);try{await fn();setMessage(done);}catch(error){setFailed(true);setMessage(error instanceof Error?error.message:'Request failed. Try again.');}finally{setBusy(false);setPassword('');setNewPassword('');}};
 const load=async()=>{setMembers(await repository.listStaff());setLoaded(true);};
 const pick=(id:string)=>{setSelected(id);const member=members.find(m=>m.id===id);setName(member?.name??'');setNewUsername(member?.username??'');setRole((member?.role as StaffRole)??'staff');setDisabled(member?.disabled??false);setNewPassword('');setMessage('');};
 if(!status.staffRequired)return <section className="staff-panel"><p className="text-textSecondary">{status.paired?'Staff access isn’t configured for this club yet.':'This device is working on its own. Sign in to share your club across devices.'}</p>{!status.paired&&<button type="button" className="staff-primary owner-cta" onClick={()=>setOwnerMode(true)}>Sign in to your club</button>}{newClub}</section>;
 if(!user)return <section className="staff-panel staff-signin" aria-label="Staff sign-in">
  <p>Use the staff account your owner created. Connect for sign-in; an existing session can continue permitted work offline for up to 12 hours.</p>
  <details><summary>Forgot your password?</summary><p>Ask an Owner to reset Staff or Manager access. If all Owners are locked out, the deployment administrator can verify the club and reset an Owner account. There is no automatic email recovery.</p></details>
  {status.error.startsWith('Access:')&&<p role="status">{status.error.slice(8)}</p>}
  <form className="staff-form" onSubmit={(event:FormEvent)=>{event.preventDefault();void act(()=>repository.signIn(username,password));}}>
   <label>Username<input aria-label="Staff username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={e=>setUsername(e.target.value)} required maxLength={40}/></label>
   <label>Password<input aria-label="Staff password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required maxLength={128}/></label>
   <button className="staff-primary" disabled={busy||!status.paired}>{busy?'Signing in…':'Sign in'}</button>
  </form>
  {!status.paired&&<p>Pair this device with your club before signing in.</p>}
  {status.pending>0&&<p>{status.pending} saved changes are waiting. Signing in won’t remove them.</p>}
  {message&&<p role="alert" className="text-redDark">{message}</p>}
  {status.paired&&<button className="staff-primary" onClick={()=>setPinMode(true)}>Use staff PIN</button>}
  {toOwner}
  {newClub}
 </section>;
 return <section className="staff-panel" aria-label="Staff access">
  <div className="staff-session"><div><strong>{user.name}</strong><span className="demo-tag">{user.role}</span><p>Session until {new Date(status.staffExpiresAt!).toLocaleString()}</p></div><button disabled={busy} onClick={()=>void act(()=>repository.signOut())}>Sign out</button></div>
  {onShift&&<button className="staff-primary" onClick={onShift}>My shift</button>}
  <AccountSecurity key={user.id+'-'+(manage?selected:'')} repository={repository} manage={manage&&user.role==='owner'} staffId={manage?selected:undefined} members={members}/>
  {message&&<p role={failed?'alert':'status'} className={failed?'text-redDark':'text-greenDark'}>{message}</p>}
  {user.role==='owner'&&status.legacyPending>0&&<details className="staff-review">
   <summary>Review {status.legacyPending} changes saved before staff sign-in</summary><p>These changes have no staff identity. Review the actions before approving their upload as the owner. Already acknowledged events won’t be counted again.</p>
   <pre>{JSON.stringify(repository.pendingLegacyChanges(),null,2)}</pre>
   <button disabled={busy} onClick={()=>{if(confirm('Approve these earlier unsigned changes for upload as this owner?'))void act(()=>repository.approveLegacyChanges());}}>Approve reviewed changes</button>
  </details>}
  {manage&&mayManageStaff(user.role)&&<section className="staff-management" aria-label="Manage staff">
   <h2>Staff accounts</h2><p>Owners manage accounts. Managers also manage tables, rates and reports. Staff operate tables and view history.</p>
   <button disabled={busy} onClick={()=>void act(load)}>{busy?'Loading…':loaded?'Refresh staff list':'Load staff accounts'}</button>
   {loaded&&<form className="staff-form" onSubmit={(event:FormEvent)=>{event.preventDefault();void act(async()=>{
    if(selected)await repository.manageStaff({action:'update',staffId:selected,role,disabled,...(newPassword?{password:newPassword}:{})});
    else await repository.manageStaff({action:'create',name,username:newUsername,role,password:newPassword});
    await load();
   },selected?'Account updated. That person must sign in again.':'Staff account created.');}}>
    <label>Account<select aria-label="Staff account" value={selected} onChange={e=>pick(e.target.value)}><option value="">Create a staff account</option>{members.map(m=><option value={m.id} key={m.id}>{m.name} · {m.role}{m.disabled?' · disabled':''}</option>)}</select></label>
    {!selected&&<><label>Name<input aria-label="New staff name" value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={80}/></label><label>Username<input aria-label="New staff username" autoCapitalize="none" autoComplete="off" spellCheck={false} value={newUsername} onChange={e=>setNewUsername(e.target.value)} required minLength={3} maxLength={40}/></label></>}
    <label>Role<select aria-label="Staff role" value={role} onChange={e=>setRole(e.target.value as StaffRole)}><option value="staff">Staff</option><option value="manager">Manager</option><option value="owner">Owner</option></select></label>
    <label>{selected?'Reset password (optional)':'Password'}<input aria-label="New staff password" type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={12} maxLength={128} required={!selected}/><span>Use 12–128 characters.</span></label>
    {selected&&<label className="staff-toggle"><input aria-label="Disable staff account" type="checkbox" checked={disabled} onChange={e=>setDisabled(e.target.checked)}/>Disable this account</label>}
    {selected&&<p>Changing a role, disabling an account or resetting its password ends that person’s server sessions. Offline copies learn the change when they reconnect; their queued work is preserved.</p>}
    <button className="staff-primary" disabled={busy}>{busy?'Saving…':selected?'Save staff account':'Create staff account'}</button>
   </form>}
  </section>}
 </section>;
}
