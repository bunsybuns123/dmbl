const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const code=fs.readFileSync(path.join(__dirname,'../app/update-helper.cjs'),'utf8').replace('main().catch(()=>{process.exitCode=1;});','globalThis.done=main();');
(async()=>{
 for(const succeeds of [true,false]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dumble-helper-test-'));
  try{
   const target=path.join(dir,'Dumble.exe'),staged=path.join(dir,'new.exe'),config=staged+'.json';
   fs.writeFileSync(target,'OLD');fs.writeFileSync(staged,'NEW');
   const pair=crypto.generateKeyPairSync('ed25519'),m={schema:1,platform:'win32-x64',version:'2.8.0',size:3,sha256:crypto.createHash('sha256').update('NEW').digest('hex'),url:'https://github.com/bunsybuns123/dmbl/releases/download/v2.8.0/Dumble.exe'};
   const payload=Buffer.from(JSON.stringify(m));
   fs.writeFileSync(config,JSON.stringify({target,staged,envelope:{payload:payload.toString('base64'),signature:crypto.sign(null,payload,pair.privateKey).toString('base64')},currentVersion:'2.7.0',parentPid:999999,args:[]}));
   let launches=0;
   const spawn=(_file,_args,options)=>{launches++;const child=new EventEmitter();child.unref=()=>{};queueMicrotask(()=>{if(succeeds)fs.writeFileSync(options.env.DUMBLE_UPDATE_ACK,'ready');child.emit('spawn');});return child;};
   const context={Buffer,console,setTimeout:fn=>queueMicrotask(fn),process:{argv:['node','helper',config],env:{},kill(){throw Error('exited');}},require:name=>name==='node:child_process'?{spawn,spawnSync(){}}:name==='./update-public-key.cjs'?pair.publicKey:name==='./update-verification.cjs'?require('../app/update-verification.cjs'):require(name)};
   vm.createContext(context);vm.runInContext(code,context);
   if(succeeds){await context.done;assert.equal(fs.readFileSync(target,'utf8'),'NEW');assert.equal(launches,1);}else{await assert.rejects(context.done,/did not become ready/);assert.equal(fs.readFileSync(target,'utf8'),'OLD');assert.equal(launches,2);}
   assert.equal(fs.existsSync(staged+'.previous'),false);assert.equal(fs.existsSync(config),false);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
 console.log('PASS helper filesystem replacement, readiness success, readiness failure rollback and cleanup (process launch simulated)');
})().catch(error=>{console.error(error);process.exitCode=1;});
