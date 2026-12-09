// Reads the selected DEV emulator's native hierarchy; no app storage or credentials.
const {shell}=require('./emulator-ui.cjs');
const fs=require('node:fs'),path=require('node:path');
const serial=process.argv[2]||'emulator-5554',local=path.join(process.env.TEMP,'cue-native-screen.xml');
shell(serial,'shell','uiautomator','dump','/sdcard/cue-native-screen.xml');
shell(serial,'pull','/sdcard/cue-native-screen.xml',local);
const xml=fs.readFileSync(local,'utf8');
for(const node of xml.match(/<node\b[^>]*>/g)||[]){
 const attribute=key=>node.match(new RegExp('(?:^| )'+key+'="([^"]*)"'))?.[1]||'';
 if(attribute('password')==='true')continue;
 if(attribute('text')||attribute('clickable')==='true'||attribute('content-desc'))console.log(JSON.stringify({text:attribute('text'),description:attribute('content-desc'),id:attribute('resource-id'),bounds:attribute('bounds'),clickable:attribute('clickable'),focused:attribute('focused')}));
}
