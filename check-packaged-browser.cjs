const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path');
(async()=>{
 const runtime=path.resolve(process.argv[2]);
 let requests=0;
 const server=http.createServer((req,res)=>{requests++;res.end('<!doctype html><title>Dumble local browser test</title><p>Synthetic local test content</p>');});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const {createSessionLauncher}=require(path.join(runtime,'resources/app/session-launch.cjs'));
 const launcher=createSessionLauncher({execPath:path.join(runtime,'electron.exe'),timeoutMs:45000});
 const states=[];
 try{
  const result=await launcher.start('http://127.0.0.1:'+server.address().port,state=>states.push(state));
  assert.deepEqual(result,{ok:true});assert(requests>0);assert.deepEqual(states,['starting','loading']);
  const missing=createSessionLauncher({browserPath:path.join(runtime,'missing/chrome.exe')});
  const failure=await missing.start('http://127.0.0.1:'+server.address().port);
  assert.equal(failure.ok,false);assert.match(failure.error,/bundled testing browser is missing/);
  console.log(JSON.stringify({passed:true,states,requests,missingBrowserFails:true}));
 }finally{launcher.shutdown();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
