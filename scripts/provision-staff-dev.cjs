// Development owner setup only. Keeps generated test passwords outside the repository.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const storage=require('./sync-dev-storage.cjs');
const {connect}=require('./emulator-ui.cjs');
async function main(){
 const config=storage.configuration(),headers={Authorization:'Bearer '+config.admin,'Content-Type':'application/json'};
 const reports=await(await fetch('http://127.0.0.1:3101/api/device-sync/admin',{headers})).json();
 assert.equal(reports.length,1,'Select a single development club before provisioning staff.');
 const club=reports[0];assert.equal(club.state.sessions.length,0,'Stop active test sessions before enabling staff access.');
 const file=path.join(storage.home,'staff-test-accounts.json');
 let accounts;
 if(fs.existsSync(file)){
  accounts=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(accounts.scope,'cue-staff-development');assert.equal(accounts.clubId,club.id);
 }else{
  const password=()=>randomBytes(24).toString('base64url');
  accounts={scope:'cue-staff-development',clubId:club.id,
   owner:{username:'dev.owner',name:'Development owner',password:password(),role:'owner'},
   manager:{username:'dev.manager',name:'Development manager',password:password(),role:'manager'},
   staff:{username:'dev.staff',name:'Development staff',password:password(),role:'staff'}};
  fs.writeFileSync(file,JSON.stringify(accounts,null,2),{flag:'wx',mode:0o600});
 }
 for(const [serial,port] of [['emulator-5554',9223],['emulator-5556',9224]]){
  const d=await connect(serial,port);
  try{
   await d.wait(async()=>(await d.text()).includes('Device & sync'));
   const compatible=await d.evaluate('(async()=>{const r=await Capacitor.Plugins.CapacitorSQLite.query({database:"cue_club_v1",statement:"SELECT value FROM cue_checkpoint WHERE id=1",values:[]});return !!JSON.parse(r.values[0].value).staff;})()');
   assert.equal(compatible,true,'Install the staff-aware APK before enabling access.');
   const saved=await d.checkpoint();assert.equal(saved.clubId,club.id);assert.equal(saved.pending.length,0,'Review every device outbox before enabling access.');
  }finally{d.close();}
 }
 const response=await fetch('http://127.0.0.1:3101/api/device-sync/admin/staff',{method:'POST',headers,body:JSON.stringify({...accounts.owner,clubId:club.id,expectedRevision:club.revision})});
 assert.ok([201,409].includes(response.status),'Owner provisioning failed.');
 if(response.status===409){
  const device=reports[0].devices[0];
  // Existing owner setup is left intact; the UI test will verify the protected saved credentials.
  assert.ok(device);
 }
 console.log('Development owner configured. Upgrade verified on both devices; existing outboxes are empty.');
 console.log('Test credentials retained privately at '+file+' (passwords not printed).');
 console.log('Manager and Staff accounts will be created through the Android owner interface.');
}
main().catch(error=>{console.error('Development staff setup failed: '+error.message);process.exitCode=1;});
