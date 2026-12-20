'use strict';
const readline = require('node:readline');
const report = state => { if (process.connected) process.send({type:'dumble-session',state}); };
const input = readline.createInterface({input:process.stdin});
input.once('line',async raw=>{
  input.close();
  let browser;
  try {
    const url = new URL(raw);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw Error();
    const executablePath = process.argv[2];
    if (!executablePath) throw Error();
    const {default: puppeteer} = await import('puppeteer-core');
    browser = await puppeteer.launch({executablePath,headless:false,pipe:true,defaultViewport:null,
      args:['--start-maximized'],ignoreDefaultArgs:['--disable-extensions','--disable-popup-blocking']});
    browser.on('disconnected',()=>process.exit(0));
    const [page] = await browser.pages();
    await page.evaluateOnNewDocument(require('./focus-compat.cjs'));
    report('loading');
    await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000});
    report('ready');
  } catch {
    report('error');
    await browser?.close().catch(()=>{});
    process.exitCode=1;
    if(process.connected) process.disconnect();
  }
});
