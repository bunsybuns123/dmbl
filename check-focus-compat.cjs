const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path');
const install=require('./app/focus-compat.cjs');
(async()=>{
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<input id="a"><input id="b"><script>window.events={blur:0,visibility:0,inputBlur:0};window.addEventListener('blur',()=>events.blur++);document.addEventListener('visibilitychange',()=>events.visibility++);a.addEventListener('blur',()=>events.inputBlur++);</script>`);});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  const {default:puppeteer}=await import('./app/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');
  console.log('Focus test launching bundled browser');
  browser=await puppeteer.launch({executablePath:process.argv[2]||path.resolve(__dirname,'../dumble-optimized/Dumble-Portable/resources/chrome-win64/chrome.exe'),headless:false,pipe:true,protocolTimeout:15000});
  console.log('Focus test browser ready');
  const page=await browser.newPage(),other=await browser.newPage(),url='http://127.0.0.1:'+server.address().port;
  await page.goto(url);await page.bringToFront();await other.bringToFront();
  await new Promise(r=>setTimeout(r,200));
  const baseline=await page.evaluate(()=>({hidden:document.hidden,events}));
  assert(baseline.hidden&&baseline.events.visibility>0,'Baseline must detect a real tab switch');
  await page.evaluateOnNewDocument(install);await page.goto(url);await page.bringToFront();
  await page.focus('#a');await page.focus('#b');
  await other.bringToFront();await new Promise(r=>setTimeout(r,200));
  const actual=await page.evaluate(()=>({hidden:document.hidden,visibility:document.visibilityState,focus:document.hasFocus(),events}));
  assert.equal(actual.hidden,false);assert.equal(actual.visibility,'visible');assert.equal(actual.focus,true);
  assert.equal(actual.events.blur,0);assert.equal(actual.events.visibility,0);assert.equal(actual.events.inputBlur,1);
  await page.reload();assert.equal(await page.evaluate(()=>document.hidden),false);
  console.log(JSON.stringify({passed:true,baseline,actual,reload:true}));
 }catch(error){console.error(error);throw error;}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
