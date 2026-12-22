const {app, BrowserWindow, session, Menu, screen, globalShortcut, ipcMain,dialog} = require('electron');
const path = require('node:path');
const secure = {sandbox:true, contextIsolation:true, nodeIntegration:false};
const sessions=require('./session-launch.cjs').createSessionLauncher();
let privateChatGPT;
let privateShortcutAvailable = false;
let screenshotShortcutAvailable=false,screenshotter,screenshotError=null,pendingScreenshot,privateTogglePending=false;
let panel;
let maintenance;
const record=(component,event,fields)=>maintenance?.record(component,event,fields);
let home,homeReady=false,privateWindowError='',shortcutNotice='';
function updateLauncherNotice(){
 if(!homeReady || !home || home.isDestroyed())return;
 const text=[shortcutNotice,privateWindowError].filter(Boolean).join(' ');
 home.webContents.executeJavaScript(`(()=>{const notice=document.getElementById('notice');notice.textContent=${JSON.stringify(text)};notice.hidden=${JSON.stringify(!text)};})()`).catch(()=>{});
}
function showProgress(event){
 try{
  panel ||= require('./capture-panel.cjs').createCapturePanel();
  if(event)panel.update(event);
  else panel.warm();
 }catch{/* Capture still works if protected feedback is unavailable. */}
}
async function captureScreenshot(){
 if(pendingScreenshot)return pendingScreenshot;
 try{
  screenshotter ||= require('./screenshot.cjs').createScreenshotter({onProgress:showProgress});
  screenshotError=null;
  pendingScreenshot=screenshotter.capture().finally(()=>{pendingScreenshot=null;});
  return await pendingScreenshot;
 }catch(error){
  screenshotError='Screenshot capture is unavailable.';
  record('capture','failure',{error});
  showProgress({state:'error',label:screenshotError,percent:0});
 }
}
async function togglePrivateChatGPT() {
 if(privateTogglePending){try{if(privateChatGPT?.status.loading)await privateChatGPT.toggle();}catch(error){record('private','failure',{error});}return;}
 privateTogglePending=true;
 try {
  // F8 capture is asynchronous. A subsequent F9 must not expose the paste
  // destination until the image has replaced the previous clipboard contents.
  await pendingScreenshot;
  privateChatGPT ||= require('./private-chatgpt.cjs').createPrivateChatGPT({koffiPath:process.env.DUMBLE_KOFFI_PATH});
  await privateChatGPT.toggle();
  record('private','toggle');
  if(privateChatGPT.status?.readyMs)record('private','ready',{level:'debug',durationMs:privateChatGPT.status.readyMs});
  privateWindowError='';updateLauncherNotice();
 } catch(error) {
  record('private','failure',{error});
  privateWindowError='Private ChatGPT could not open safely. Restart Dumble and try again. If this continues, download a fresh copy of Dumble.';
  updateLauncherNotice();
  console.error('Protected ChatGPT unavailable; no unprotected fallback opened.');
 }
 finally{privateTogglePending=false;}
}
app.on('before-quit',()=>{sessions.shutdown();screenshotter?.dispose();panel?.dispose();});
if(!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(()=>{
  if(process.platform==='win32')app.setAppUserModelId('Dumble');
  Menu.setApplicationMenu(null);
  privateShortcutAvailable = globalShortcut.register('CommandOrControl+Shift+F9',togglePrivateChatGPT);
  screenshotShortcutAvailable=globalShortcut.register('CommandOrControl+Shift+F8',captureScreenshot);
  const remote = session.fromPartition('browsing');
  remote.setPermissionRequestHandler((wc,p,cb)=>cb(false));
  remote.setPermissionCheckHandler(()=>false);
  const {width, height} = screen.getPrimaryDisplay().workAreaSize;
  home = new BrowserWindow({width:Math.min(800, width - 32),height:Math.min(560, height - 64),minWidth:480,minHeight:420,
    frame:false,icon:path.join(__dirname,'ui/dumble.ico'),useContentSize:true,backgroundColor:'#0b132b',webPreferences:{...secure,preload:path.join(__dirname,'home-preload.cjs')}});
  require('./window-controls.cjs').attachWindowControls(home,ipcMain);
  maintenance=require('./maintenance.cjs').attachMaintenance({app,home,ipcMain,dialog});
  const browse=async url=>{if(maintenance?.isInstalling?.())return {ok:false,error:'Dumble is preparing an update. Wait for it to finish or cancel from Updates.'};const started=Date.now();const result=await sessions.start(url,phase=>{record('browser','state',{level:'debug'});if(!home.isDestroyed())home.webContents.send('dumble-session-status',phase);});record('browser',result.ok?'ready':'failure',{durationMs:Date.now()-started});return result;};
  ipcMain.handle('dumble-start-session',(event,url)=>{
    if(event.sender!==home.webContents||event.senderFrame!==home.webContents.mainFrame)throw Error('Invalid sender');
    return browse(url);
  });
  ipcMain.handle('dumble-screenshot-status',event=>{
    if(event.sender!==home.webContents||event.senderFrame!==home.webContents.mainFrame)throw Error('Invalid sender');
    return {available:screenshotShortcutAvailable,...(screenshotError?{state:'error',error:screenshotError}:screenshotter?.status()||{state:'idle'})};
  });
  app.on('second-instance',()=>{if(home.isMinimized())home.restore();home.focus()});
  home.on('closed',()=>{ipcMain.removeHandler('dumble-start-session');ipcMain.removeHandler('dumble-screenshot-status');app.quit();});
  home.webContents.on('will-navigate',e=>e.preventDefault());
  home.webContents.setWindowOpenHandler(({url})=>{browse(url);return {action:'deny'}});
  home.webContents.once('did-finish-load',()=>{
    homeReady=true;
    if(screenshotShortcutAvailable)showProgress(); // Only prepare the hidden panel. No window capture.
    const unavailable=[];if(!privateShortcutAvailable)unavailable.push('Ctrl+Shift+F9');if(!screenshotShortcutAvailable)unavailable.push('Ctrl+Shift+F8');
    shortcutNotice=unavailable.length?unavailable.join(' and ')+(unavailable.length===1?' is':' are')+' already in use. Close the other Dumble window or the app using the shortcut, then restart Dumble.':'';
    updateLauncherNotice();
  });
  home.loadFile(path.join(__dirname,'ui','index.html'));
});

app.on('will-quit',()=>globalShortcut.unregisterAll());
