// Real Windows executable replacement, restart and failed-readiness rollback.
// Only a temporary helper copy uses a shorter readiness timeout and a test key.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
if(process.platform!=='win32')throw Error('Windows is required');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'dumble-update-e2e-'));
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const compiler=path.join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
function compile(name,body){const source=path.join(root,name+'.cs'),exe=path.join(root,name+'.exe');fs.writeFileSync(source,'using System; using System.IO; using System.Diagnostics; class TestApp {static void Main(string[] args){'+body+'}}');const result=spawnSync(compiler,['/nologo','/target:winexe','/out:'+exe,source],{encoding:'utf8',windowsHide:true});assert.equal(result.status,0,result.stdout+result.stderr);return exe;}
(async()=>{
 try{
  const old=compile('old','File.WriteAllText(args[0], "old:"+Environment.GetEnvironmentVariable("DUMBLE_UPDATE_FAILED"));');
  const good=compile('good','File.WriteAllText(args[0], "new"); File.WriteAllText(Environment.GetEnvironmentVariable("DUMBLE_UPDATE_ACK"), "ready");');
  const bad=compile('bad','File.WriteAllText(Environment.GetEnvironmentVariable("DUMBLE_UPDATE_PID_FILE"), Process.GetCurrentProcess().Id.ToString()); System.Threading.Thread.Sleep(30000);');
  const helper=fs.readFileSync(path.join(__dirname,'../app/update-helper.cjs'),'utf8');
  assert(helper.includes('i<240&&!fs.existsSync(ack)'));
  fs.writeFileSync(path.join(root,'update-helper.cjs'),helper.replace('i<240&&!fs.existsSync(ack)','i<20&&!fs.existsSync(ack)'));
  fs.copyFileSync(path.join(__dirname,'../app/update-verification.cjs'),path.join(root,'update-verification.cjs'));
  const pair=crypto.generateKeyPairSync('ed25519');fs.writeFileSync(path.join(root,'update-public-key.cjs'),'module.exports='+JSON.stringify(pair.publicKey.export({type:'spki',format:'pem'}))+';');
  const report={platform:process.platform,checks:{},shortenedReadinessSeconds:10};
  for(const [name,source] of [['success',good],['rollback',bad]]){
   const dir=path.join(root,name);fs.mkdirSync(dir);const target=path.join(dir,'Dumble.exe'),staged=path.join(dir,'new.exe'),marker=path.join(dir,'launch.txt');
   fs.copyFileSync(old,target);fs.copyFileSync(source,staged);
   const m={schema:1,platform:'win32-x64',version:'2.8.0',size:fs.statSync(staged).size,sha256:hash(staged),url:'https://github.com/bunsybuns123/dmbl/releases/download/v2.8.0/Dumble.exe'};
   const bytes=Buffer.from(JSON.stringify(m)),parent=spawnSync(process.execPath,['-e','process.exit(0)'],{windowsHide:true});assert.equal(parent.status,0);
   const config=staged+'.json';fs.writeFileSync(config,JSON.stringify({target,staged,currentVersion:'2.7.0',parentPid:parent.pid,args:[marker],envelope:{payload:bytes.toString('base64'),signature:crypto.sign(null,bytes,pair.privateKey).toString('base64')}}));
   const result=spawnSync(process.execPath,[path.join(root,'update-helper.cjs'),config],{timeout:45000,encoding:'utf8',windowsHide:true});
   assert.equal(result.status,name==='success'?0:1,JSON.stringify({error:result.error?.message,stdout:result.stdout,stderr:result.stderr}));
   for(let i=0;i<50&&!fs.existsSync(marker);i++)await pause(100);
   assert.equal(fs.readFileSync(marker,'utf8'),name==='success'?'new':'old:1');
   assert.equal(hash(target),hash(name==='success'?good:old));
   assert.equal(fs.existsSync(config),false);assert.equal(fs.existsSync(staged+'.previous'),false);
   report.checks[name]=true;
  }
  console.log(JSON.stringify(report));
 }finally{
  // root is a newly-created directory directly inside the OS temporary directory.
  assert.equal(path.dirname(root),path.resolve(os.tmpdir()));
  for(let i=0;i<20;i++){try{fs.rmSync(root,{recursive:true,force:true});break;}catch(error){if(i===19)throw error;await pause(250);}}
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
