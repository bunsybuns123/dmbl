const path=require('node:path');
const validURL=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}};
function findBrowser(env){
 const roots=[env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA].filter(Boolean);
 return ['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe']
  .flatMap(file=>roots.map(root=>path.join(root,file))).find(file=>require('node:fs').existsSync(file));
}
function createSessionLauncher({spawn=(...args)=>require('node:child_process').spawn(...args),execPath=process.execPath,env=process.env,timeoutMs=90000}={}){
 const windows=new Set();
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
    const browser=findBrowser(env);
    if(!browser){
     const {BrowserWindow,session}=require('electron');
     const ses=session.fromPartition('web-'+require('node:crypto').randomUUID());
     ses.setPermissionRequestHandler((_wc,_permission,answer)=>answer(false));
     ses.setPermissionCheckHandler(()=>false);
     const win=new BrowserWindow({width:1100,height:800,webPreferences:{
      session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true
     }});
     windows.add(win);
     win.on('closed',()=>{
      windows.delete(win);
      finish(false,'The browser closed before the session was ready.');
     });
     const wc=win.webContents;
     wc.setWindowOpenHandler(()=>({action:'deny'}));
     for(const event of ['will-navigate','will-redirect']){
      wc.on(event,(e,next)=>{if(!validURL(next))e.preventDefault();});
     }
     function fail(){
      if(settled)return;
      finish(false,'Could not open the website. Check the address and try again.');
      if(!win.isDestroyed())win.destroy();
     }
     timer=setTimeout(fail,timeoutMs);
     win.maximize();
     onStatus('loading');
     win.loadURL(url).then(()=>finish(true),fail);
     return;
    }
    child=spawn(execPath,[path.join(__dirname,'backend.cjs'),browser],{env:{...env,ELECTRON_RUN_AS_NODE:'1'},windowsHide:true,stdio:['pipe','ignore','pipe','ipc']});
    children.add(child);
    child.stderr.resume();
    child.on('message',message=>{
     if(settled||message?.type!=='dumble-session')return;
     if(message.state==='loading')onStatus('loading');
     if(message.state==='ready')finish(true);
     if(message.state==='error'){finish(false,'Could not open the website. Check the address and try again.');stop(child);}
    });
    child.on('error',()=>{children.delete(child);finish(false,'Could not start the browser. Please try again.');});
    child.on('exit',()=>{children.delete(child);finish(false,'The browser closed before the session was ready.');});
    child.stdin.on('error',()=>{finish(false,'Could not start the browser. Please try again.');stop(child);});
    timer=setTimeout(()=>{finish(false,'Starting the session took too long. Please try again.');stop(child);},timeoutMs);
    child.stdin.end(url+'\n');
   }catch{if(child)stop(child);finish(false,'Could not start the browser. Please try again.');}
  });
 }
 return {start,shutdown(){for(const win of windows)win.destroy();for(const child of children)stop(child);}};
}
module.exports={createSessionLauncher};
