const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const {verify,newer}=require('../app/update-verification.cjs');
const pair=crypto.generateKeyPairSync('ed25519'),key=pair.publicKey;
const manifest={schema:1,platform:'win32-x64',version:'2.8.0',size:10,sha256:'a'.repeat(64),url:'https://github.com/bunsybuns123/dmbl/releases/download/v2.8.0/Dumble.exe'};
const sign=m=>{const b=Buffer.from(JSON.stringify(m));return {payload:b.toString('base64'),signature:crypto.sign(null,b,pair.privateKey).toString('base64')};};
assert.equal(verify(sign(manifest),key,'2.7.0').version,'2.8.0');
assert.throws(()=>verify({...sign(manifest),payload:Buffer.from('{}').toString('base64')},key,'2.7.0'));
assert.throws(()=>verify(sign(manifest),crypto.generateKeyPairSync('ed25519').publicKey,'2.7.0'));
assert.throws(()=>verify(sign({...manifest,url:'https://example.com/a.exe'}),key,'2.7.0'));
assert.throws(()=>verify(sign(manifest),key,'2.8.0'));
assert.throws(()=>verify(sign({...manifest,size:-1}),key,'2.7.0'));
assert.throws(()=>verify(sign({...manifest,platform:'linux'}),key,'2.7.0'));
assert.throws(()=>newer('2.8.0-beta','2.7.0'));assert.equal(newer('2.10.0','2.9.9'),true);
(async()=>{
 const original=global.fetch;let calls=0;
 const {createUpdater}=require('../app/updater.cjs');
 const u=createUpdater({currentVersion:'2.7.0'});
 try{
  assert.equal(u.state().currentVersion,'2.7.0');
  global.fetch=async()=>{calls++;return new Response(JSON.stringify({draft:false,prerelease:false,tag_name:'v2.7.0',body:'Current release\u0000\u202e notes'}));};
  await u.check();assert.equal(u.state().status,'idle');assert.equal(calls,1);
  assert.equal(u.state().releaseNotes,'Current release notes');assert.equal(u.state().notesVersion,'2.7.0');
  global.fetch=async()=>new Response(JSON.stringify({draft:false,prerelease:false,tag_name:'v2.8.0',assets:[]}));
  await u.check();assert.equal(u.state().status,'error');
  assert.equal(u.state().currentVersion,'2.7.0');
  await u.install();assert.equal(u.state().status,'error'); // No verified offer means no download.
  global.fetch=async()=>new Response(JSON.stringify({draft:false,prerelease:true,tag_name:'v2.8.0'}));
  await u.check();assert.equal(u.state().status,'error');
 }finally{global.fetch=original;u.dispose();}
 // Exercise real verification with a test-only trust key, without changing production trust.
 const vm=require('node:vm'),path=require('node:path'),module={exports:{}};let scheduledCheck;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/updater.cjs'),'utf8'),{module,exports:module.exports,require:name=>name==='./update-public-key.cjs'?key:name.startsWith('./')?require(path.join(__dirname,'../app',name)):require(name),fetch:(...args)=>global.fetch(...args),Buffer,AbortSignal,setTimeout,clearTimeout,setInterval:(callback,ms)=>{scheduledCheck=callback;return setInterval(callback,ms);},clearInterval,process});
 const test=module.exports.createUpdater({currentVersion:'2.7.0'});
 try{
  global.fetch=async url=>new Response(JSON.stringify(url.includes('api.github.com')?{draft:false,prerelease:false,tag_name:'v2.8.0',body:'<script>display as text</script>\n'+ 'x'.repeat(21000),assets:[{name:'update.json',browser_download_url:'https://github.com/bunsybuns123/dmbl/releases/download/v2.8.0/update.json'}]}:sign(manifest)));
  await test.check();assert.equal(test.state().status,'available');assert.equal(test.state().currentVersion,'2.7.0');assert.equal(test.state().version,'2.8.0');assert.equal(test.state().notesVersion,'2.8.0');assert.equal(test.state().releaseNotes.length,20000);
  test.start();await new Promise(setImmediate);assert.equal(test.state().status,'available');
  let failedChecks=0;global.fetch=async()=>{failedChecks++;throw Error('Offline');};
  await test.check();assert.equal(test.state().failedStage,'checking');assert.equal(test.state().retryable,false);
  scheduledCheck();await new Promise(setImmediate);assert.equal(failedChecks,1); // Automatic checks retain the visible error until an explicit retry.
  await test.install();assert.equal(test.state().status,'error'); // Failed checks must not retain an old offer.
  global.fetch=async()=>new Response(JSON.stringify({draft:false,prerelease:false,tag_name:'v2.6.0',body:'Older release'}));
  await test.check();assert.equal(test.state().releaseNotes,'');assert.equal(test.state().notesVersion,null);
 }finally{global.fetch=original;test.dispose();}
 console.log('PASS signed metadata, tampering, foreign key/source, version rollback, platform/size bounds, stable checks and missing-signature refusal');
})().catch(e=>{console.error(e);process.exitCode=1;});
