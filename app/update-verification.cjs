const crypto=require('node:crypto');
function version(value){if(!/^\d+\.\d+\.\d+$/.test(value))throw Error('Invalid release version');return value.split('.').map(Number);}
function newer(a,b){const x=version(a),y=version(b);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i];}return false;}
function verify(envelope,key,current){
 if(!envelope||typeof envelope.payload!=='string'||typeof envelope.signature!=='string')throw Error('Unsigned update');
 const bytes=Buffer.from(envelope.payload,'base64');
 if(!crypto.verify(null,bytes,key,Buffer.from(envelope.signature,'base64')))throw Error('Update signature invalid');
 const m=JSON.parse(bytes.toString('utf8'));
 if(m.schema!==1||m.platform!=='win32-x64'||!newer(m.version,current)||!Number.isSafeInteger(m.size)||m.size<1||m.size>1024*1024*1024||!/^[a-f0-9]{64}$/.test(m.sha256))throw Error('Invalid update metadata');
 if(m.url!==`https://github.com/bunsybuns123/dmbl/releases/download/v${m.version}/Dumble.exe`)throw Error('Unexpected update source');
 return m;
}
module.exports={verify,newer};
