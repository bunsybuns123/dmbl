'use strict';
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const report = state => { if (process.connected) process.send({type:'dumble-session',state}); };
const input = readline.createInterface({input:process.stdin});
input.once('line',async raw=>{
  input.close();
  let browser;
  try {
    const url = new URL(raw);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw Error();
    const roots = [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean);
    const executablePath = ['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe']
      .flatMap(file=>roots.map(root=>path.join(root,file))).find(file=>fs.existsSync(file));
    if (!executablePath) throw Error();
    const {default: puppeteer} = await import('puppeteer-core');
    browser = await puppeteer.launch({executablePath,headless:false,pipe:true,defaultViewport:null,
      args:['--start-maximized'],ignoreDefaultArgs:['--disable-extensions','--disable-popup-blocking']});
    browser.on('disconnected',()=>process.exit(0));
    const [page] = await browser.pages();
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
