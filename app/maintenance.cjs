const path=require('node:path');
function attachMaintenance({app,home,ipcMain,dialog}){
 const diagnostics=require('./diagnostics.cjs').createDiagnostics({directory:path.join(app.getPath('userData'),'diagnostics'),appVersion:app.getVersion(),versions:process.versions});
 let snapshot,consenting=false,lastUpdateStatus,closing=false;
 const record=(component,event,fields={})=>{try{diagnostics.record(component,event,fields);}catch{}};
 const updater=require('./updater.cjs').createUpdater({currentVersion:app.getVersion(),quit:()=>app.quit(),log:()=>{},onState:state=>{if(lastUpdateStatus!==state.status){lastUpdateStatus=state.status;record('updater',({checking:'check',available:'available',downloading:'download',installing:'install',error:'failure',cancelled:'cancel',idle:'ready'})[state.status]||'state',{targetVersion:state.version,stage:state.failedStage||state.status,level:state.status==='error'?'error':'info'});}if(!home.isDestroyed())home.webContents.send('dumble-update',state);}});
 record('app','start');
 app.getGPUInfo?.('basic').then(info=>{const gpu=info.gpuDevice?.[0]||{};diagnostics.updateSystem({gpuVendorId:gpu.vendorId,gpuDeviceId:gpu.deviceId,graphicsDriver:info.auxAttributes?.driverVersion});}).catch(()=>{});
 ipcMain.handle('dumble-maintenance',async(event,action,value)=>{
  if(event.sender!==home.webContents||event.senderFrame!==home.webContents.mainFrame)throw Error('Invalid sender');
  switch(action){
   case 'status':return {update:updater.state(),diagnostics:diagnostics.status()};
   case 'check':await updater.check();return updater.state();
   case 'install':{
    const state=updater.state();
    if(consenting||!(state.status==='available'||(['error','cancelled'].includes(state.status)&&state.retryable)))return;
    consenting=true;
    try{
     const answer=await dialog.showMessageBox(home,{type:'question',title:'Update Dumble',message:'Download the update and restart Dumble?',detail:'Finish your current session first. Local settings and sign-in data will be preserved.',buttons:['Later','Update and restart'],defaultId:0,cancelId:0});
     if(answer.response===1)await updater.install();
     else return {postponedVersion:updater.state().version};
    }finally{consenting=false;}
    return;
   }
   case 'cancel':await updater.cancel();return updater.state();
   case 'detailed':diagnostics.setDetailed(value===true);return diagnostics.status();
   case 'preview':snapshot=diagnostics.preview();return {text:snapshot.text,bytes:snapshot.bytes};
   case 'save':{
    if(!snapshot)throw Error('Preview the report first');
    const report=snapshot;
    const result=await dialog.showSaveDialog(home,{title:'Save diagnostic report',defaultPath:'Dumble-diagnostics.zip',filters:[{name:'ZIP archive',extensions:['zip']}]});
    if(result.canceled||!result.filePath)return {canceled:true};
    await diagnostics.exportZip(result.filePath,report);return {canceled:false};
   }
   default:throw Error('Unknown action');
  }
 });
 home.webContents.once('did-finish-load',()=>{
  updater.markReady();updater.start();
  if(process.env.DUMBLE_UPDATE_FAILED==='1'){
   delete process.env.DUMBLE_UPDATE_FAILED;record('updater','failure');
   dialog.showMessageBox(home,{type:'warning',message:'The update could not start. Dumble restored your previous version.',buttons:['OK']}).catch(()=>{});
  }
 });
 home.on('close',event=>{
  const state=updater.state();
  if(!state.canCancel&&state.status!=='cancelling')return;
  event.preventDefault();if(closing)return;closing=true;
  updater.cancel().finally(()=>{closing=false;if(!home.isDestroyed())home.close();});
 });
 home.on('closed',()=>{ipcMain.removeHandler('dumble-maintenance');updater.dispose();diagnostics.close();});
 return {record,isInstalling:()=>['verifying','preparing','installing','cancelling'].includes(updater.state().status)};
}
module.exports={attachMaintenance};
