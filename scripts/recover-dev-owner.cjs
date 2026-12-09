// Explicit, local DEV-only administrator-assisted recovery. Never prints the new password.
const fs=require('node:fs'),path=require('node:path'),{randomBytes}=require('node:crypto');
const storage=require('./sync-dev-storage.cjs');
async function main(){
 const [flag,username,...words]=process.argv.slice(2),reason=words.join(' ').trim();
 if(flag!=='--confirm'||!username||reason.length<10||reason.length>300)throw Error('Use --confirm <owner-username> <reason of 10–300 characters>. All owner sessions will be revoked.');
 const config=storage.configuration(),file=path.join(storage.home,'staff-test-accounts.json'),accounts=JSON.parse(fs.readFileSync(file,'utf8'));
 if(accounts.scope!=='cue-staff-development'||accounts.owner.username!==username)throw Error('Only the configured local development owner can be recovered with this utility.');
 const headers={Authorization:'Bearer '+config.admin,'Content-Type':'application/json'};
 const report=await fetch('http://127.0.0.1:3101/api/device-sync/admin',{headers,signal:AbortSignal.timeout(15000)});
 if(!report.ok)throw Error('Local development administrator is unavailable.');
 const club=(await report.json()).find(c=>c.id===accounts.clubId);if(!club)throw Error('Configured development club was not found.');
 const password=randomBytes(24).toString('base64url'),out=path.join(storage.home,'owner-recovery-'+Date.now()+'.json');
 fs.writeFileSync(out,JSON.stringify({scope:'cue-staff-development',username,password}),{flag:'wx',mode:0o600});
 const response=await fetch('http://127.0.0.1:3101/api/device-sync/admin/staff',{method:'POST',headers,body:JSON.stringify({action:'recover-owner',clubId:club.id,username,password,reason,expectedRevision:club.revision}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('Recovery was rejected; current accounts were not reset by this utility.');
 accounts.owner.password=password;
 const temporary=file+'.recovery.tmp';fs.writeFileSync(temporary,JSON.stringify(accounts),{mode:0o600});fs.renameSync(temporary,file);
 console.log('Owner recovered; all prior Owner sessions revoked. New development password is in the protected local file: '+out);
}
main().catch(e=>{console.error('DEV recovery: '+e.message);process.exitCode=1;});
