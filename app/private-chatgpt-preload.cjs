const {ipcRenderer}=require('electron');
window.addEventListener('DOMContentLoaded',()=>{
  for(const action of ['hide','reload','home'])document.getElementById(action).onclick=()=>ipcRenderer.invoke('dumble-private-chatgpt-control',action);
});
