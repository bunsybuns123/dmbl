(()=>{
 const api=window.dumbleMaintenance,$=id=>document.getElementById(id);
 if(!api)return;
 let postponed='',availableVersion='';
 function renderNotes(text){
  const root=$('releaseNotesText');root.replaceChildren();let list=null;
  for(const raw of text.split(/\r?\n/)){
   const line=raw.trim();if(!line){list=null;continue;}
   const heading=line.match(/^#{1,6}\s+(.+)$/),bullet=line.match(/^(?:[-*+] |\d+\. )(.+)$/);
   let node;
   if(bullet){if(!list){list=document.createElement('ul');root.append(list);}node=document.createElement('li');node.textContent=bullet[1];list.append(node);}
   else{list=null;node=document.createElement(heading?'h3':'p');node.textContent=heading?heading[1]:line;root.append(node);}
  }
 }
 function update(state){
  const available=state.status==='available';
  availableVersion=available?state.version:'';
  $('currentVersion').textContent=state.currentVersion?'Dumble '+state.currentVersion:'Dumble';
  $('updatesNav').dataset.available=String(available);
  $('updatesNav').setAttribute('aria-label',available?'Updates, version '+state.version+' available':'Updates');
  $('updatesNav').dataset.tip=available?'Update available':'Updates';
  $('releaseNotesVersion').textContent=state.notesVersion?'Version '+state.notesVersion:(state.version?'Version '+state.version:(state.currentVersion?'Version '+state.currentVersion:''));
  renderNotes(state.releaseNotes||'No release notes are available for this version.');
  $('updateStatus').textContent=available?'Version '+state.version+' is available.':state.status==='checking'?'Checking for updates…':state.status==='downloading'?'Downloading verified update…':state.status==='installing'?'Restarting to update…':state.status==='error'?(state.error||'Update check failed. Try again later.'):'No update available.';
  $('installUpdate').hidden=!available;
  $('checkUpdates').disabled=['checking','downloading','installing'].includes(state.status);
  $('updateBanner').hidden=!available||postponed===state.version;
  $('updateOffer').textContent=available?'Dumble '+state.version+' is available.':'';
 }
 const action=async (fn,target='diagnosticsStatus')=>{try{return await fn();}catch{$(target).textContent='The operation failed. Please try again.';}};
 $('checkUpdates').onclick=()=>action(async()=>update(await api.check()),'updateStatus');
 $('installUpdate').onclick=$('bannerUpdate').onclick=()=>action(()=>api.install(),'updateStatus');
 $('updateLater').onclick=()=>{postponed=availableVersion;$('updateBanner').hidden=true;};
 $('detailedLogs').onchange=()=>action(()=>api.detailed($('detailedLogs').checked));
 $('previewDiagnostics').onclick=()=>action(async()=>{const report=await api.preview();$('diagnosticText').textContent=report.text;$('diagnosticSaveStatus').textContent='';$('diagnosticPreview').showModal();});
 $('closeDiagnostics').onclick=()=>$('diagnosticPreview').close();
 $('saveDiagnostics').onclick=()=>action(async()=>{const result=await api.save();$('diagnosticSaveStatus').textContent=result.canceled?'Save cancelled.':'Diagnostic report saved. You can send this ZIP to support.';});
 api.onUpdate(update);
 action(async()=>{const status=await api.status();update(status.update);$('detailedLogs').checked=status.diagnostics.detailed;});
})();
