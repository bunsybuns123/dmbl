const assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createSessionLauncher}=require('./app/session-launch.cjs');
(async()=>{
 let children=[],kills=[];
 let attempted=false;
 const missing=createSessionLauncher({existsSync:()=>false,spawn:()=>{attempted=true;throw Error('must not launch');}});
 const absent=await missing.start('http://127.0.0.1/');assert.equal(absent.ok,false);assert.match(absent.error,/bundled testing browser is missing/);assert.equal(attempted,false);
 assert.equal((await missing.start('http://127.0.0.1/')).ok,false);

 const spawn=(file,args,options)=>{
  if(file==='taskkill'){kills.push(args);return new EventEmitter();}
  const child=new EventEmitter();child.args=args;child.pid=100+children.length;child.stderr=new EventEmitter();child.stderr.resume=()=>{};child.stdin=new EventEmitter();child.stdin.end=value=>child.url=value;children.push(child);return child;
 };
 const launcher=createSessionLauncher({spawn,timeoutMs:40,existsSync:()=>true}),phases=[];
 assert.equal((await launcher.start('file:///secret')).ok,false);assert.equal(children.length,0);
 let result=launcher.start('https://example.com',phase=>phases.push(phase));
 assert.equal((await launcher.start('https://example.com')).ok,false);assert.equal(children.length,1);
 const first=children[0];assert.equal(first.url,'https://example.com\n');assert.equal(first.args[1],require('node:path').join(__dirname,'chrome-win64/chrome.exe'));
 first.emit('message',{type:'other',state:'ready'});first.emit('message',{type:'dumble-session',state:'loading'});
 assert.deepEqual(phases,['starting','loading']);first.emit('message',{type:'dumble-session',state:'ready'});assert.deepEqual(await result,{ok:true});
 first.emit('exit',0); // A later close must not reset a newer launch.
 result=launcher.start('https://example.com');children.at(-1).emit('exit',0);assert.equal((await result).ok,false);
 result=launcher.start('https://example.com');children.at(-1).emit('error',Error('launch failed'));assert.equal((await result).ok,false);
 result=launcher.start('https://example.com');children.at(-1).emit('message',{type:'dumble-session',state:'error'});assert.equal((await result).ok,false);
 assert.equal((await launcher.start('https://example.com')).ok,false);assert(kills.length>=2);
 result=launcher.start('https://example.com');children.at(-1).emit('message',{type:'dumble-session',state:'ready'});assert.equal((await result).ok,true);
 launcher.shutdown();console.log('PASS: real readiness protocol, duplicate prevention, launch/navigation/close/timeout failures and retry');
})().catch(error=>{console.error(error);process.exitCode=1;});
