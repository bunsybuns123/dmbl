(()=>{
 const api=window.dumbleMaintenance,$=id=>document.getElementById(id);
 if(!api)return;
 let postponed='',availableVersion='',lastState,dismissedError=null,updateActionPending=false,cancelPending=false,lastNotes;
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
  if(text===lastNotes)return;lastNotes=text;
  const root=$('releaseNotesText');root.replaceChildren();let list=null;
  for(const raw of text.split(/\r?\n/)){
   const line=raw.trim();if(!line){list=null;continue;}
   const heading=line.match(/^#{1,6}\s+(.+)$/),bullet=line.match(/^(?:[-*+] |\d+\. )(.+)$/);
   let node;
   if(bullet){if(!list){list=document.createElement('ul');root.append(list);}node=document.createElement('li');node.textContent=bullet[1];list.append(node);}
   else{list=null;node=document.createElement(heading?'h3':'p');node.textContent=heading?heading[1]:line;root.append(node);}
  }
 }
 const stages=['downloading','verifying','preparing','installing'];
 const formatBytes=value=>{
  if(!Number.isFinite(value)||value<0)return '';
  if(value<1024)return Math.round(value)+' B';
  const unit=Math.min(Math.floor(Math.log(value)/Math.log(1024)),3);
  return (value/1024**unit).toFixed(1)+' '+['B','KB','MB','GB'][unit];
 };
 const formatEta=seconds=>seconds<60?'Less than a minute remaining':seconds<3600?'About '+Math.ceil(seconds/60)+' min remaining':'About '+Math.ceil(seconds/3600)+' hr remaining';
 function update(state){
  lastState=state;completed(state.currentVersion,state.justUpdated);
  const available=state.status==='available',working=stages.includes(state.status)||state.status==='cancelling',failed=state.status==='error',cancelled=state.status==='cancelled',downloading=state.status==='downloading';
  const percent=Number.isFinite(state.percent)?Math.max(0,Math.min(100,state.percent)):null;
  availableVersion=available?state.version:'';
  $('currentVersion').textContent=state.currentVersion?'Dumble '+state.currentVersion:'Dumble';
  const pendingRelease=available||!!(state.retryable&&state.version);
  $('updatesNav').dataset.available=String(pendingRelease);
  $('updatesNav').setAttribute('aria-label',pendingRelease?'Updates, version '+state.version+' available':'Updates');
  $('updatesNav').dataset.tip=pendingRelease?'Update available':'Updates';
  $('releaseNotesVersion').textContent=state.notesVersion?'Version '+state.notesVersion:(state.version?'Version '+state.version:(state.currentVersion?'Version '+state.currentVersion:''));
  renderNotes(state.releaseNotes||'No release notes are available for this version.');
  $('updateStatus').textContent=available?'Version '+state.version+' is available.':failed?(state.error||'The update could not be completed.'):({checking:'Checking for updates...',downloading:'Downloading update'+(percent!==null?' '+Math.floor(percent)+'%':'')+'...',verifying:'Verifying update...',preparing:'Preparing update...',installing:'Restarting to update...',cancelling:'Cancelling update...',cancelled:'Update cancelled. Your current version is unchanged.'})[state.status]||'No update available.';
  $('installUpdate').hidden=!available;
  $('installUpdate').disabled=updateActionPending;
  $('bannerUpdate').disabled=updateActionPending;
  $('checkUpdates').disabled=state.status==='checking'||working||updateActionPending;
  const sessionLocked=['verifying','preparing','installing','cancelling'].includes(state.status);
  $('startSession').dataset.updateLocked=String(sessionLocked);
  $('startSession').disabled=$('startSession').dataset.loading==='true'||sessionLocked;
  $('updateBanner').hidden=location.hash==='#updates'||(!working&&!(failed&&dismissedError!==state)&&(!available||postponed===state.version));
  $('updateBanner').querySelector('.updateActions').hidden=working||failed;
  $('openUpdateProgress').hidden=!working&&!failed;
  $('updatePromptDetail').textContent=failed?'Review the details or save a diagnostic report.':working?'Follow the progress in Updates. Dumble will restart when ready.':'A new version is ready when you are.';
  $('updateOffer').textContent=failed?'The update needs your attention.':working?$('updateStatus').textContent:available?'Dumble '+state.version+' is available.':'';
  $('updateWork').hidden=!working&&!failed&&!cancelled;
  $('updateWork').dataset.error=String(failed);
  $('updateStage').textContent=failed?(state.failedStage==='checking'?'Could not check for updates':'Update could not be completed'):cancelled?'Update cancelled':({downloading:'Downloading update',verifying:'Verifying download',preparing:'Preparing update',installing:'Restarting Dumble',cancelling:'Cancelling update'})[state.status]||'';
  $('updateStageDetail').textContent=failed?(state.error||'Please try again. If the problem continues, save a diagnostic report.'):cancelled?'Your current version is unchanged. You can try again when ready.':({downloading:'Downloading'+(state.version?' Dumble '+state.version:' the latest version')+'.',verifying:'Checking the downloaded file before installation.',preparing:'Unpacking the update and preparing to restart.',installing:'Dumble will close briefly and reopen after the update.',cancelling:'Stopping the update and removing temporary files.'})[state.status]||'';
  const stageIndex=stages.indexOf(failed?state.failedStage:state.status);
  $('updateStages').hidden=cancelled||state.status==='cancelling'||stageIndex<0;
  for(const item of $('updateStages').children){
   const index=stages.indexOf(item.dataset.stage);
   item.dataset.complete=String(index<stageIndex);
   if(index===stageIndex)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
  }
  $('updateProgress').hidden=!downloading;
  if(percent!==null)$('updateProgress').value=percent;else $('updateProgress').removeAttribute('value');
  $('updatePercent').hidden=!downloading||percent===null;
  $('updatePercent').textContent=percent===null?'':Math.floor(percent)+'%';
  $('updateMetrics').hidden=!downloading;
  $('updateTransfer').textContent=Number.isFinite(state.bytes)?formatBytes(state.bytes)+(Number.isFinite(state.totalBytes)&&state.totalBytes>0?' of '+formatBytes(state.totalBytes):' downloaded'):'Starting download...';
  $('updateSpeed').hidden=!Number.isFinite(state.bytesPerSecond)||state.bytesPerSecond<=0;
  $('updateSpeed').textContent=formatBytes(state.bytesPerSecond)+'/s';
  $('updateEta').hidden=!Number.isFinite(state.etaSeconds)||state.etaSeconds<0;
  $('updateEta').textContent=Number.isFinite(state.etaSeconds)?formatEta(state.etaSeconds):'';
  $('updateWorkHint').textContent=failed?'Your update details remain here until you try again.':cancelled?'Dumble is ready to use.':state.status==='installing'?'Please keep your computer on while Dumble restarts.':state.status==='cancelling'?'Please wait while cancellation finishes.':state.canCancel?'You can cancel before Dumble restarts.':'Please wait while the update continues.';
  $('cancelUpdate').hidden=!failed&&!state.canCancel;
  $('cancelUpdate').disabled=cancelPending;
  $('retryUpdate').hidden=!failed&&!(cancelled&&state.retryable);
  $('retryUpdate').disabled=updateActionPending;
  $('saveUpdateDiagnostics').hidden=!failed;
 }
 const action=async (fn,target='diagnosticsStatus')=>{try{return await fn();}catch{$(target).textContent='The operation failed. Please try again.';}};
 $('checkUpdates').onclick=()=>action(async()=>update(await api.check()),'updateStatus');
 const install=()=>action(async()=>{
  if(updateActionPending)return;
  updateActionPending=true;if(lastState)update(lastState);
  try{const result=await api.install();if(result?.postponedVersion)postpone(result.postponedVersion);}
  finally{updateActionPending=false;if(lastState)update(lastState);}
 },'updateWorkHint');
 $('installUpdate').onclick=$('bannerUpdate').onclick=install;
 $('retryUpdate').onclick=()=>lastState?.retryable?install():action(async()=>update(await api.check()),'updateWorkHint');
 $('cancelUpdate').onclick=()=>action(async()=>{
  if(lastState?.status==='error'){dismissedError=lastState;location.hash='#session';update(lastState);return;}
  if(cancelPending||!lastState?.canCancel)return;
  cancelPending=true;update(lastState);
  try{await api.cancel();}finally{cancelPending=false;update(lastState);}
 },'updateWorkHint');
 $('openUpdateProgress').onclick=()=>{location.hash='#updates';};
 $('updateLater').onclick=()=>postpone(availableVersion);
 $('detailedLogs').onchange=()=>action(()=>api.detailed($('detailedLogs').checked));
 const preview=async()=>{const report=await api.preview();$('diagnosticText').textContent=report.text;$('diagnosticSaveStatus').textContent='';$('diagnosticPreview').showModal();};
 $('previewDiagnostics').onclick=()=>action(preview);
 $('saveUpdateDiagnostics').onclick=()=>action(preview,'updateWorkHint');
 $('closeDiagnostics').onclick=()=>$('diagnosticPreview').close();
 $('saveDiagnostics').onclick=()=>action(async()=>{const result=await api.save();$('diagnosticSaveStatus').textContent=result.canceled?'Save cancelled.':'Diagnostic report saved. You can send this ZIP to support.';});
 api.onUpdate(update);
 action(async()=>{const status=await api.status();update(status.update);$('detailedLogs').checked=status.diagnostics.detailed;});
})();
