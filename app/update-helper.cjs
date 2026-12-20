const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn,spawnSync}=require('node:child_process');
const {verify}=require('./update-verification.cjs'),key=require('./update-public-key.cjs');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function retry(operation){for(let i=0;;i++){try{return operation();}catch(error){if(i>=20)throw error;await pause(250);}}}
function alive(pid){try{process.kill(pid,0);return true;}catch{return false;}}
async function main(){
 const configPath=process.argv[2],c=JSON.parse(fs.readFileSync(configPath,'utf8'));
 const m=verify(c.envelope,key,c.currentVersion),bytes=fs.readFileSync(c.staged);
 if(bytes.length!==m.size||crypto.createHash('sha256').update(bytes).digest('hex')!==m.sha256)throw Error('Staged update verification failed');
 if(!path.isAbsolute(c.target)||path.dirname(c.target)!==path.dirname(c.staged)||c.target===c.staged||!Number.isInteger(c.parentPid)||c.parentPid<=0)throw Error('Invalid update location');
 const backup=c.staged+'.previous',ack=c.staged+'.ready',pidFile=c.staged+'.pid';
 const env={...process.env,DUMBLE_UPDATE_ACK:ack,DUMBLE_UPDATE_PID_FILE:pidFile};delete env.ELECTRON_RUN_AS_NODE;
 for(let i=0;i<180&&alive(c.parentPid);i++)await pause(500);
 if(alive(c.parentPid))throw Error('App did not quit');
 let replaced=false,backedUp=false;
 try{
  await retry(()=>fs.renameSync(c.target,backup));backedUp=true;
  await retry(()=>fs.renameSync(c.staged,c.target));replaced=true;
  const child=spawn(c.target,c.args,{env,windowsHide:true,detached:true,stdio:'ignore'});
  await new Promise((r,j)=>{child.once('spawn',r);child.once('error',j);});child.unref();
  for(let i=0;i<240&&!fs.existsSync(ack);i++)await pause(500);
  if(!fs.existsSync(ack))throw Error('Updated app did not become ready');
  try{await retry(()=>fs.unlinkSync(backup));}catch{/* Keep the prior executable if another process holds it. */}
 }catch(error){
  if(fs.existsSync(pidFile)){const pid=Number(fs.readFileSync(pidFile,'utf8'));if(Number.isInteger(pid)&&pid>0)spawnSync('taskkill',['/PID',String(pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});}
  if(replaced&&fs.existsSync(c.target))await retry(()=>fs.unlinkSync(c.target));
  if(backedUp){await retry(()=>fs.renameSync(backup,c.target));const fallbackEnv={...process.env,DUMBLE_UPDATE_FAILED:'1'};delete fallbackEnv.ELECTRON_RUN_AS_NODE;delete fallbackEnv.DUMBLE_UPDATE_ACK;delete fallbackEnv.DUMBLE_UPDATE_PID_FILE;const child=spawn(c.target,c.args,{env:fallbackEnv,windowsHide:true,detached:true,stdio:'ignore'});child.on('error',()=>{});child.unref();}
  throw error;
 }finally{for(const file of [configPath,ack,pidFile,c.staged])try{fs.unlinkSync(file);}catch{}}
}
main().catch(()=>{process.exitCode=1;});
