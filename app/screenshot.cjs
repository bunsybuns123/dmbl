const path=require('node:path');
function createScreenshotter({electron=require('electron'),native=require('./screenshot-native.cjs').nativeCapture(),spawn=(...args)=>require('node:child_process').spawn(...args),onProgress=()=>{},timeoutMs=5000}={}){
 let busy=false,worker=null,last={state:'idle'},disposed=false;
 function progress(percent,label,bounds){
  try{onProgress({state:last.state,percent,label,bounds});}catch{/* The indicator is optional. */}
 }
 async function copy(png,sequence){
  const blob=new Blob([new Uint8Array(png)],{type:'image/png'});
  const changed='The clipboard changed; the screenshot was not copied.';
  // On Windows a clipboard lock can make write() resolve without publishing anything.
  // Never retry across a user copy, even while waiting for the lock to clear.
  for(const wait of [0,45,85,140,220,320,400]){
   if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
   if(disposed)throw Error('Capture stopped.');
   if(native.sequence()!==sequence)throw Error(changed);
   const item=new electron.ClipboardItem({'image/png':blob});
   try{await electron.clipboard.write([item]);}catch{/* Check the actual Windows state below. */}
   const next=native.sequence();
   if(next!==sequence){
    if(native.hasImage() && native.sequence()===next)return;
    throw Error(changed);
   }
   if(!wait)progress(90,'Waiting for clipboard');
  }
  throw Error('Clipboard busy. Try Ctrl+Shift+F8 again.');
 }
 async function capture(){
  if(busy)return {ok:false,error:'A screenshot is already being captured.'};
  busy=true;last={state:'capturing',at:Date.now()};
  let percent=0;
  try{
   const target=native.describe(),sequence=native.sequence();
   progress(percent=15,'Capturing window',target.bounds);
   const data=await new Promise((resolve,reject)=>{
    const env={...process.env,ELECTRON_RUN_AS_NODE:'1'};delete env.NODE_OPTIONS;
    worker=spawn(process.execPath,[path.join(__dirname,'screenshot-worker.cjs'),target.hwnd,String(target.pid)],{env,windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],serialization:'advanced'});
    let done=false;const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);error?reject(error):resolve(value);};
    const timer=setTimeout(()=>{finish(Error('Window capture took too long.'));worker?.kill();},timeoutMs);
    worker.once('message',message=>message?.ok?finish(null,message):finish(Error(message?.error||'Window capture failed.')));
    worker.once('error',()=>finish(Error('Window capture could not start.')));
    worker.once('exit',()=>finish(Error('Window capture stopped unexpectedly.')));
   });
   if(native.sequence()!==sequence)throw Error('The clipboard changed; the screenshot was not copied.');
   progress(percent=60,'Preparing image');
   const image=electron.nativeImage.createFromBitmap(Buffer.from(data.pixels),{width:data.width,height:data.height});
   if(image.isEmpty())throw Error('Window capture returned an empty image.');
   const png=image.toPNG();
   progress(percent=90,'Copying to clipboard');
   await copy(png,sequence);
   last={state:'copied',at:Date.now(),width:data.width,height:data.height};
   progress(100,'Copied to clipboard');
   return {ok:true,...last};
  }catch(error){last={state:'error',error:error.message,at:Date.now()};progress(percent,last.error);return {ok:false,...last};}
  finally{worker=null;busy=false;}
 }
 return {capture,status:()=>({...last}),dispose(){disposed=true;worker?.kill();}};
}
module.exports={createScreenshotter};
