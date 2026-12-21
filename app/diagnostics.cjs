'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const MAX_BYTES=20*1024*1024,KEEP_MS=7*24*60*60*1000;
const COMPONENTS=new Set(['app','browser','private','capture','updater','diagnostics']);
const EVENTS=new Set(['start','ready','stop','check','available','download','install','restart','success','failure','timeout','cancel','toggle','open','close','missing','permission','export','detailed','state']);
const MODULES=new Set(['main.cjs','backend.cjs','session-launch.cjs','private-chatgpt.cjs','private-window-presentation.cjs','capture-panel.cjs','screenshot.cjs','screenshot-native.cjs','screenshot-worker.cjs','updater.cjs','update-helper.cjs','maintenance.cjs','diagnostics.cjs']);
const LOG_NAME=/^diagnostic-\d{13}-\d+\.jsonl$/;
const version=value=>typeof value==='string'&&/^\d+(?:\.\d+){0,4}(?:-[a-zA-Z0-9.]+)?$/.test(value)?value:undefined;
function safeFields(fields={}){
 const result={};
 if(['checking','available','downloading','verifying','preparing','installing','cancelling','cancelled','error','idle'].includes(fields.stage))result.stage=fields.stage;
 for(const key of ['durationMs','attempt','bytes','affinity','exitCode','nativeCode','httpStatus'])if(Number.isFinite(fields[key]))result[key]=fields[key];
 for(const key of ['available','visible','protected','enabled','success'])if(typeof fields[key]==='boolean')result[key]=fields[key];
 for(const key of ['version','targetVersion']){const value=version(fields[key]);if(value)result[key]=value;}
 const error=fields.error;
 const code=fields.code||error?.code;
 if(typeof code==='string'&&/^(?:E[A-Z_]{1,32}|ERR_[A-Z_]{1,48}|[A-Z_]{1,32})$/.test(code))result.code=code;
 // Never retain Error.message or the first stack line. Retain only known app
 // filenames and numeric locations, excluding functions, usernames and paths.
 const stack=fields.stack||error?.stack;
 if(typeof stack==='string'){
  const frames=[];
  for(const line of stack.split('\n').slice(1,21)){
   const match=line.match(/[\\/](\w[\w.-]*\.cjs):(\d+):(\d+)\)?$/);
   if(match&&MODULES.has(match[1]))frames.push(`${match[1]}:${match[2]}:${match[3]}`);
  }
  if(frames.length)result.stack=frames;
 }else if(Array.isArray(stack))result.stack=stack.filter(v=>typeof v==='string'&&MODULES.has(v.split(':')[0])&&/^[\w.-]+:\d+:\d+$/.test(v)).slice(0,20);
 return result;
}
function safeRecord(record){
 if(!COMPONENTS.has(record.component)||!EVENTS.has(record.event)||!['info','debug','error'].includes(record.level))return null;
 const time=Date.parse(record.time);if(!Number.isFinite(time))return null;
 return {time:new Date(time).toISOString(),level:record.level,component:record.component,event:record.event,...safeFields(record)};
}
function crc32(buffer){let crc=0xffffffff;for(const byte of buffer){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
// Store-only ZIP. Fixed relative entry names and no shell invocation.
function zip(entries){
 const locals=[],central=[];let offset=0;
 for(const [name,value] of entries){
  const filename=Buffer.from(name),data=Buffer.from(value),crc=crc32(data),local=Buffer.alloc(30),directory=Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);
  directory.writeUInt32LE(0x02014b50);directory.writeUInt16LE(20,4);directory.writeUInt16LE(20,6);directory.writeUInt16LE(0x800,8);directory.writeUInt32LE(crc,16);directory.writeUInt32LE(data.length,20);directory.writeUInt32LE(data.length,24);directory.writeUInt16LE(filename.length,28);directory.writeUInt32LE(offset,42);
  locals.push(local,filename,data);central.push(directory,filename);offset+=local.length+filename.length+data.length;
 }
 const tail=Buffer.alloc(22),centralBytes=Buffer.concat(central);tail.writeUInt32LE(0x06054b50);tail.writeUInt16LE(entries.length,8);tail.writeUInt16LE(entries.length,10);tail.writeUInt32LE(centralBytes.length,12);tail.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,centralBytes,tail]);
}
function createDiagnostics({directory,appVersion,versions={},system={},now=Date.now,maxBytes=MAX_BYTES,keepMs=KEEP_MS}={}){
 let detailed=false,available=true,current=null,counter=0;
 const snapshots=new WeakMap();
 const summary={appVersion:version(appVersion),electronVersion:version(versions.electron),chromeVersion:version(versions.chrome),nodeVersion:version(versions.node),windowsBuild:os.release(),architecture:os.arch(),platform:os.platform()};
 for(const key of ['gpuVendorId','gpuDeviceId'])if(Number.isSafeInteger(system[key]))summary[key]=system[key];
 if(version(system.graphicsDriver))summary.graphicsDriver=version(system.graphicsDriver);
 function files(){return fs.readdirSync(directory).filter(name=>LOG_NAME.test(name)).map(name=>{const file=path.join(directory,name),stat=fs.lstatSync(file);return {name,file,size:stat.size,time:Number(name.split('-')[1]),regular:stat.isFile()&&!stat.isSymbolicLink()};}).filter(f=>f.regular).sort((a,b)=>a.time-b.time||a.name.localeCompare(b.name));}
 function rotate(reserve=0){
  const entries=files();let total=entries.reduce((n,f)=>n+f.size,0);
  for(const file of entries)if(file.time<now()-keepMs||total+reserve>maxBytes){fs.unlinkSync(file.file);total-=file.size;if(file.file===current)current=null;}
 }
 try{fs.mkdirSync(directory,{recursive:true});rotate();}catch{available=false;}
 function record(component,event,fields={}){
  if(!available||!COMPONENTS.has(component)||!EVENTS.has(event)||fields.level==='debug'&&!detailed)return false;
  const item={time:new Date(now()).toISOString(),level:fields.error||fields.level==='error'?'error':fields.level==='debug'?'debug':'info',component,event,...safeFields(fields)};
  const text=JSON.stringify(item)+'\n';
  try{
   rotate(Buffer.byteLength(text));
   if(!current||!fs.existsSync(current)||fs.statSync(current).size>1024*1024){do{current=path.join(directory,`diagnostic-${now()}-${counter++}.jsonl`);}while(fs.existsSync(current));}
   fs.appendFileSync(current,text,{encoding:'utf8',mode:0o600});return true;
  }catch{available=false;return false;}
 }
 function preview(){
  if(!available)throw Error('Diagnostic storage is unavailable. Restart Dumble and try again.');
  rotate();
  const entries=[['system.json',JSON.stringify({...summary,detailedMode:detailed,generatedAt:new Date(now()).toISOString()},null,2)+'\n']];
  for(const file of files()){
   if(file.size>maxBytes)continue;
   const lines=[];
   for(const line of fs.readFileSync(file.file,'utf8').split('\n'))try{const item=safeRecord(JSON.parse(line));if(item)lines.push(JSON.stringify(item));}catch{}
   if(lines.length)entries.push(['logs/'+file.name,lines.join('\n')+'\n']);
  }
  const report={text:entries.map(([name,data])=>name+'\n'+data).join('\n'),files:entries.map(([name])=>name),bytes:entries.reduce((sum,[,data])=>sum+Buffer.byteLength(data),0)};
  snapshots.set(report,entries);return report;
 }
 function exportZip(destination,report){
  const entries=snapshots.get(report);
  if(!entries)throw Error('Preview the report before saving it.');
  const data=zip(entries);fs.writeFileSync(destination,data,{mode:0o600});
  const result={bytes:data.length,files:entries.map(([name])=>name)};record('diagnostics','export',{bytes:data.length});return result;
 }
 const timer=setInterval(()=>{try{if(available)rotate();}catch{available=false;}},60*60*1000);timer.unref();
 return {record,preview,exportZip,setDetailed(value){detailed=value===true;record('diagnostics','detailed',{enabled:detailed});return detailed;},status(){return {available,detailed,maxBytes,retentionDays:keepMs/86400000};},close(){clearInterval(timer);},updateSystem(value={}){for(const key of ['gpuVendorId','gpuDeviceId'])if(Number.isSafeInteger(value[key]))summary[key]=value[key];if(version(value.graphicsDriver))summary.graphicsDriver=version(value.graphicsDriver);}};
}
module.exports={createDiagnostics};
