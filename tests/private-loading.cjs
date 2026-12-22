const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const tick=()=>new Promise(r=>setImmediate(r));
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
function fixture(protection=true){
 const setup=deferred(),network=deferred(),events=[];let affinity=0,controller;
 class Contents extends EventEmitter{
  constructor(){super();this.mainFrame={};this.debugger=new EventEmitter();this.debugger.attach=()=>{};this.debugger.sendCommand=method=>method==='Page.enable'?setup.promise:Promise.resolve();}
  setWindowOpenHandler(){} isDestroyed(){return false;} close(){events.push('close');}
  executeJavaScript(script){events.push(script);return Promise.resolve();}
  loadURL(url){if(url==='about:blank')return Promise.resolve();events.push('network');return network.promise;}
 }
 class Window extends EventEmitter{
  constructor(options){super();assert.equal(options.show,false);this.webContents=new Contents();this.visible=false;this.contentView={addChildView:()=>events.push('attach')};}
  removeMenu(){} loadFile(){return Promise.resolve();}setContentProtection(){events.push('protect');}
  getNativeWindowHandle(){const b=Buffer.alloc(8);b.writeBigUInt64LE(1n);return b;}getContentBounds(){return {width:800,height:600};}
  isDestroyed(){return false;}isVisible(){return this.visible;}isMinimized(){return false;}hide(){this.visible=false;events.push('hide');}
 }
 class View{constructor(){this.webContents=new Contents();}setBounds(){}}
 const app=new EventEmitter(),session=new EventEmitter();session.setPermissionRequestHandler=()=>{};session.setPermissionCheckHandler=()=>{};
 const electron={app,BrowserWindow:Window,WebContentsView:View,session:{fromPartition:()=>session},ipcMain:{handle(){},removeHandler(){}}};
 const k={load:()=>({func:signature=>signature.includes('SetWindowDisplayAffinity')?()=>{affinity=17;return protection?1:0;}:signature.includes('GetWindowDisplayAffinity')?(_h,out)=>{out[0]=affinity;return 1;}:()=>0})};
 const presentation={remember(){},dispose(){},hide:w=>w?.hide(),show:w=>{assert.equal(affinity,17);assert(events.includes('protect'));w.visible=true;events.push('show');}};
 const module={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/private-chatgpt.cjs'),'utf8'),{module,require:n=>n==='electron'?electron:n==='koffi'?k:n==='./private-window-presentation.cjs'?{createPresentation:()=>presentation}:require(n),__dirname:path.join(__dirname,'../app'),URL,Date,Buffer});
 controller=module.exports.createPrivateChatGPT({startURL:'http://127.0.0.1/private',testOrigin:'http://127.0.0.1'});
 return {controller,events,setup,network};
}
(async()=>{
 const f=fixture(),opening=f.controller.show();await tick();
 assert(f.controller.window.isVisible(),'Protected shell must appear while debugger initialization is pending');
 assert.equal(f.controller.status.loading,true);assert(!f.events.includes('network'));
 await f.controller.toggle();assert.equal(f.controller.window.isVisible(),false);
 f.setup.resolve();await tick();assert(f.events.includes('network'));assert(f.events.some(e=>e.includes('Loading ChatGPT')&&e.includes("getElementById('home').disabled=true")));
 assert.equal(f.controller.window.isVisible(),false,'Network startup must not reshow a hidden window');
 f.network.resolve();await opening;assert.equal(f.controller.status.loading,false);assert.equal(f.controller.status.loaded,true);assert.equal(f.controller.window.isVisible(),false);
 assert(f.events.some(e=>e.includes("getElementById('reload').disabled=false")));
 await f.controller.toggle();assert(f.controller.window.isVisible());
 const bad=fixture(false);await assert.rejects(bad.controller.show());assert(!bad.events.includes('show'));assert.equal(bad.controller.status.blocked,true);
 console.log('PASS protected shell before deferred setup/network, loading status, in-flight hide, completion remains hidden and protection failure');
})().catch(e=>{console.error(e);process.exitCode=1;});
