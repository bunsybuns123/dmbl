const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

(async()=>{
 for(const captureAvailable of [true,false]){
  let shortcut,loaded,fail=true,activations=0;
  const notice={hidden:true,textContent:''};
  const app={on(){},requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve(),quit(){}};
  class BrowserWindow{
   constructor(){this.webContents={mainFrame:{},on(){},send(){},setWindowOpenHandler(){},once(event,callback){loaded=callback;},executeJavaScript:async script=>vm.runInNewContext(script,{document:{getElementById:()=>notice}})};}
   on(){} isDestroyed(){return false;} loadFile(){} focus(){activations++;} show(){activations++;} restore(){activations++;}
  }
  const electron={app,BrowserWindow,session:{fromPartition:()=>({setPermissionRequestHandler(){},setPermissionCheckHandler(){}})},Menu:{setApplicationMenu(){}},screen:{getPrimaryDisplay:()=>({workAreaSize:{width:1920,height:1080}})},ipcMain:{handle(){},removeHandler(){}},globalShortcut:{register(key,callback){if(key.endsWith('F9')){shortcut=callback;return true;}return captureAvailable;},unregisterAll(){}}};
  const modules={electron,'./maintenance.cjs':{attachMaintenance:()=>({record(){}})},'./session-launch.cjs':{createSessionLauncher:()=>({shutdown(){}})},'./private-chatgpt.cjs':{createPrivateChatGPT:()=>({toggle:async()=>{if(fail)throw Error('Synthetic protection failure');}})},'./capture-panel.cjs':{createCapturePanel:()=>({warm(){}})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/main.cjs'),'utf8'),{require:name=>modules[name]||require(name),__dirname:path.join(__dirname,'../app'),process,console:{error(){}}});
  await new Promise(resolve=>setImmediate(resolve));
  await shortcut();
  assert.equal(notice.hidden,true,'Failure before UI readiness must be retained for later display');
  loaded();
  assert.equal(notice.hidden,false);
  assert.match(notice.textContent,/Private ChatGPT could not open safely/);
  assert.match(notice.textContent,/Restart Dumble/);
  if(!captureAvailable)assert.match(notice.textContent,/Ctrl\+Shift\+F8.*already in use/);
  fail=false;await shortcut();
  assert.doesNotMatch(notice.textContent,/could not open safely/);
  assert.equal(notice.hidden,captureAvailable,'Recovery preserves unrelated shortcut conflict notice');
  fail=true;await shortcut();
  assert.match(notice.textContent,/could not open safely/);
  assert.equal(activations,0,'Error reporting must not activate or restore the launcher');
 }
 console.log('PASS private-window failure notice, early failure retention, recovery, conflict preservation, and no launcher activation');
})().catch(error=>{console.error(error);process.exitCode=1;});
