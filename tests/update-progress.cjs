const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'dumble-progress-'));
const pair=crypto.generateKeyPairSync('ed25519'),content=Buffer.alloc(1000,42);
async function scenario(mode){
 const dir=path.join(root,mode);fs.mkdirSync(dir);const target=path.join(dir,'Dumble.exe');fs.writeFileSync(target,'original');
 const manifest={schema:1,platform:'win32-x64',version:'2.8.0',size:content.length,sha256:mode==='hash-failure'?'0'.repeat(64):crypto.createHash('sha256').update(content).digest('hex'),url:'https://github.com/bunsybuns123/dmbl/releases/download/v2.8.0/Dumble.exe'};
 const payload=Buffer.from(JSON.stringify(manifest)),envelope={payload:payload.toString('base64'),signature:crypto.sign(null,payload,pair.privateKey).toString('base64')};
 const states=[],launches=[];let quit=false;
 const spawn=(file,args)=>{launches.push({file,args});const child=new EventEmitter();child.kill=()=>{};child.unref=()=>{};setImmediate(()=>{child.emit('spawn');child.emit('exit',0);});return child;};
 const fetch=async url=>{
  if(url.includes('api.github.com'))return new Response(JSON.stringify({draft:false,prerelease:false,tag_name:'v2.8.0',assets:[{name:'update.json',browser_download_url:'https://github.com/bunsybuns123/dmbl/releases/download/v2.8.0/update.json'}]}));
  if(url.endsWith('update.json'))return new Response(JSON.stringify(envelope));
  return {ok:true,body:(async function*(){const length=mode==='short'?900:mode==='long'?1001:1000;for(let i=0;i<length;i++)yield Buffer.from([42]);})()};
 };
 const mod={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/updater.cjs'),'utf8'),{module:mod,exports:mod.exports,__dirname:path.join(__dirname,'../app'),require:name=>name==='./update-public-key.cjs'?pair.publicKey:name==='node:child_process'?{spawn}:name.startsWith('./')?require(path.join(__dirname,'../app',name)):require(name),fetch,Buffer,AbortSignal,setTimeout,clearTimeout,setInterval,clearInterval,process:{env:{DUMBLE_PORTABLE_EXE:target},argv:[],execPath:process.execPath,pid:process.pid}});
 const u=mod.exports.createUpdater({currentVersion:'2.7.2',onState:s=>states.push(s),quit:()=>{quit=true;}});
 try{
  await u.check();assert.equal(u.state().status,'available');await u.install();
  const downloads=states.filter(s=>s.status==='downloading');
  assert.equal(downloads[0].percent,0);assert(downloads.every(s=>s.percent>=0&&s.percent<=99));assert(downloads.length<=100);
  assert(downloads.every(s=>s.totalBytes===1000&&s.percent===Math.min(99,Math.floor(s.bytes/10))));
  assert.equal(fs.readFileSync(target,'utf8'),'original');
  if(mode==='success'){
   assert.equal(u.state().status,'installing');assert.equal(quit,true);assert.equal(launches.length,2);
   assert.deepEqual(states.filter(s=>s.status!=='downloading').map(s=>s.status),['checking','available','verifying','preparing','installing']);
   assert.equal(states.find(s=>s.status==='preparing').percent,100);
   assert.equal(states.find(s=>s.status==='verifying').percent,undefined);
  }else{
   assert.equal(u.state().status,'error');assert.equal(quit,false);assert.equal(launches.length,0);
   assert(!states.some(s=>s.percent===100||s.status==='preparing'));
   assert.deepEqual(fs.readdirSync(dir),['Dumble.exe']);
  }
 }finally{u.dispose();}
}
(async()=>{try{for(const mode of ['success','hash-failure','short','long'])await scenario(mode);console.log('PASS measured download progress, bounded events, verification stages and failed-download preservation');}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
