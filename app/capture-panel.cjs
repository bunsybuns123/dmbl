const path=require('node:path');
function createCapturePanel({electron=require('electron'),k=require('koffi')}={}){
 const {BrowserWindow,screen}=electron;
 const width=328,height=84;
 const u=k.load('user32.dll');
 const set=u.func('int __stdcall SetWindowDisplayAffinity(uintptr_t hwnd, uint32_t affinity)');
 const get=u.func('int __stdcall GetWindowDisplayAffinity(uintptr_t hwnd, _Out_ uint32_t *affinity)');
 const flush=k.load('dwmapi.dll').func('long __stdcall DwmFlush()');
 let win,ready,current,expiry,disposed=false,placement;
 function protect(){
  const hwnd=win.getNativeWindowHandle().readBigUInt64LE(),value=[0];
  if(!win.isVisible()){
   win.setContentProtection(true);
   if(!set(hwnd,17)||flush()!==0)return false;
  }
  return !!get(hwnd,value)&&value[0]===17;
 }
 function close(){
  clearTimeout(expiry);
  current=null;
  if(win&&!win.isDestroyed())win.destroy();
  win=ready=null;
 }
 function prepare(){
  if(win&&!win.isDestroyed())return ready;
  win=new BrowserWindow({width,height,show:false,frame:false,resizable:false,
   movable:false,focusable:false,skipTaskbar:true,minimizable:false,maximizable:false,
   fullscreenable:false,hasShadow:false,backgroundColor:'#0b132b',
   webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.removeMenu();
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true,'screen-saver');
  win.webContents.setAudioMuted(true);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.webContents.on('render-process-gone',close);
  ready=win.loadFile(path.join(__dirname,'ui','capture-panel.html'));
  return ready;
 }
 function place(bounds){
  const area=(bounds?screen.getDisplayMatching(screen.screenToDipRect(null,{
   x:bounds.left,y:bounds.top,width:bounds.right-bounds.left,height:bounds.bottom-bounds.top
  })):screen.getDisplayNearestPoint(screen.getCursorScreenPoint())).workArea;
  win.setBounds({width,height,x:area.x+area.width-width-18,y:area.y+area.height-height-18},false);
 }
 // Never send pixels, window titles, URLs or clipboard contents to this renderer.
 async function update(event){
  if(disposed)return;
  clearTimeout(expiry);
  current=event;
  const {state,percent,label,bounds}=event;
  if(bounds||percent===0)placement=bounds;
  try{
   if((bounds||percent===0)&&win&&!win.isDestroyed())win.hide();
   await prepare();
   if(current!==event)return;
   if(!win.isVisible())place(placement);
   await win.webContents.executeJavaScript('renderProgress('+JSON.stringify({state,percent,label,enter:!win.isVisible()})+')');
   if(current!==event)return;
   if(!protect()){close();return;}
   if(!win.isVisible())win.showInactive();
   if(state!=='capturing'){
    expiry=setTimeout(()=>{if(current===event&&!win.isDestroyed())win.hide();},state==='error'?3500:1650);
   }
  }catch{if(current===event)close();}
 }
 async function warm(){
  if(disposed)return;
  try{await prepare();}catch{close();}
 }
 return {warm,update,dispose(){disposed=true;close();}};
}
module.exports={createCapturePanel};
