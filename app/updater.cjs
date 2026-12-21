const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const {verify,newer}=require('./update-verification.cjs'),key=require('./update-public-key.cjs');
const API='https://api.github.com/repos/bunsybuns123/dmbl/releases/latest';
async function json(url){
 const response=await fetch(url,{headers:{Accept:'application/vnd.github+json','User-Agent':'Dumble-Updater'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('Release check failed');
 let bytes=0,parts=[];for await(const chunk of response.body){bytes+=chunk.length;if(bytes>1024*1024)throw Error('Release response too large');parts.push(chunk);}
 return JSON.parse(Buffer.concat(parts).toString());
}
function run(file,args,options={}){return new Promise((resolve,reject)=>{const child=spawn(file,args,{windowsHide:true,...options});const timer=setTimeout(()=>{child.kill();reject(Error('Update preparation timed out'));},120000);child.once('error',e=>{clearTimeout(timer);reject(e);});child.once('exit',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Update preparation failed'));});});}
function createUpdater({currentVersion,onState=()=>{},quit=()=>{},log=()=>{}}){
 let current={status:'idle'},busy=false,timer,available,releaseDetails={releaseNotes:'',notesVersion:null};
 const state=()=>({...releaseDetails,...current,currentVersion,justUpdated:!!process.env.DUMBLE_UPDATE_ACK});
 // Release text is display-only, bounded plain text. The renderer must use textContent.
 const notes=value=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,20000):'';
 function set(value){current=value;onState(state());log('updater',value.status);}
 async function check(){
  if(busy)return state();busy=true;set({status:'checking'});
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
  }catch{set({status:'error',error:'Could not verify an update. Your current version is unchanged. Try again later.'});}
  finally{busy=false;}return state();
 }
 async function install(){
  if(busy||!available)return state();busy=true;
  let staged;
  try{
   const target=process.env.DUMBLE_PORTABLE_EXE;
   if(!target||!path.isAbsolute(target)||!fs.existsSync(target))throw Error('Portable launcher unavailable');
   const manifest=verify(available.envelope,key,currentVersion);
   set({status:'downloading',version:manifest.version,bytes:0,totalBytes:manifest.size,percent:0});
   staged=path.join(path.dirname(target),'.dumble-update-'+crypto.randomUUID()+'.exe');
   const response=await fetch(manifest.url,{signal:AbortSignal.timeout(10*60*1000)});
   if(!response.ok)throw Error('Download failed');
   const file=fs.openSync(staged,'wx'),hash=crypto.createHash('sha256');let size=0;
   try{
    for await(const chunk of response.body){
     size+=chunk.length;if(size>manifest.size)throw Error('Download too large');
     hash.update(chunk);fs.writeSync(file,chunk);
     const percent=Math.min(99,Math.floor(size/manifest.size*100));
     // Report measured transfer progress only when its displayed percentage changes.
     if(percent!==current.percent)set({status:'downloading',version:manifest.version,bytes:size,totalBytes:manifest.size,percent});
    }
   }finally{fs.closeSync(file);}
   set({status:'verifying',version:manifest.version,bytes:size,totalBytes:manifest.size});
   if(size!==manifest.size||hash.digest('hex')!==manifest.sha256)throw Error('Downloaded file failed verification');
   // Extract and validate the signed runtime before touching the working executable.
   set({status:'preparing',version:manifest.version,bytes:size,totalBytes:manifest.size,percent:100});
   await run(staged,['--prepare-runtime'],{stdio:'ignore'});
   const config=staged+'.json';fs.writeFileSync(config,JSON.stringify({target,staged,envelope:available.envelope,currentVersion,parentPid:process.pid,args:process.argv.filter(a=>a.startsWith('--user-data-dir='))}),{flag:'wx'});
   const helper=spawn(process.execPath,[path.join(__dirname,'update-helper.cjs'),config],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},windowsHide:true,detached:true,stdio:'ignore'});
   await new Promise((resolve,reject)=>{helper.once('spawn',resolve);helper.once('error',reject);});helper.unref();
   set({status:'installing',version:manifest.version});quit();
  }catch{if(staged)for(const file of [staged,staged+'.json'])try{fs.unlinkSync(file);}catch{}set({status:'error',error:'Update failed. Your current version is unchanged. Check folder permissions and try again.'});}
  finally{busy=false;}return state();
 }
 function markReady(){const file=process.env.DUMBLE_UPDATE_ACK;if(file)fs.writeFileSync(file,'ready');}
 function start(){if(timer)return;if(process.env.DUMBLE_UPDATE_FAILED){delete process.env.DUMBLE_UPDATE_FAILED;set({status:'error',error:'The update could not start. Dumble restored the previous version.'});}else check();timer=setInterval(check,24*60*60*1000);timer.unref?.();}
 function dispose(){clearInterval(timer);timer=null;}
 return {state,check,install,start,dispose,markReady};
}
module.exports={createUpdater};
