// Preserve the fullscreen application's shell behavior while its private overlay is active.
// ITaskbarList2 marks only our HWND; it never changes the user's taskbar preferences.
function createPresentation(k) {
 const u=k.load('user32.dll'),ole=k.load('ole32.dll');
 const rect=k.struct({left:'long',top:'long',right:'long',bottom:'long'});
 const monitorInfo=k.struct({cbSize:'uint32_t',monitor:rect,work:rect,flags:'uint32_t'});
 const foreground=u.func('uintptr_t __stdcall GetForegroundWindow()');
 const setForeground=u.func('int __stdcall SetForegroundWindow(uintptr_t hwnd)');
 const send=u.func('intptr_t __stdcall SendMessageTimeoutW(uintptr_t hwnd, uint32_t message, uintptr_t wparam, intptr_t lparam, uint32_t flags, uint32_t timeout, _Out_ uintptr_t *result)');
 const isWindow=u.func('int __stdcall IsWindow(uintptr_t hwnd)');
 const visible=u.func('int __stdcall IsWindowVisible(uintptr_t hwnd)');
 const getRect=u.func('GetWindowRect','int',['uintptr_t',k.out(k.pointer(rect))]);
 const monitor=u.func('uintptr_t __stdcall MonitorFromWindow(uintptr_t hwnd, uint32_t flags)');
 const getMonitor=u.func('GetMonitorInfoW','int',['uintptr_t',k.inout(k.pointer(monitorInfo))]);
 const create=ole.func('int __stdcall CoCreateInstance(const void *clsid, void *outer, uint32_t context, const void *iid, _Out_ void **object)');
 const initType=k.proto('int __stdcall TaskbarInit(void *self)');
 const markType=k.proto('int __stdcall TaskbarMark(void *self, uintptr_t hwnd, int fullscreen)');
 const releaseType=k.proto('uint32_t __stdcall TaskbarRelease(void *self)');
 // GUID fields use Windows' mixed-endian binary representation.
 const clsid=Buffer.from('44f3fd566dfdd011958a006097c9a090','hex');
 const iid=Buffer.from('95492d603ab19b42a66e1935e44f4317','hex');
 let com,vtable,target=0n,fullscreen=false;
 const hwnd=w=>w.getNativeWindowHandle().readBigUInt64LE();
 function mark(w,value){
  if(!com){
   const out=[null],hr=create(clsid,null,1,iid,out);
   if(hr<0||!out[0])throw Error('Fullscreen window integration unavailable');
   com=out[0];vtable=k.decode(k.decode(com,'void *'),'void *',9);
   if(k.call(vtable[3],initType,com)<0)throw Error('Fullscreen window integration could not initialize');
  }
  if(k.call(vtable[8],markType,com,hwnd(w),value?1:0)<0)throw Error('Fullscreen window integration failed');
 }
 function remember(w){
  const current=BigInt(foreground());if(w && current===hwnd(w))return;
  target=current;fullscreen=false;
  if(!current||!isWindow(current)||!visible(current))return;
  const r={},m={cbSize:k.sizeof(monitorInfo)};
  if(getRect(current,r)&&getMonitor(monitor(current,2),m)){
   const b=m.monitor;
   fullscreen=r.left<=b.left&&r.top<=b.top&&r.right>=b.right&&r.bottom>=b.bottom;
  }
 }
 function show(w){mark(w,fullscreen);w.show();w.focus();}
 function hide(w){
  if(!w||w.isDestroyed())return;
  // Cross-process foreground activation is asynchronous. Let the target process
  // its activation before hiding; otherwise Explorer can raise the taskbar briefly.
  // The bounded WM_NULL handshake never attaches input queues or changes shell settings.
  if(BigInt(foreground())===hwnd(w)&&target&&isWindow(target)&&visible(target)){
   setForeground(target);send(target,0,0,0,2,200,[0]);
  }
  w.hide();if(com)mark(w,false);
 }
 function dispose(){if(com){k.call(vtable[2],releaseType,com);com=null;}}
 return {remember,show,hide,dispose};
}
module.exports={createPresentation};
