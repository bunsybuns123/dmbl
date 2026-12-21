// Run with pristine Electron and this script as its app. Only synthetic loopback content.
const {app}=require('electron'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'dumble-loading-'));
app.setPath('userData',profile);
const output=process.env.DUMBLE_LOADING_RESULT;if(!output)throw Error('Set DUMBLE_LOADING_RESULT');
app.whenReady().then(async()=>{
 let server,controller,timer;const result={started:new Date().toISOString(),syntheticDelayMs:3000};
 const finish=()=>{clearInterval(timer);fs.writeFileSync(output,JSON.stringify(result,null,2));server?.closeAllConnections();server?.close();app.quit();};
 const deadline=setTimeout(()=>{result.error='Synthetic loading test timed out';result.status=controller?.status;finish();},45000);
 try{
  server=http.createServer((_req,res)=>setTimeout(()=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Synthetic loading fixture</title><p>Local loading test</p>');},3000));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  controller=require('../app/private-chatgpt.cjs').createPrivateChatGPT({startURL:origin,testOrigin:origin});
  const started=Date.now();timer=setInterval(()=>{if(controller.window?.isVisible()&&result.firstVisibleMs===undefined){result.firstVisibleMs=Date.now()-started;result.affinity=controller.affinity();result.loadingAtFirstVisible=controller.status.loading;}},20);
  await controller.show();result.loadedMs=Date.now()-started;result.status=controller.status;
  result.passed=result.loadingAtFirstVisible===true&&result.affinity===17&&result.loadedMs-result.firstVisibleMs>=2500&&controller.status.loaded;
 }catch(error){result.error=error.message;}finally{clearTimeout(deadline);finish();}
});
