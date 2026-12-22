// This process has no window and exits after one requested capture.
try{
 const target={hwnd:process.argv[2],pid:Number(process.argv[3])};
 const result=require('./screenshot-native.cjs').nativeCapture().capture(target);
 process.send({ok:true,...result},()=>process.disconnect());
}catch(error){process.send({ok:false,error:error.message},()=>process.disconnect());}
