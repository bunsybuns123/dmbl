const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('dumbleWindow',{
 state:()=>ipcRenderer.invoke('dumble-window','state'),
 minimize:()=>ipcRenderer.invoke('dumble-window','minimize'),
 maximize:()=>ipcRenderer.invoke('dumble-window','maximize'),
 close:()=>ipcRenderer.invoke('dumble-window','close'),
 onState:callback=>{const listener=(_event,state)=>callback(state);ipcRenderer.on('dumble-window-state',listener);return ()=>ipcRenderer.removeListener('dumble-window-state',listener);}
});
contextBridge.exposeInMainWorld('dumbleMaintenance',{
 status:()=>ipcRenderer.invoke('dumble-maintenance','status'),
 check:()=>ipcRenderer.invoke('dumble-maintenance','check'),
 install:()=>ipcRenderer.invoke('dumble-maintenance','install'),
 cancel:()=>ipcRenderer.invoke('dumble-maintenance','cancel'),
 preview:()=>ipcRenderer.invoke('dumble-maintenance','preview'),
 save:()=>ipcRenderer.invoke('dumble-maintenance','save'),
 detailed:value=>ipcRenderer.invoke('dumble-maintenance','detailed',value===true),
 onUpdate:callback=>{const listener=(_event,state)=>callback(state);ipcRenderer.on('dumble-update',listener);return ()=>ipcRenderer.removeListener('dumble-update',listener);}
});
contextBridge.exposeInMainWorld('dumbleScreenshot',{status:()=>ipcRenderer.invoke('dumble-screenshot-status')});
contextBridge.exposeInMainWorld('dumbleSessions',{
 start:url=>ipcRenderer.invoke('dumble-start-session',url),
 onStatus:callback=>{
  const listener=(_event,phase)=>{if(phase==='starting'||phase==='loading')callback(phase);};
  ipcRenderer.on('dumble-session-status',listener);
  return ()=>ipcRenderer.removeListener('dumble-session-status',listener);
 }
});
