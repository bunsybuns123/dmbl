const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
(async()=>{
 const {default:p}=await import('../app/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');
 const browser=await p.launch({executablePath:path.resolve(__dirname,'../../dumble-optimized/Dumble-Portable/resources/chrome-win64/chrome.exe'),pipe:true,headless:true});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.evaluateOnNewDocument(()=>{
   window.calls=[];window.dumbleMaintenance={status:async()=>({update:{status:'idle',currentVersion:'2.7.3'},diagnostics:{detailed:false}}),onUpdate:f=>window.push=f,check:async()=>{calls.push('check');return {status:'idle'};},install:async()=>{calls.push('install');},cancel:async()=>{calls.push('cancel');push({status:'cancelled',retryable:true,currentVersion:'2.7.3',version:'2.7.4'});},preview:async()=>({text:'Synthetic update diagnostic report',bytes:34}),save:async()=>{calls.push('save');return {canceled:false};},detailed:async()=>{}};
  });
  await page.goto(pathToFileURL(path.resolve(__dirname,'../app/ui/index.html')).href+'#updates');await page.evaluate(()=>document.fonts.ready);
  const send=state=>page.evaluate(s=>push({currentVersion:'2.7.3',version:'2.7.4',notesVersion:'2.7.4',releaseNotes:'## Improvements\n- Live progress and cancellation',...s}),state);
  const downloading={status:'downloading',bytes:176160768,totalBytes:419430400,percent:42,bytesPerSecond:10485760,etaSeconds:24,canCancel:true};
  await send(downloading);
  assert.equal(await page.$eval('#updateProgress',e=>e.value),42);
  assert.equal(await page.$eval('#updatePercent',e=>e.textContent),'42%');
  assert.match(await page.$eval('#updateTransfer',e=>e.textContent),/168\.0 MB of 400\.0 MB/);
  assert.match(await page.$eval('#updateSpeed',e=>e.textContent),/10\.0 MB\/s/);
  assert.equal(await page.$eval('#updateEta',e=>e.hidden),false);
  await send({...downloading,etaSeconds:null,bytesPerSecond:null});assert.equal(await page.$eval('#updateEta',e=>e.hidden),true);
  await page.evaluate(()=>document.getElementById('startSession').dataset.loading='true');await send(downloading);
  assert.equal(await page.$eval('#startSession',e=>e.disabled),true,'Progress cannot enable an active session launch');
  await page.evaluate(()=>document.getElementById('startSession').dataset.loading='false');
  const screenshots=path.resolve(__dirname,'../../.release-tools/progress-previews');fs.mkdirSync(screenshots,{recursive:true});
  for(const width of [480,800])for(const dark of [true,false])for(const status of ['downloading','error']){
   await page.setViewport({width,height:560});await page.evaluate(d=>{document.documentElement.dataset.dark=String(d);document.documentElement.dataset.reduce='true';},dark);
   await send(status==='downloading'?downloading:{status:'error',failedStage:'preparing',retryable:true,error:'The update could not be prepared. Your current version is unchanged.'});
   await new Promise(r=>setTimeout(r,200));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
   assert(await page.$eval('#updateWork',e=>e.scrollWidth<=e.clientWidth),'Progress card content fits');
   const radii=await page.evaluate(()=>['checkUpdates','cancelUpdate','retryUpdate','saveUpdateDiagnostics'].map(id=>getComputedStyle(document.getElementById(id)).borderRadius));assert.equal(new Set(radii).size,1);
   await page.screenshot({path:path.join(screenshots,`${width}-${dark?'dark':'light'}-${status}.png`)});
  }
  await send(downloading);await page.click('#cancelUpdate');assert.equal(await page.$eval('#retryUpdate',e=>e.hidden),false);await page.click('#retryUpdate');
  assert.deepEqual(await page.evaluate(()=>calls),['cancel','install']);
  for(const status of ['verifying','preparing','installing']){
   await send({status,canCancel:status!=='installing'});
   assert.equal(await page.$eval('#updateProgress',e=>e.hidden),true,'Later stages must not invent a percentage');
   assert.equal(await page.$eval('#startSession',e=>e.disabled),true);
   assert.equal(await page.$eval('#cancelUpdate',e=>e.hidden),status==='installing');
   assert.equal(await page.$eval('#updateStages [aria-current]',e=>e.dataset.stage),status);
  }
  await send({status:'error',failedStage:'preparing',retryable:true,error:'Synthetic failure'});
  await page.click('#saveUpdateDiagnostics');await page.waitForSelector('#diagnosticPreview[open]');assert.match(await page.$eval('#diagnosticText',e=>e.textContent),/Synthetic/);await page.click('#saveDiagnostics');await page.click('#closeDiagnostics');
  await page.click('#cancelUpdate');await page.waitForSelector('#session:not([hidden])');await page.click('#updatesNav');assert.match(await page.$eval('#updateStageDetail',e=>e.textContent),/Synthetic failure/);
  await page.click('#retryUpdate');assert.equal((await page.evaluate(()=>calls)).filter(c=>c==='install').length,2);
  await send({status:'error',failedStage:'checking',retryable:false,error:'Check failed'});await page.click('#retryUpdate');assert((await page.evaluate(()=>calls)).includes('check'));
  assert.deepEqual(errors,[]);console.log('PASS live metrics, theme/layout, cancellation, retry, retained failure, report export and preparation lock');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
