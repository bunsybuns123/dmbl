const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('dumbleScreenshot',{status:()=>ipcRenderer.invoke('dumble-screenshot-status')});
contextBridge.exposeInMainWorld('dumbleSessions',{
 start:url=>ipcRenderer.invoke('dumble-start-session',url),
 onStatus:callback=>{
  const listener=(_event,phase)=>{if(phase==='starting'||phase==='loading')callback(phase);};
  ipcRenderer.on('dumble-session-status',listener);
  return ()=>ipcRenderer.removeListener('dumble-session-status',listener);
 }
});
