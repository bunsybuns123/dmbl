const path=require('node:path');
const validURL=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}};
const bundledBrowser=path.join(__dirname,'../chrome-win64/chrome.exe');
function createSessionLauncher({spawn=(...args)=>require('node:child_process').spawn(...args),execPath=process.execPath,env=process.env,timeoutMs=90000,browserPath=bundledBrowser,existsSync=require('node:fs').existsSync}={}){
 const children=new Set();let pending=false;
 function stop(child){if(child.pid)spawn('taskkill',['/pid',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});}
 function start(url,onStatus=()=>{}){
  if(typeof url!=='string'||!validURL(url))return Promise.resolve({ok:false,error:'Enter an HTTP or HTTPS website address.'});
  if(pending)return Promise.resolve({ok:false,error:'A session is already starting.'});
  pending=true;
  return new Promise(resolve=>{
   let child,timer,settled=false;
   function finish(ok,error){if(settled)return;settled=true;clearTimeout(timer);pending=false;resolve({ok,...(error?{error}:{})});}
   try{
    onStatus('starting');
    if(!existsSync(browserPath)){
     finish(false,'The bundled testing browser is missing. Download Dumble again to repair it.');
     return;
    }
    child=spawn(execPath,[path.join(__dirname,'backend.cjs'),browserPath],{env:{...env,ELECTRON_RUN_AS_NODE:'1'},windowsHide:true,stdio:['pipe','ignore','pipe','ipc']});
    children.add(child);
    child.stderr.resume();
    child.on('message',message=>{
     if(settled||message?.type!=='dumble-session')return;
     if(message.state==='loading')onStatus('loading');
     if(message.state==='ready')finish(true);
     if(message.state==='error'){finish(false,'Could not start the bundled testing browser or open the website. Check the address and connection, then restart Dumble.');stop(child);}
    });
    child.on('error',()=>{children.delete(child);finish(false,'Could not start the bundled testing browser. Restart Dumble or download it again to repair it.');});
    child.on('exit',()=>{children.delete(child);finish(false,'The browser closed before the session was ready.');});
    child.stdin.on('error',()=>{finish(false,'Could not start the bundled testing browser. Restart Dumble or download it again to repair it.');stop(child);});
    timer=setTimeout(()=>{finish(false,'Starting the session took too long. Please try again.');stop(child);},timeoutMs);
    child.stdin.end(url+'\n');
   }catch{if(child)stop(child);finish(false,'Could not start the bundled testing browser. Restart Dumble or download it again to repair it.');}
  });
 }
 return {start,shutdown(){for(const child of children)stop(child);}};
}
module.exports={createSessionLauncher};
