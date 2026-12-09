// Local DEV storage only. Never accepts an arbitrary database URL or production container.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes,randomUUID,createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const home=path.join(process.env.LOCALAPPDATA||os.tmpdir(),'CueSyncDevelopment');
const configFile=path.join(home,'credentials.json'),backupDirectory=path.join(home,'backups');
const container='cue-sync-persistent-dev',volume='cue_sync_persistent_dev_data',database='cue_sync_dev';
function command(args,options={}){
 const r=spawnSync('docker',args,{maxBuffer:64*1024*1024,...options});
 if(r.status!==0)throw Error('Development Docker command failed: '+args[0]);
 return r.stdout;
}
function secureDirectory(){
 fs.mkdirSync(home,{recursive:true});
 if(process.platform==='win32'){
  const user=process.env.USERDOMAIN+'\\'+process.env.USERNAME;
  const r=spawnSync('icacls',[home,'/inheritance:r','/grant:r',user+':(OI)(CI)F','SYSTEM:(OI)(CI)F'],{stdio:'pipe'});
  if(r.status!==0)throw Error('Cannot restrict development credential directory');
 }
 fs.mkdirSync(backupDirectory,{recursive:true,mode:0o700});
}
function saveConfig(config){
 const tmp=configFile+'.'+randomUUID()+'.tmp';
 const fd=fs.openSync(tmp,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(config));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(tmp,configFile);
}
function configuration(){
 secureDirectory();
 if(!fs.existsSync(configFile)){
  command(['info','--format','{{.ServerVersion}}']);
  const existingVolume=spawnSync('docker',['volume','inspect',volume],{stdio:'pipe'});
  if(inspect(container)||existingVolume.status===0)throw Error('DEV credentials are missing for existing data; recover credentials.json instead of generating replacements');
  saveConfig({password:randomBytes(32).toString('hex'),admin:randomBytes(32).toString('hex')});
 }
 const config=JSON.parse(fs.readFileSync(configFile,'utf8'));
 if(typeof config.password!=='string'||config.password.length<32||typeof config.admin!=='string'||config.admin.length<32)throw Error('Invalid local development credentials; do not reset them');
 return config;
}
function inspect(name){
 const r=spawnSync('docker',['inspect',name],{encoding:'utf8'});
 if(r.status!==0)return null;
 return JSON.parse(r.stdout)[0];
}
function guard(name){
 if(![container,'cue-emulator-sync-dev'].includes(name))throw Error('Only Cue development containers are permitted');
 const info=inspect(name);if(!info)throw Error('Development container not found');
 if(info.Config.Image!=='postgres:16'||!info.Config.Env.includes('POSTGRES_DB='+database)||!info.Config.Env.includes('POSTGRES_USER=cue_dev'))throw Error('Unexpected development database');
 if(name===container&&(info.Config.Labels?.['com.aegisx.cue.scope']!=='sync-development'||!info.Mounts.some(m=>m.Name===volume&&m.Destination==='/var/lib/postgresql/data')))throw Error('Unexpected persistent DEV scope or volume');
 const binding=info.HostConfig.PortBindings['5432/tcp'];
 if(!binding?.some(b=>b.HostIp==='127.0.0.1'&&['35439','55439'].includes(b.HostPort)))throw Error('Database must be loopback-only on the Cue DEV port');
 return info;
}
function sql(name,statement,db=database){
 return command(['exec','-i',name,'psql','-X','-U','cue_dev','-d',db,'-v','ON_ERROR_STOP=1','-At'],{input:statement,encoding:'utf8'}).trim();
}
function fingerprint(name,db=database){
 // Ignore heartbeats, which may advance during a consistent pg_dump snapshot.
 const authTables=sql(name,"SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('DeviceSyncStaff','DeviceSyncStaffSession');",db)==='2';
 const auth=authTables?`,'staff',COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM "DeviceSyncStaff" s),'[]'::jsonb),'staffSessions',COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM "DeviceSyncStaffSession" s),'[]'::jsonb)`:'';
 const auditTable=sql(name,"SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name='DeviceSyncAccessAudit';",db)==='1';
 const audit=auditTable?`,'accessAudit',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM "DeviceSyncAccessAudit" a),'[]'::jsonb)`:'';
 const query=`SELECT jsonb_build_object(
 'clubs',COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) FROM "DeviceSyncClub" c),'[]'::jsonb),
 'devices',COALESCE((SELECT jsonb_agg(to_jsonb(d)-'lastSeen' ORDER BY d.id) FROM "DeviceSyncDevice" d),'[]'::jsonb),
 'receipts',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r."clubId",r."eventId") FROM "DeviceSyncReceipt" r),'[]'::jsonb)${auth}${audit})::text;`;
 return createHash('sha256').update(sql(name,query,db)).digest('hex');
}
function validatedBackup(file){
 const resolved=path.resolve(file);
 if(path.dirname(resolved)!==path.resolve(backupDirectory))throw Error('Backup must be in the protected DEV backup directory');
 const body=fs.readFileSync(resolved),meta=JSON.parse(fs.readFileSync(resolved+'.json','utf8'));
 if(body.subarray(0,5).toString()!=='PGDMP'||meta.scope!=='cue-sync-development'||meta.sha256!==createHash('sha256').update(body).digest('hex'))throw Error('Backup integrity check failed');
 return {body,meta,file:resolved};
}
function backup(name=container){
 configuration();guard(name);
 const before=fingerprint(name);
 const bytes=command(['exec',name,'pg_dump','-U','cue_dev','-d',database,'-Fc','--no-owner','--no-acl']);
 const after=fingerprint(name);
 if(before!==after)throw Error('Club data changed during backup; retry while devices are idle');
 if(bytes.subarray(0,5).toString()!=='PGDMP')throw Error('Invalid PostgreSQL archive');
 const file=path.join(backupDirectory,new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID()+'.dump');
 const temporary=file+'.partial',fd=fs.openSync(temporary,'wx',0o600);
 try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 fs.renameSync(temporary,file);
 const meta={scope:'cue-sync-development',createdAt:new Date().toISOString(),sha256:createHash('sha256').update(bytes).digest('hex'),fingerprint:before};
 fs.writeFileSync(file+'.json',JSON.stringify(meta,null,2),{flag:'wx',mode:0o600});
 return file;
}
async function ready(){
 for(let i=0;i<60;i++){
  const r=spawnSync('docker',['exec',container,'pg_isready','-U','cue_dev','-d',database],{stdio:'pipe'});
  if(r.status===0)return;await new Promise(r=>setTimeout(r,1000));
 }throw Error('Development PostgreSQL did not become ready');
}
async function prepare(){
 const config=configuration();let info=inspect(container);
 if(!info){
  command(['run','-d','--name',container,'--label','com.aegisx.cue.scope=sync-development','--restart','unless-stopped','-p','127.0.0.1:35439:5432','-v',volume+':/var/lib/postgresql/data','-e','POSTGRES_USER=cue_dev','-e','POSTGRES_DB='+database,'-e','POSTGRES_PASSWORD='+config.password,'postgres:16']);
 }else{
  guard(container);
  if(info.Config.Labels?.['com.aegisx.cue.scope']!=='sync-development'||!info.Mounts.some(m=>m.Name===volume&&m.Destination==='/var/lib/postgresql/data'))throw Error('Unexpected persistent volume or scope');
  if(!info.State.Running)command(['start',container]);
 }
 await ready();guard(container);
 const count=Number(sql(container,"SELECT count(*) FROM information_schema.tables WHERE table_schema='public';"));
 if(count===0&&config.initialized)throw Error('Previously initialized DEV database is empty; recover a verified backup explicitly instead of rolling back to the migration snapshot');
 if(count===0&&config.bootstrapBackup){
  const archive=validatedBackup(config.bootstrapBackup);
  command(['exec','-i',container,'pg_restore','-U','cue_dev','-d',database,'--no-owner','--no-acl','--exit-on-error'],{input:archive.body});
  if(fingerprint(container)!==archive.meta.fingerprint)throw Error('Migrated data verification failed; preserve the backup');
 }
 if(count>0||config.bootstrapBackup){config.initialized=true;saveConfig(config);}
 const key=path.join(home,'https-key.pem'),cert=path.join(home,'https-cert.pem');
 for(const [target,source] of [[key,'cue-sync-dev-key.pem'],[cert,'cue-sync-dev-cert.pem']]){
  if(!fs.existsSync(target))fs.copyFileSync(path.join(process.env.TEMP,source),target,fs.constants.COPYFILE_EXCL);
 }
 return {password:config.password,admin:config.admin,key,cert,container};
}
async function verify(file,name=container){
 guard(name);const archive=validatedBackup(file),scratch='cue_restore_check_'+randomBytes(8).toString('hex');
 sql(name,'CREATE DATABASE '+scratch+';', 'postgres');
 try{
  command(['exec','-i',name,'pg_restore','-U','cue_dev','-d',scratch,'--no-owner','--no-acl','--exit-on-error'],{input:archive.body});
  if(fingerprint(name,scratch)!==archive.meta.fingerprint)throw Error('Restore fingerprint does not match backup');
  return {verified:true,sha256:archive.meta.sha256};
 }finally{sql(name,'DROP DATABASE '+scratch+';', 'postgres');}
}
function markInitialized(){const config=configuration();config.initialized=true;saveConfig(config);}
module.exports={prepare,backup,verify,fingerprint,container,home,backupDirectory,configuration,markInitialized};
if(require.main===module)(async()=>{
 const action=process.argv[2];
 if(action==='migrate-backup'){
  const file=backup('cue-emulator-sync-dev'),config=configuration();await verify(file,'cue-emulator-sync-dev');config.bootstrapBackup=file;saveConfig(config);
  console.log('Migration backup saved: '+file);
 }else if(action==='backup'){
  const file=backup();console.log('Backup saved: '+file);console.log(JSON.stringify(await verify(file)));
 }else if(action==='verify'){
  console.log(JSON.stringify(await verify(process.argv[3])));
 }else if(action==='rebind-port'){
  const info=guard(container),archive=validatedBackup(process.argv[3]);
  if(!['created','exited'].includes(info.State.Status))throw Error('Stop the DEV service before port recovery');
  // Only the stopped container is replaced. Never remove or restore over its data volume.
  command(['rm',container]);await prepare();
  if(fingerprint(container)!==archive.meta.fingerprint)throw Error('Data differs from the verified recovery backup; preserve volume and backups');
  console.log('PASS: DEV loopback port moved to 35439; original named volume and all staff/state/receipt records match the verified backup.');
 }else if(action==='recreate-test'){
  guard(container);const file=backup();await verify(file);const before=fingerprint(container);
  command(['stop',container]);command(['rm',container]);await prepare();
  if(fingerprint(container)!==before)throw Error('Data changed after container recreation; verified backup retained');
  console.log('PASS: replaced the DEV container; named volume retained state, device hashes and receipts. Backup restore also verified.');
 }else if(action==='restart-test'){
  guard(container);const before=fingerprint(container);command(['restart',container]);await ready();
  if(fingerprint(container)!==before)throw Error('Persistent data changed after restart');
  console.log('PASS: PostgreSQL restart preserved clubs, state, device credential hashes and event receipts.');
 }else throw Error('Use migrate-backup, backup, verify <file>, restart-test, recreate-test, or rebind-port <verified-backup>');
})().catch(e=>{console.error('DEV storage: '+e.message);process.exitCode=1;});
