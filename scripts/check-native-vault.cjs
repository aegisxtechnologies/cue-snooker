const {connect}=require('./emulator-ui.cjs');
(async()=>{
 const d=await connect('emulator-5554',9223);
 try{
 const result=await d.evaluate(`(async()=>{
  const result={plugin:Capacitor.isPluginAvailable('CueNative'),checks:[]};
  try{const rows=await Capacitor.Plugins.CapacitorSQLite.query({database:'cue_club_v1',statement:'SELECT value FROM cue_checkpoint WHERE id=1',values:[]});const c=JSON.parse(rows.values[0].value);result.checkpoint={sealed:!!c.secretRef,redacted:c.token==='',logs:c.state.logs.length,pending:c.pending.length};}catch(e){result.checkpoint={error:String(e.message)};}
  for(const sql of ['PRAGMA secure_delete=ON;','PRAGMA synchronous=FULL;','PRAGMA wal_checkpoint(TRUNCATE);','VACUUM;']){
   try{if(sql.includes('secure_delete')||sql.includes('wal_checkpoint'))await Capacitor.Plugins.CapacitorSQLite.query({database:'cue_club_v1',statement:sql,values:[]});else await Capacitor.Plugins.CapacitorSQLite.execute({database:'cue_club_v1',statements:sql,transaction:false});result.checks.push({sql,ok:true});}catch(e){result.checks.push({sql,error:String(e.message)});}
  }
  try{const reference=crypto.randomUUID();await Capacitor.Plugins.CueNative.putSecret({reference,value:'vault-check-only'});const value=await Capacitor.Plugins.CueNative.getSecret({reference});result.vaultRoundtrip=value.value==='vault-check-only';}catch(e){result.vaultError=String(e.message);}
  return result;
 })()`);
 console.log(JSON.stringify(result));
 }finally{d.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
