const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const {default:puppeteer}=await import('../app/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');
 const browser=await puppeteer.launch({executablePath:process.argv[2]||path.resolve(__dirname,'../../dumble-optimized/Dumble-Portable/resources/chrome-win64/chrome.exe'),pipe:true,headless:true,protocolTimeout:20000});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.evaluateOnNewDocument(()=>{
   window.testCalls=[];window.testUpdate=null;
   window.dumbleMaintenance={status:async()=>({update:{status:'idle'},diagnostics:{detailed:false}}),check:async()=>{testCalls.push('check');return {status:'available',version:'2.6.6'};},install:async()=>testCalls.push('install'),preview:async()=>({text:'Synthetic diagnostic log\n<not-html>',bytes:40}),save:async()=>{testCalls.push('save');return {canceled:false};},detailed:async value=>testCalls.push(['detailed',value]),onUpdate:callback=>{window.testUpdate=callback;}};
  });
  await page.goto(pathToFileURL(path.resolve(__dirname,'../app/ui/index.html')).href+'#updates');
  await page.waitForSelector('#updates:not([hidden])');
  await page.click('#checkUpdates');await page.waitForFunction(()=>document.getElementById('updateStatus').textContent.includes('2.6.6'));
  assert.equal(await page.$eval('#updateBanner',el=>el.hidden),true);await page.click('nav a[href="#session"]');await page.waitForSelector('#session:not([hidden])');assert.equal(await page.$eval('#updateBanner',el=>el.hidden),false);
  await page.click('#updateLater');assert.equal(await page.$eval('#updateBanner',el=>el.hidden),true);
  await page.evaluate(()=>testUpdate({status:'available',version:'2.6.6'}));assert.equal(await page.$eval('#updateBanner',el=>el.hidden),true);
  await page.click('#updatesNav');assert.equal(await page.$eval('#installUpdate',el=>el.hidden),false);await page.click('#installUpdate');
  await page.click('nav a[href="#activity"]');await page.waitForSelector('#activity:not([hidden])');await page.click('.activityDiagnostics summary');
  await page.click('#detailedLogs');await page.click('#previewDiagnostics');
  await page.waitForSelector('#diagnosticPreview[open]');assert.equal(await page.$eval('#diagnosticText',el=>el.textContent),'Synthetic diagnostic log\n<not-html>');assert.equal(await page.$('#diagnosticText not-html'),null);
  await page.click('#saveDiagnostics');await page.waitForFunction(()=>document.getElementById('diagnosticSaveStatus').textContent.includes('saved'));
  await page.click('#closeDiagnostics');assert.equal(await page.$eval('#diagnosticPreview',el=>el.open),false);
  const calls=await page.evaluate(()=>testCalls);assert(calls.includes('check'));assert(calls.includes('install'));assert(calls.includes('save'));assert(calls.some(v=>Array.isArray(v)&&v[0]==='detailed'&&v[1]===true));assert.deepEqual(errors,[]);
  console.log('PASS maintenance UI check, Later, install, detailed, preview, ZIP save, and no page errors');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
