(() => {
  const api=window.dumbleWindow;
  if(!api)return;
  const bar=document.getElementById('windowBar');
  const maximize=document.getElementById('windowMaximize');
  const update=state=>{
    if(!state)return;
    if(state.version)document.getElementById('windowTitle').textContent='Dumble v'+state.version;
    bar.dataset.maximized=String(state.maximized);
    const label=state.maximized?'Restore':'Maximize';
    maximize.setAttribute('aria-label',label);maximize.title=label;
  };
  bar.hidden=false;document.documentElement.dataset.customFrame='true';
  api.onState(update);
  api.state().then(update).catch(()=>{});
  for(const [id,action] of [['windowMinimize','minimize'],['windowMaximize','maximize'],['windowClose','close']]){
    document.getElementById(id).onclick=()=>api[action]().then(update).catch(()=>{});
  }
})();
