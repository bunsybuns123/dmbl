const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'dumble-progress-'));
const pair=crypto.generateKeyPairSync('ed25519'),content=Buffer.alloc(1000,42);
async function scenario(mode){
 const dir=path.join(root,mode);fs.mkdirSync(dir);const target=path.join(dir,'Dumble.exe');fs.writeFileSync(target,'original');
 const manifest={schema:1,platform:'win32-x64',version:'2.8.0',size:content.length,sha256:mode==='hash-failure'?'0'.repeat(64):crypto.createHash('sha256').update(content).digest('hex'),url:'https://github.com/bunsybuns123/dmbl/releases/download/v2.8.0/Dumble.exe'};
 const payload=Buffer.from(JSON.stringify(manifest)),envelope={payload:payload.toString('base64'),signature:crypto.sign(null,payload,pair.privateKey).toString('base64')};
 const states=[],launches=[],stagedPaths=[];let quit=false,u,cancelled,aborted=false,killed=false,clock=0,downloadsStarted=0,heartbeat;
 const metrics=mode.startsWith('metrics');
 const cancel=()=>{cancelled=u.cancel();};
 const spawn=(file,args)=>{
  launches.push({file,args});
  if(mode==='cancel-real-preparing'){
   const child=require('node:child_process').spawn(process.execPath,['-e','setInterval(() => {}, 1000)'],{windowsHide:true,stdio:'ignore'}),kill=child.kill.bind(child);
   child.kill=()=>{killed=true;assert(fs.existsSync(file));return kill();};child.once('spawn',()=>setImmediate(cancel));return child;
  }
  const child=new EventEmitter();child.unref=()=>{};
  child.kill=()=>{killed=true;assert(fs.existsSync(file),'Running staged executable must survive until process exit');setImmediate(()=>child.emit('exit',null));return true;};
  setImmediate(()=>{
   if(args[0]!=='--prepare-runtime'&&mode==='helper-failure'){child.emit('error',Error('Spawn failed'));return;}
   child.emit('spawn');
   if(args[0]==='--prepare-runtime'&&mode==='cancel-preparing'){cancel();return;}
   child.emit('exit',mode==='prepare-failure'?1:0);
   if(args[0]==='--prepare-runtime'&&mode==='cancel-prepare-exit')cancel();
  });return child;
 };
 const fetch=async(url,{signal}={})=>{
  if(url.includes('api.github.com'))return new Response(JSON.stringify({draft:false,prerelease:false,tag_name:'v2.8.0',assets:[{name:'update.json',browser_download_url:'https://github.com/bunsybuns123/dmbl/releases/download/v2.8.0/update.json'}]}));
  if(url.endsWith('update.json'))return new Response(JSON.stringify(envelope));
  downloadsStarted++;
  if(mode==='cancel-fetch')return new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>{aborted=true;reject(signal.reason);},{once:true});setImmediate(cancel);});
  return {ok:true,body:(async function*(){
   const length=mode==='short'?900:mode==='long'?1001:1000,chunkSize=metrics?100:1;
   for(let i=0;i<length;i+=chunkSize){
    signal.throwIfAborted();
    if(mode==='metrics-stall'&&i===300){clock+=6000;heartbeat();}
    if(metrics)clock+=1000;yield Buffer.alloc(chunkSize,42);
   }
  })()};
 };
 const mod={exports:{}};
 const fileSystem={...fs,openSync:(file,...args)=>{if(String(file).endsWith('.exe'))stagedPaths.push(file);return fs.openSync(file,...args);},writeFileSync:(file,...args)=>{const result=fs.writeFileSync(file,...args);if(mode==='cancel-config'&&String(file).endsWith('.json'))cancel();return result;}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/updater.cjs'),'utf8'),{module:mod,exports:mod.exports,__dirname:path.join(__dirname,'../app'),require:name=>name==='./update-public-key.cjs'?pair.publicKey:name==='node:child_process'?{spawn}:name==='node:fs'?fileSystem:name==='node:perf_hooks'&&metrics?{performance:{now:()=>clock}}:name.startsWith('./')?require(path.join(__dirname,'../app',name)):require(name),fetch,Buffer,AbortSignal,AbortController,setTimeout,clearTimeout,setInterval:(callback,ms)=>{if(ms===1000)heartbeat=callback;return setInterval(callback,ms);},clearInterval,process:{env:{DUMBLE_PORTABLE_EXE:target},argv:[],execPath:process.execPath,pid:process.pid}});
 u=mod.exports.createUpdater({currentVersion:'2.7.2',onState:s=>{
  states.push(s);
  if((mode==='cancel-download'||mode==='retry')&&s.status==='downloading'&&s.percent===10&&downloadsStarted===1)cancel();
  if(mode==='cancel-verifying'&&s.status==='verifying')cancel();
  if(mode==='cancel-before-prepare'&&s.status==='preparing')cancel();
  if(mode==='cancel-handoff'&&s.status==='installing')cancel();
 },quit:()=>{quit=true;}});
 try{
  await u.check();assert.equal(u.state().status,'available');await u.install();
  const downloads=states.filter(s=>s.status==='downloading');
  assert.equal(downloads[0].percent,0);assert(downloads.every(s=>s.percent>=0&&s.percent<=99));assert(downloads.length<=100);
  assert(downloads.every(s=>s.totalBytes===1000&&s.percent===Math.min(99,Math.floor(s.bytes/10))));
  assert.equal(fs.readFileSync(target,'utf8'),'original');
  assert.equal(u.state().canCancel,false);
  if(['success','cancel-handoff'].includes(mode)||metrics){
   assert.equal(u.state().status,'installing');assert.equal(quit,true);assert.equal(launches.length,2);
   assert.deepEqual(states.filter(s=>s.status!=='downloading').map(s=>s.status),['checking','available','verifying','preparing','installing']);
   assert.equal(states.find(s=>s.status==='preparing').percent,100);
   assert.equal(states.find(s=>s.status==='verifying').percent,undefined);
   assert(states.filter(s=>['downloading','verifying','preparing'].includes(s.status)).every(s=>s.canCancel));
   if(metrics){
    assert.equal(downloads[0].bytesPerSecond,null);assert.equal(downloads[0].etaSeconds,null);
    assert.equal(downloads.find(s=>s.bytes===200).etaSeconds,null);
    const stable=downloads.find(s=>s.bytes===300);assert.equal(stable.bytesPerSecond,100);assert.equal(stable.etaSeconds,7);
    if(mode==='metrics-stall'){const stalled=downloads.find(s=>s.bytes===300&&s.bytesPerSecond===0);assert(stalled);assert.equal(stalled.etaSeconds,null);}
   }
  }else if(mode.startsWith('cancel-')||mode==='retry'){
   await cancelled;assert.equal(u.state().status,'cancelled');assert.equal(u.state().retryable,true);assert.equal(quit,false);
   assert.equal(launches.length,['cancel-preparing','cancel-real-preparing','cancel-prepare-exit','cancel-config'].includes(mode)?1:0);
   assert.deepEqual(fs.readdirSync(dir),['Dumble.exe']);
   if(mode==='cancel-fetch')assert(aborted);
   if(['cancel-preparing','cancel-real-preparing'].includes(mode))assert(killed);
   if(mode==='retry'){
    await u.install();assert.equal(u.state().status,'installing');assert.equal(downloadsStarted,2);
    assert.equal(stagedPaths.length,2);assert.notEqual(stagedPaths[0],stagedPaths[1]);
   }
  }else{
   assert.equal(u.state().status,'error');assert.equal(u.state().retryable,true);assert.equal(quit,false);
   assert.equal(launches.length,mode==='prepare-failure'?1:mode==='helper-failure'?2:0);
   assert.equal(u.state().failedStage,mode==='prepare-failure'?'preparing':mode==='helper-failure'?'installing':mode==='long'?'downloading':'verifying');
   if(!['prepare-failure','helper-failure'].includes(mode))assert(!states.some(s=>s.percent===100||s.status==='preparing'));
   assert.deepEqual(fs.readdirSync(dir),['Dumble.exe']);
  }
 }finally{u.dispose();}
}
(async()=>{try{for(const mode of ['success','hash-failure','short','long','metrics','metrics-stall','prepare-failure','helper-failure','cancel-fetch','cancel-download','cancel-verifying','cancel-before-prepare','cancel-preparing','cancel-real-preparing','cancel-prepare-exit','cancel-config','cancel-handoff','retry'])await scenario(mode);console.log('PASS measured progress/ETA, failure preservation, cancel fetch/preparation races, real child termination, handoff boundary and fresh retry');}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
