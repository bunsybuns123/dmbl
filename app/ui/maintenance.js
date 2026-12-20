(()=>{
 const api=window.dumbleMaintenance,$=id=>document.getElementById(id);
 if(!api)return;
 let postponed='';
 function update(state){
  const available=state.status==='available';
  $('updateStatus').textContent=available?'Version '+state.version+' is available.':state.status==='checking'?'Checking for updates…':state.status==='downloading'?'Downloading verified update…':state.status==='installing'?'Restarting to update…':state.status==='error'?(state.error||'Update check failed. Try again later.'):'No update available.';
  $('installUpdate').hidden=!available;
  $('checkUpdates').disabled=['checking','downloading','installing'].includes(state.status);
  $('updateBanner').hidden=!available||postponed===state.version;
  $('updateOffer').textContent=available?'Dumble '+state.version+' is available.':'';
 }
 const action=async fn=>{try{return await fn();}catch{$('diagnosticsStatus').textContent='The operation failed. Please try again.';}};
 $('checkUpdates').onclick=()=>action(async()=>update(await api.check()));
 $('installUpdate').onclick=$('bannerUpdate').onclick=()=>action(()=>api.install());
 $('updateLater').onclick=()=>{postponed=$('updateOffer').textContent.split(' ')[1];$('updateBanner').hidden=true;};
 $('detailedLogs').onchange=()=>action(()=>api.detailed($('detailedLogs').checked));
 $('previewDiagnostics').onclick=()=>action(async()=>{const report=await api.preview();$('diagnosticText').textContent=report.text;$('diagnosticSaveStatus').textContent='';$('diagnosticPreview').showModal();});
 $('closeDiagnostics').onclick=()=>$('diagnosticPreview').close();
 $('saveDiagnostics').onclick=()=>action(async()=>{const result=await api.save();$('diagnosticSaveStatus').textContent=result.canceled?'Save cancelled.':'Diagnostic report saved. You can send this ZIP to support.';});
 api.onUpdate(update);
 action(async()=>{const status=await api.status();update(status.update);$('detailedLogs').checked=status.diagnostics.detailed;});
})();
