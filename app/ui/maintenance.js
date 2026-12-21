(()=>{
 const api=window.dumbleMaintenance,$=id=>document.getElementById(id);
 if(!api)return;
 let postponed='',availableVersion='',lastState;
 try{postponed=localStorage.getItem('dumble-postponed-update')||'';}catch{}
 const postpone=version=>{if(!version)return;postponed=version;try{localStorage.setItem('dumble-postponed-update',version);}catch{}$('updateBanner').hidden=true;};
 let versionChecked=false;
 function completed(version,justUpdated){
  if(versionChecked||!/^\d+\.\d+\.\d+$/.test(version||''))return;
  versionChecked=true;
  try{
   const old=localStorage.getItem('dumble-last-version');
   if(!old&&justUpdated){$('updateSuccessText').textContent='Updated to Dumble '+version+'.';$('updateSuccess').hidden=false;setTimeout(()=>$('updateSuccess').hidden=true,12000);}
   if(old&&/^\d+\.\d+\.\d+$/.test(old)){
    const a=version.split('.').map(Number),b=old.split('.').map(Number),i=a.findIndex((v,i)=>v!==b[i]);
    if(i>=0&&a[i]>b[i]){$('updateSuccessText').textContent='Updated to Dumble '+version+'.';$('updateSuccess').hidden=false;setTimeout(()=>$('updateSuccess').hidden=true,12000);}
   }
   localStorage.setItem('dumble-last-version',version);
  }catch{}
 }
 $('dismissUpdateSuccess').onclick=()=>$('updateSuccess').hidden=true;
 window.addEventListener('hashchange',()=>{if(lastState)update(lastState);});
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
  lastState=state;completed(state.currentVersion,state.justUpdated);
  const available=state.status==='available',working=['downloading','verifying','preparing','installing'].includes(state.status);
  availableVersion=available?state.version:'';
  $('currentVersion').textContent=state.currentVersion?'Dumble '+state.currentVersion:'Dumble';
  $('updatesNav').dataset.available=String(available);
  $('updatesNav').setAttribute('aria-label',available?'Updates, version '+state.version+' available':'Updates');
  $('updatesNav').dataset.tip=available?'Update available':'Updates';
  $('releaseNotesVersion').textContent=state.notesVersion?'Version '+state.notesVersion:(state.version?'Version '+state.version:(state.currentVersion?'Version '+state.currentVersion:''));
  renderNotes(state.releaseNotes||'No release notes are available for this version.');
  $('updateStatus').textContent=available?'Version '+state.version+' is available.':state.status==='error'?(state.error||'Update check failed. Try again later.'):({checking:'Checking for updates...',downloading:'Downloading update'+(Number.isFinite(state.percent)?' '+state.percent+'%':'')+'...',verifying:'Verifying update...',preparing:'Preparing update...',installing:'Restarting to update...'})[state.status]||'No update available.';
  $('installUpdate').hidden=!available;
  $('checkUpdates').disabled=['checking','downloading','verifying','preparing','installing'].includes(state.status);
  $('updateBanner').hidden=location.hash==='#updates'||(!working&&(!available||postponed===state.version));
  $('updateBanner').querySelector('.updateActions').hidden=working;
  $('updatePromptDetail').textContent=working?'Dumble will restart when the update is ready.':'A new version is ready when you are.';
  $('updateProgress').hidden=state.status!=='downloading';
  $('updateProgress').value=Number.isFinite(state.percent)?state.percent:0;
  $('updateOffer').textContent=working?$('updateStatus').textContent:available?'Dumble '+state.version+' is available.':'';
 }
 const action=async (fn,target='diagnosticsStatus')=>{try{return await fn();}catch{$(target).textContent='The operation failed. Please try again.';}};
 $('checkUpdates').onclick=()=>action(async()=>update(await api.check()),'updateStatus');
 $('installUpdate').onclick=$('bannerUpdate').onclick=()=>action(async()=>{const result=await api.install();if(result?.postponedVersion)postpone(result.postponedVersion);},'updateStatus');
 $('updateLater').onclick=()=>postpone(availableVersion);
 $('detailedLogs').onchange=()=>action(()=>api.detailed($('detailedLogs').checked));
 $('previewDiagnostics').onclick=()=>action(async()=>{const report=await api.preview();$('diagnosticText').textContent=report.text;$('diagnosticSaveStatus').textContent='';$('diagnosticPreview').showModal();});
 $('closeDiagnostics').onclick=()=>$('diagnosticPreview').close();
 $('saveDiagnostics').onclick=()=>action(async()=>{const result=await api.save();$('diagnosticSaveStatus').textContent=result.canceled?'Save cancelled.':'Diagnostic report saved. You can send this ZIP to support.';});
 api.onUpdate(update);
 action(async()=>{const status=await api.status();update(status.update);$('detailedLogs').checked=status.diagnostics.detailed;});
})();
