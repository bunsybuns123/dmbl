const {app,BrowserWindow,WebContentsView,session,ipcMain}=require('electron');
const path=require('node:path');
const AUTH=['chatgpt.com','auth.openai.com','auth0.openai.com','accounts.google.com','appleid.apple.com','login.microsoftonline.com','login.live.com'];
function allowedNavigation(value) {
  try {const u=new URL(value);return u.protocol==='https:' && !u.username && !u.password && (!u.port || u.port==='443') && AUTH.some(h=>u.hostname===h || (h==='chatgpt.com' && u.hostname.endsWith('.'+h)));} catch{return false;}
}
function createPrivateChatGPT({koffiPath, startURL='https://chatgpt.com/', testOrigin=null}={}) {
  const koffi=require(koffiPath || 'koffi');
  const presentation=require('./private-window-presentation.cjs').createPresentation(koffi);
  const user=koffi.load('user32.dll');
  const set=user.func('int __stdcall SetWindowDisplayAffinity(uintptr_t hwnd, uint32_t affinity)');
  const get=user.func('int __stdcall GetWindowDisplayAffinity(uintptr_t hwnd, _Out_ uint32_t *affinity)');
  const flush=koffi.load('dwmapi.dll').func('long __stdcall DwmFlush()');
  let win,view,opening,quitting=false,blocked=false;
  const status={loaded:false,origin:null,blocked:false,blockedNavigations:0};
  const allow=url=>allowedNavigation(url) || (testOrigin && new URL(url).origin===testOrigin);
  function affinity() {const h=win.getNativeWindowHandle(),v=[0];const hwnd=h.readBigUInt64LE();return get(hwnd,v)?v[0]:-1;}
  function protect() {
    if(blocked)throw new Error('Private window is blocked');
    const hwnd=win.getNativeWindowHandle().readBigUInt64LE();
    if(!set(hwnd,17) || flush()!==0 || affinity()!==17){blocked=true;status.blocked=true;win.hide();throw new Error('Capture exclusion could not be verified');}
  }
  function fail() {if(quitting)return;blocked=true;status.blocked=true;presentation.hide(win);const contents=view?.webContents;if(contents && !contents.isDestroyed())contents.close();}
  async function message(text) {
    if(win && !win.isDestroyed())await win.webContents.executeJavaScript(`document.getElementById('status').textContent=${JSON.stringify(text)}`).catch(()=>{});
  }
  async function open() {
    presentation.remember(win);
    if(win && !win.isDestroyed()){protect();if(win.isMinimized())win.restore();presentation.show(win);return;}
    win=new BrowserWindow({show:false,width:1050,height:800,minWidth:640,minHeight:400,title:'Dumble private workspace',backgroundColor:'#101820',skipTaskbar:true,minimizable:false,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,'private-chatgpt-preload.cjs')}});
    win.removeMenu();
    win.on('close',event=>{if(!quitting){event.preventDefault();presentation.hide(win);}});
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
    ipcMain.handle('dumble-private-chatgpt-control',async(event,action)=>{
      if(event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame)throw new Error('Invalid sender');
      if(action==='hide')presentation.hide(win);
      if(action==='reload' && !blocked)view.webContents.reload();
      if(action==='home' && !blocked)await view.webContents.loadURL(startURL);
    });
    win.once('closed',()=>ipcMain.removeHandler('dumble-private-chatgpt-control'));
    await win.loadFile(path.join(__dirname,'private-chatgpt.html'));
    win.setContentProtection(true);protect();
    const ses=session.fromPartition(testOrigin?'chatgpt-test':'persist:dumble-private-chatgpt');
    ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false));ses.setPermissionCheckHandler(()=>false);
    ses.on('will-download',e=>e.preventDefault());
    view=new WebContentsView({webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false}});
    const wc=view.webContents,debug=wc.debugger;
    win.contentView.addChildView(view);
    const resize=()=>{const {width,height}=win.getContentBounds();view.setBounds({x:0,y:64,width,height:Math.max(1,height-64)});};resize();win.on('resize',resize);
    wc.setWindowOpenHandler(({url})=>{if(allow(url))wc.loadURL(url).catch(()=>message('Sign-in navigation failed. Use Reload to retry.'));else status.blockedNavigations++;return {action:'deny'};});
    wc.on('will-navigate',(e,url)=>{if(!allow(url||e.url)){e.preventDefault();status.blockedNavigations++;message('This destination is not enabled in the private window.');}});
    wc.on('will-redirect',(e,url)=>{if(!allow(url||e.url)){e.preventDefault();status.blockedNavigations++;}});
    wc.on('did-navigate',(_e,url)=>{try{status.origin=new URL(url).origin;}catch{status.origin=null;}});
    wc.on('render-process-gone',fail);debug.on('detach',fail);
    debug.on('message',(_e,method)=>{
      if(method==='Page.fileChooserOpened')message('Paste a screenshot with Ctrl+V. File browsing is disabled in this window.');
      if(method==='Page.javascriptDialogOpening')debug.sendCommand('Page.handleJavaScriptDialog',{accept:false}).catch(fail);
    });
    win.once('closed',()=>{if(!wc.isDestroyed())wc.close();});
    await wc.loadURL('about:blank');debug.attach('1.3');await debug.sendCommand('Page.enable');
    await debug.sendCommand('Page.setInterceptFileChooserDialog',{enabled:true,cancel:true});
    protect();presentation.show(win);
    try {await wc.loadURL(startURL);status.loaded=true;}catch{await message('ChatGPT could not load. Check your connection, then use Reload.');}
  }
  async function toggle() {
    if(opening)return opening;
    if(win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()){presentation.hide(win);return;}
    return show();
  }
  async function show() {
    if(opening)return opening;
    opening=open().catch(error=>{fail();throw error;}).finally(()=>opening=null);return opening;
  }
  app.on('before-quit',()=>{quitting=true;presentation.hide(win);presentation.dispose();});
  return {toggle,show,status,get window(){return win;},get contents(){return view?.webContents;},affinity};
}
module.exports={createPrivateChatGPT,allowedNavigation};
