// Private key stays outside the repository. Back it up securely before publishing.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const keyFile=process.env.DUMBLE_SIGNING_KEY||path.join(process.env.LOCALAPPDATA,'DumbleSigning','release-private.pem');
const publicFile=path.resolve(__dirname,'../app/update-public-key.cjs');
if(process.argv[2]==='--init'){
 if(fs.existsSync(keyFile)||fs.existsSync(publicFile))throw Error('Signing key already provisioned');
 const pair=crypto.generateKeyPairSync('ed25519');fs.mkdirSync(path.dirname(keyFile),{recursive:true});
 fs.writeFileSync(keyFile,pair.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600});
 if(process.platform==='win32'){
  const {execFileSync}=require('node:child_process');
  const sid=execFileSync('powershell.exe',['-NoProfile','-Command','[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value'],{encoding:'utf8',windowsHide:true}).trim();
  execFileSync('icacls.exe',[keyFile,'/inheritance:r','/grant:r',`*${sid}:(F)`],{stdio:'ignore',windowsHide:true});
 }
 fs.writeFileSync(publicFile,'module.exports='+JSON.stringify(pair.publicKey.export({type:'spki',format:'pem'}))+';\n',{flag:'wx'});
 console.log('Signing key provisioned outside repository. Keep a secure backup.');
}else{
 const [exe,releaseVersion,output]=process.argv.slice(2);if(!exe||!output)throw Error('Usage: node tools/sign-release.cjs exe version output.json');
 const bytes=fs.readFileSync(exe),manifest={schema:1,platform:'win32-x64',version:releaseVersion,size:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),url:`https://github.com/bunsybuns123/dmbl/releases/download/v${releaseVersion}/Dumble.exe`};
 const payload=Buffer.from(JSON.stringify(manifest));
 const signature=crypto.sign(null,payload,fs.readFileSync(keyFile));
 if(!crypto.verify(null,payload,require(publicFile),signature))throw Error('Signing key does not match app public key');
 fs.writeFileSync(output,JSON.stringify({payload:payload.toString('base64'),signature:signature.toString('base64')},null,2));
 console.log('Signed update metadata written.');
}
