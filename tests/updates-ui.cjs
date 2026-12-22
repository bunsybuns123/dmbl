const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
(async()=>{
 const {default:p}=await import('../app/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');
 const b=await p.launch({executablePath:path.resolve(__dirname,'../../dumble-optimized/Dumble-Portable/resources/chrome-win64/chrome.exe'),pipe:true,headless:true});
 try{
  const page=await b.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.evaluateOnNewDocument(()=>{window.dumbleMaintenance={status:async()=>({update:{status:'idle',currentVersion:'2.7.2'},diagnostics:{detailed:false}}),onUpdate:f=>window.pushUpdate=f,check:async()=>({status:'idle',currentVersion:'2.7.2'}),install:async()=>{},preview:async()=>({text:''}),save:async()=>({canceled:true}),detailed:async()=>{}};});
  const url=pathToFileURL(path.resolve(__dirname,'../app/ui/index.html')).href;
  await page.goto(url+'#session');await page.evaluate(()=>document.fonts.ready);
  const headingFont=await page.$eval('#sessionTitle',e=>getComputedStyle(e).fontFamily);
  await page.click('#updatesNav');await page.waitForSelector('#updates:not([hidden])');
  assert.equal(await page.$eval('#updatesTitle',e=>getComputedStyle(e).fontFamily),headingFont);
  assert.equal(await page.$eval('#updatesNav',e=>e.getAttribute('aria-current')),'page');
  await page.evaluate(()=>pushUpdate({status:'available',currentVersion:'2.7.2',version:'2.7.3',notesVersion:'2.7.3',releaseNotes:'## Improvements\n- Better updates\n- <img src=x onerror=alert(1)>\n\n'+ 'LongWord'.repeat(70)}));
  assert.equal(await page.$eval('#updatesNav',e=>e.dataset.available),'true');
  assert.equal(await page.$eval('#currentVersion',e=>e.textContent),'Dumble 2.7.2');
  assert.equal(await page.$('#releaseNotesText img'),null);
  fs.mkdirSync(path.resolve(__dirname,'../../.release-tools/updates-previews'),{recursive:true});
  for(const width of [480,800])for(const dark of [true,false]){
   await page.setViewport({width,height:600});await page.evaluate(d=>{document.documentElement.dataset.dark=String(d);document.documentElement.dataset.reduce='true';},dark);
   await new Promise(r=>setTimeout(r,350));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No page overflow');
   const metrics=await page.evaluate(()=>{const a=document.querySelector('#bannerUpdate'),c=document.querySelector('#checkUpdates'),n=document.querySelector('#updatesNav'),s=document.querySelector('nav a[href="#session"]');return {r:getComputedStyle(a).borderRadius,other:getComputedStyle(c).borderRadius,nav:getComputedStyle(n).height,session:getComputedStyle(s).height,left:document.querySelector('#updatesTitle').getBoundingClientRect().left,panel:document.querySelector('.updateSummary').getBoundingClientRect().left};});
   assert.equal(metrics.r,metrics.other);assert.equal(metrics.nav,metrics.session);assert(Math.abs(metrics.left-metrics.panel)<1);
   await page.screenshot({path:path.resolve(__dirname,`../../.release-tools/updates-previews/${width}-${dark?'dark':'light'}.png`)});
  }
  assert.equal(await page.$eval('#updateBanner',e=>e.hidden),true);await page.click('nav a[href="#session"]');await page.waitForSelector('#updateBanner:not([hidden])');
  await page.click('#updateLater');assert.equal(await page.$eval('#updateBanner',e=>e.hidden),true);assert.equal(await page.$eval('#updatesNav',e=>e.dataset.available),'true');
  await page.click('#fold');assert.equal(await page.$eval('#sidebar',e=>e.dataset.open),'true');await page.click('#updatesNav');assert.equal(await page.$eval('#sidebar',e=>e.dataset.open),'false');
  await page.goto('about:blank');await page.goto(url);await page.waitForSelector('#updates:not([hidden])');
  await page.evaluate(()=>pushUpdate({status:'available',currentVersion:'2.7.2',version:'2.7.3'}));
  await page.click('nav a[href="#session"]');assert.equal(await page.$eval('#updateBanner',e=>e.hidden),true,'Later persists across reload');
  await page.evaluate(()=>pushUpdate({status:'available',currentVersion:'2.7.2',version:'2.7.4'}));assert.equal(await page.$eval('#updateBanner',e=>e.hidden),false,'New release prompts again');
  await page.click('#updatesNav');await page.evaluate(()=>pushUpdate({status:'downloading',currentVersion:'2.7.2',version:'2.7.4',percent:42}));
  assert.equal(await page.$eval('#updateProgress',e=>e.value),42);assert.match(await page.$eval('#updateStatus',e=>e.textContent),/42%/);
  await page.evaluate(()=>localStorage.setItem('dumble-last-version','2.7.1'));await page.reload();await page.waitForSelector('#updateSuccess:not([hidden])');
  assert.match(await page.$eval('#updateSuccessText',e=>e.textContent),/2.7.2/);await page.click('#dismissUpdateSuccess');assert.equal(await page.$eval('#updateSuccess',e=>e.hidden),true);
  assert.deepEqual(errors,[]);console.log('PASS Updates routing, fonts, safe notes, prompt, sidebar, alignment, themes and narrow layouts');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
