const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createDiagnostics}=require('../app/diagnostics.cjs');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'dumble-diagnostics-test-'));
let now=Date.now();
const logs=createDiagnostics({directory,appVersion:'2.6.5',now:()=>now,maxBytes:3000});
try{
 const secret='SECRET_USER_CONTENT';
 const error=new Error(secret);error.code='ENOENT';error.stack=`Error: ${secret}\n at method (C:\\Users\\${secret}\\main.cjs:12:8)\n at https://private.example/path:1:2`;
 logs.record('browser','failure',{error,url:'https://private.example',cookies:secret,conversation:secret,username:secret,version:'https://private.example'});
 assert.equal(logs.record('browser','state',{level:'debug',durationMs:10}),false);
 assert.equal(logs.record(secret,'failure',{}),false);
 let report=logs.preview();assert(!report.text.includes(secret));assert(!report.text.includes('private.example'));assert(report.text.includes('main.cjs:12:8'));assert(report.text.includes('ENOENT'));
 logs.record('updater','failure',{stage:'preparing'});assert(logs.preview().text.includes('"stage":"preparing"'));
 logs.record('updater','failure',{stage:secret});assert(!logs.preview().text.includes(secret));
 logs.setDetailed(true);assert(logs.record('browser','state',{level:'debug',durationMs:10}));
 report=logs.preview();logs.record('app','stop');
 const zipPath=path.join(directory,'report.zip');logs.exportZip(zipPath,report);
 const archive=fs.readFileSync(zipPath);assert.equal(archive.readUInt32LE(),0x04034b50);assert(!archive.includes(Buffer.from('"event":"stop"')),'Export must reuse preview snapshot');
 assert(!archive.includes(Buffer.from(secret)));
 logs.preview();logs.exportZip(zipPath,report);assert.deepEqual(fs.readFileSync(zipPath),archive,'Repeated export of the same report is immutable');
 assert.throws(()=>logs.exportZip(zipPath,{}),/Preview/);
 // Malformed or injected log fields must also be stripped during export.
 const logfile=fs.readdirSync(directory).find(name=>name.endsWith('.jsonl'));
 fs.appendFileSync(path.join(directory,logfile),JSON.stringify({time:new Date(now).toISOString(),level:'info',component:'app',event:'start',url:secret,stack:['C:/Users/SECRET_USER_CONTENT/file.cjs:1:2']})+'\n');
 assert(!logs.preview().text.includes(secret));
 for(let i=0;i<100;i++)logs.record('app','state',{attempt:i});
 let total=fs.readdirSync(directory).filter(name=>name.endsWith('.jsonl')).reduce((n,name)=>n+fs.statSync(path.join(directory,name)).size,0);assert(total<=3000);
 now+=8*86400000;assert.equal(logs.preview().files.length,1);
 logs.close();const restarted=createDiagnostics({directory,appVersion:'2.6.5'});assert.equal(restarted.status().detailed,false);restarted.close();
 console.log('PASS diagnostics privacy, rotation, expiry, debug reset and exact preview ZIP');
 console.log(zipPath);
}finally{logs.close();}
