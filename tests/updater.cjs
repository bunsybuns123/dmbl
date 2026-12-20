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
  global.fetch=async()=>{calls++;return new Response(JSON.stringify({draft:false,prerelease:false,tag_name:'v2.7.0'}));};
  await u.check();assert.equal(u.state().status,'idle');assert.equal(calls,1);
  global.fetch=async()=>new Response(JSON.stringify({draft:false,prerelease:false,tag_name:'v2.8.0',assets:[]}));
  await u.check();assert.equal(u.state().status,'error');
  await u.install();assert.equal(u.state().status,'error'); // No verified offer means no download.
  global.fetch=async()=>new Response(JSON.stringify({draft:false,prerelease:true,tag_name:'v2.8.0'}));
  await u.check();assert.equal(u.state().status,'error');
 }finally{global.fetch=original;u.dispose();}
 console.log('PASS signed metadata, tampering, foreign key/source, version rollback, platform/size bounds, stable checks and missing-signature refusal');
})().catch(e=>{console.error(e);process.exitCode=1;});
