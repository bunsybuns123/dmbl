// Capture exactly one explicitly selected HWND. No display picker, focus change or file output.
function nativeCapture(k=require('koffi')){
 const u=k.load('user32.dll'),g=k.load('gdi32.dll'),dwm=k.load('dwmapi.dll');
 const rect=k.struct({left:'long',top:'long',right:'long',bottom:'long'});
 const foreground=u.func('uintptr_t __stdcall GetForegroundWindow()');
 const owner=u.func('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t hwnd, _Out_ uint32_t *pid)');
 const bounds=u.func('GetWindowRect','int',['uintptr_t',k.out(k.pointer(rect))]);
 const frameBounds=dwm.func('DwmGetWindowAttribute','long',['uintptr_t','uint32_t',k.out(k.pointer(rect)),'uint32_t']);
 const visible=u.func('int __stdcall IsWindowVisible(uintptr_t hwnd)');
 const iconic=u.func('int __stdcall IsIconic(uintptr_t hwnd)');
 const affinity=u.func('int __stdcall GetWindowDisplayAffinity(uintptr_t hwnd, _Out_ uint32_t *value)');
 const sequence=u.func('uint32_t __stdcall GetClipboardSequenceNumber()');
 const available=u.func('int __stdcall IsClipboardFormatAvailable(uint32_t format)');
 const clipboardOwner=u.func('uintptr_t __stdcall GetClipboardOwner()');
 function hasImage(){
  const hwnd=clipboardOwner(),pid=[0];
  // DIB or DIBV5 from our own clipboard owner, never an unrelated competing copy.
  return !!(hwnd && owner(hwnd,pid) && pid[0]===process.pid && (available(8)||available(17)));
 }
 const getDC=u.func('uintptr_t __stdcall GetWindowDC(uintptr_t hwnd)');
 const releaseDC=u.func('int __stdcall ReleaseDC(uintptr_t hwnd, uintptr_t dc)');
 const createDC=g.func('uintptr_t __stdcall CreateCompatibleDC(uintptr_t dc)');
 const deleteDC=g.func('int __stdcall DeleteDC(uintptr_t dc)');
 const dib=g.func('uintptr_t __stdcall CreateDIBSection(uintptr_t dc, const void *info, uint32_t usage, _Out_ void **bits, uintptr_t section, uint32_t offset)');
 const select=g.func('uintptr_t __stdcall SelectObject(uintptr_t dc, uintptr_t object)');
 const deleteObject=g.func('int __stdcall DeleteObject(uintptr_t object)');
 const print=u.func('int __stdcall PrintWindow(uintptr_t hwnd, uintptr_t dc, uint32_t flags)');
 function describe(hwnd=BigInt(foreground())){
  const pid=[0],protection=[0],r={};
  if(!hwnd||!visible(hwnd)||iconic(hwnd)||!owner(hwnd,pid)||!bounds(hwnd,r))throw Error('No visible active window to capture.');
  if(!affinity(hwnd,protection)||protection[0]!==0)throw Error('This window is protected from capture.');
  const width=r.right-r.left,height=r.bottom-r.top;
  if(width<1||height<1||width*height>40000000)throw Error('This window size is not supported.');
  return {hwnd:String(hwnd),pid:pid[0],width,height,bounds:r};
 }
 function capture(target){
  const hwnd=BigInt(target.hwnd),current=describe(hwnd);
  if(current.pid!==target.pid)throw Error('The selected window has closed.');
  const {width,height}=current;
  let dc=0,mem=0,bitmap=0,previous=0;
  try{
   dc=getDC(hwnd);if(!dc)throw Error('Window capture is unavailable.');
   mem=createDC(dc);if(!mem)throw Error('Window capture is unavailable.');
   const info=Buffer.alloc(40);info.writeUInt32LE(40,0);info.writeInt32LE(width,4);info.writeInt32LE(-height,8);info.writeUInt16LE(1,12);info.writeUInt16LE(32,14);
   const bits=[null];bitmap=dib(dc,info,0,bits,0,0);
   if(!bitmap||!bits[0])throw Error('Window capture is unavailable.');
   previous=select(mem,bitmap);
   if(!print(hwnd,mem,2))throw Error('This window could not be captured.');
   const after=describe(hwnd);
   if(after.pid!==target.pid||after.width!==width||after.height!==height)throw Error('The window changed during capture. Try again.');
   const pixels=Buffer.from(k.decode(bits[0],'uint8_t',width*height*4));
   // GDI provides BGRA pixels but does not populate alpha.
   for(let i=3;i<pixels.length;i+=4)pixels[i]=255;
   const frame={};
   if(frameBounds(hwnd,9,frame,k.sizeof(rect))===0){
    const x=frame.left-current.bounds.left,y=frame.top-current.bounds.top,w=frame.right-frame.left,h=frame.bottom-frame.top;
    if(x>=0&&y>=0&&w>0&&h>0&&x+w<=width&&y+h<=height){
     const cropped=Buffer.alloc(w*h*4);
     for(let row=0;row<h;row++)pixels.copy(cropped,row*w*4,((y+row)*width+x)*4,((y+row)*width+x+w)*4);
     return {width:w,height:h,pixels:cropped};
    }
   }
   return {width,height,pixels};
  }finally{
   if(previous&&mem)select(mem,previous);
   if(bitmap)deleteObject(bitmap);if(mem)deleteDC(mem);if(dc)releaseDC(hwnd,dc);
  }
 }
 return {describe,capture,sequence,hasImage};
}
module.exports={nativeCapture};
