const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const {default:p}=await import('../app/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');
 const b=await p.launch({executablePath:path.resolve(__dirname,'../../dumble-optimized/Dumble-Portable/resources/chrome-win64/chrome.exe'),pipe:true,headless:true});
 try{
 const page=await b.newPage();await page.setViewport({width:800,height:560});
 await page.evaluateOnNewDocument(()=>{window.dumbleSessions={start:async()=>({ok:true}),onStatus:()=>{}};});
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app/ui/index.html')).href+'#session');
 await page.type('#url','https://example.com');await page.click('#startSession');
 await page.waitForFunction(()=>document.getElementById('launchStatus').dataset.state==='ready');
 await page.waitForFunction(()=>document.getElementById('launchStatus').getAnimations().some(a=>a.effect.getTiming().duration===180),{timeout:5000});
 await page.waitForFunction(()=>document.getElementById('launchStatus').hidden);
 await page.click('nav a[href="#activity"]');
 const aligned=await page.evaluate(()=>{const ids=['logSearch','logFilter','copy','export','clearActivity'];return ids.map(id=>{const r=document.getElementById(id).getBoundingClientRect();return r.y+r.height/2;});});
 assert(Math.max(...aligned)-Math.min(...aligned)<1);
 assert.equal(await page.$eval('#clearActivity',e=>getComputedStyle(e).backgroundColor),await page.$eval('#copy',e=>getComputedStyle(e).backgroundColor));
 await page.click('.activityDiagnostics summary');assert(await page.$eval('#previewDiagnostics',e=>e.getBoundingClientRect().height>0));
 for(const width of [480,800]){await page.setViewport({width,height:560});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 console.log('PASS activity control alignment, matching Clear fill, ready fade-out, diagnostics disclosure, narrow layout');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
