const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),{performance}=require('node:perf_hooks');
const {verify,newer}=require('./update-verification.cjs'),key=require('./update-public-key.cjs');
const API='https://api.github.com/repos/bunsybuns123/dmbl/releases/latest';
async function json(url){
 const response=await fetch(url,{headers:{Accept:'application/vnd.github+json','User-Agent':'Dumble-Updater'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('Release check failed');
 let bytes=0,parts=[];for await(const chunk of response.body){bytes+=chunk.length;if(bytes>1024*1024)throw Error('Release response too large');parts.push(chunk);}
 return JSON.parse(Buffer.concat(parts).toString());
}
function run(file,args,options={},signal){return new Promise((resolve,reject)=>{
 if(signal.aborted){reject(signal.reason);return;}
 const child=spawn(file,args,{windowsHide:true,...options});let failure,settled=false;
 const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',abort);error?reject(error):resolve();};
 // This launcher extracts in-process. Kill only the process we own, and wait for
 // its exit before removing its executable (Windows holds running files open).
 const stop=error=>{failure=error;try{child.kill();}catch(e){finish(e);}};
 const abort=()=>stop(signal.reason||Error('Update cancelled'));
 const timer=setTimeout(()=>stop(Error('Update preparation timed out')),120000);
 child.once('error',finish);child.once('exit',code=>finish(failure||(code===0?null:Error('Update preparation failed'))));
 signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
});}
function createUpdater({currentVersion,onState=()=>{},quit=()=>{},log=()=>{}}){
 let current={status:'idle'},busy=false,timer,available,operation,releaseDetails={releaseNotes:'',notesVersion:null};
 const state=()=>({...releaseDetails,...current,currentVersion,canCancel:!!operation?.canCancel,justUpdated:!!process.env.DUMBLE_UPDATE_ACK});
 // Release text is display-only, bounded plain text. The renderer must use textContent.
 const notes=value=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,20000):'';
 function set(value){current=value;onState(state());log('updater',value.status);}
 async function check(){
  if(busy||current.status==='installing')return state();busy=true;available=null;set({status:'checking'});
  try{
   const release=await json(API);
   if(release.draft||release.prerelease||!/^v\d+\.\d+\.\d+$/.test(release.tag_name))throw Error('Invalid stable release');
   if(!newer(release.tag_name.slice(1),currentVersion)){
    available=null;
    releaseDetails=release.tag_name.slice(1)===currentVersion?{releaseNotes:notes(release.body),notesVersion:currentVersion}:{releaseNotes:'',notesVersion:null};
    set({status:'idle'});return state();
   }
   const asset=release.assets?.find(a=>a.name==='update.json');
   const expected=`https://github.com/bunsybuns123/dmbl/releases/download/${release.tag_name}/update.json`;
   if(!asset||asset.browser_download_url!==expected)throw Error('Signed update metadata unavailable');
   const envelope=await json(expected),manifest=verify(envelope,key,currentVersion);
   if(manifest.version!==release.tag_name.slice(1))throw Error('Release version mismatch');
   available={envelope,manifest};
   releaseDetails={releaseNotes:notes(release.body),notesVersion:manifest.version};
   set({status:'available',version:manifest.version});
  }catch{set({status:'error',failedStage:'checking',retryable:false,error:'Could not verify an update. Your current version is unchanged. Try again later.'});}
  finally{busy=false;}return state();
 }
 async function install(){
  if(busy||!available||current.status==='installing')return state();busy=true;
  let finish;const op={controller:new AbortController(),canCancel:true,cancelled:false,done:new Promise(resolve=>{finish=resolve;})};operation=op;
  const signal=op.controller.signal,offer=available;let staged,timeout,progressTimer,phase='downloading';
  try{
   const target=process.env.DUMBLE_PORTABLE_EXE;
   if(!target||!path.isAbsolute(target)||!fs.existsSync(target))throw Error('Portable launcher unavailable');
   const manifest=verify(offer.envelope,key,currentVersion);
   set({status:'downloading',version:manifest.version,bytes:0,totalBytes:manifest.size,percent:0,bytesPerSecond:null,etaSeconds:null});signal.throwIfAborted();
   staged=path.join(path.dirname(target),'.dumble-update-'+crypto.randomUUID()+'.exe');
   timeout=setTimeout(()=>op.controller.abort(Error('Download timed out')),10*60*1000);
   const response=await fetch(manifest.url,{signal});signal.throwIfAborted();
   if(!response.ok)throw Error('Download failed');
   const file=fs.openSync(staged,'wx'),hash=crypto.createHash('sha256');let size=0;
   const started=performance.now(),samples=[{at:started,bytes:0}];let lastReport=started;
   function progress(){
    if(op.cancelled||current.status!=='downloading')return;
    const now=performance.now(),last=samples[samples.length-1];
    if(now-last.at>=500){samples.push({at:now,bytes:size});while(samples.length>2&&samples[1].at<now-5000)samples.shift();}
    const seconds=(now-samples[0].at)/1000,bytesPerSecond=seconds>=1?(size-samples[0].bytes)/seconds:null;
    // Hide ETA until several measured intervals agree. Stalls or fluctuating
    // transfer rates hide it again instead of showing an unreliable countdown.
    const stable=seconds>=3&&samples.length>=4&&bytesPerSecond>0&&samples.slice(1).every((sample,i)=>{
     const rate=(sample.bytes-samples[i].bytes)/((sample.at-samples[i].at)/1000);
     return rate>0&&Math.abs(rate-bytesPerSecond)<=bytesPerSecond*.4;
    });
    const etaSeconds=stable?Math.ceil((manifest.size-size)/bytesPerSecond):null,percent=Math.min(99,Math.floor(size/manifest.size*100));
    if(percent!==current.percent||now-lastReport>=1000){lastReport=now;set({status:'downloading',version:manifest.version,bytes:size,totalBytes:manifest.size,percent,bytesPerSecond,etaSeconds});}
   }
   progressTimer=setInterval(progress,1000);
   try{
    for await(const chunk of response.body){
     signal.throwIfAborted();
     size+=chunk.length;if(size>manifest.size)throw Error('Download too large');
     hash.update(chunk);fs.writeSync(file,chunk);
     progress();
    }
   }finally{clearInterval(progressTimer);clearTimeout(timeout);fs.closeSync(file);}
   signal.throwIfAborted();phase='verifying';set({status:phase,version:manifest.version,bytes:size,totalBytes:manifest.size});signal.throwIfAborted();
   if(size!==manifest.size||hash.digest('hex')!==manifest.sha256)throw Error('Downloaded file failed verification');
   // Extract and validate the signed runtime before touching the working executable.
   phase='preparing';set({status:phase,version:manifest.version,bytes:size,totalBytes:manifest.size,percent:100});signal.throwIfAborted();
   await run(staged,['--prepare-runtime'],{stdio:'ignore'},signal);signal.throwIfAborted();
   const config=staged+'.json';fs.writeFileSync(config,JSON.stringify({target,staged,envelope:offer.envelope,currentVersion,parentPid:process.pid,args:process.argv.filter(a=>a.startsWith('--user-data-dir='))}),{flag:'wx'});
   signal.throwIfAborted();op.canCancel=false;phase='installing';set({status:phase,version:manifest.version});
   const helper=spawn(process.execPath,[path.join(__dirname,'update-helper.cjs'),config],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},windowsHide:true,detached:true,stdio:'ignore'});
   await new Promise((resolve,reject)=>{helper.once('spawn',resolve);helper.once('error',reject);});helper.unref();
   quit();
  }catch{
   op.canCancel=false;
   if(staged)for(const file of [staged,staged+'.json'])for(let attempt=0;;attempt++){
    try{fs.unlinkSync(file);break;}catch(error){
     if(error.code==='ENOENT')break;
     if(attempt===20){log('updater','Could not remove a staged update file');break;}
     await new Promise(resolve=>setTimeout(resolve,100));
    }
   }
   const details={version:offer.manifest.version,retryable:true};
   set(op.cancelled?{...details,status:'cancelled'}:{...details,status:'error',failedStage:phase,error:'Update failed. Your current version is unchanged. Check your connection and folder permissions, then try again.'});
  }finally{clearTimeout(timeout);clearInterval(progressTimer);operation=null;busy=false;finish();}return state();
 }
 async function cancel(){
  const op=operation;if(!op)return state();
  if(op.canCancel){op.canCancel=false;op.cancelled=true;op.controller.abort(Error('Update cancelled'));set({...current,status:'cancelling'});}
  if(op.cancelled)await op.done;return state();
 }
 function markReady(){const file=process.env.DUMBLE_UPDATE_ACK;if(file)fs.writeFileSync(file,'ready');}
 function start(){if(timer)return;if(process.env.DUMBLE_UPDATE_FAILED){delete process.env.DUMBLE_UPDATE_FAILED;set({status:'error',failedStage:'installing',retryable:false,error:'The update could not start. Dumble restored the previous version.'});}else check();timer=setInterval(()=>{if(current.status!=='error')check();},24*60*60*1000);timer.unref?.();}
 function dispose(){clearInterval(timer);timer=null;cancel();}
 return {state,check,install,cancel,start,dispose,markReady};
}
module.exports={createUpdater};
