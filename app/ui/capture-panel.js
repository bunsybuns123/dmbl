"use strict";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function updateMotion(){
 let mode;
 try{mode=JSON.parse(localStorage.getItem("dumble-ui-local-v1"))?.motion;}catch{}
 const enabled=mode==null || mode==="Full" || (mode!=="Reduced" && !reduced.matches);
 document.body.dataset.motion=enabled?"on":"off";
 if(!enabled)document.getAnimations().forEach(a=>a.cancel());
 return enabled;
}
window.addEventListener("storage",updateMotion);
reduced.addEventListener("change",updateMotion);
document.addEventListener("visibilitychange",()=>{
 if(document.hidden)document.body.dataset.motion="off";
});
function renderProgress({state,percent,label,enter}){
 const animate=updateMotion();
 if(enter && animate){
  const card=document.querySelector("main");
  card.getAnimations().filter(a=>!a.animationName).forEach(a=>a.cancel());
  card.animate([{opacity:.55,transform:"translateY(5px)"},{opacity:1,transform:"none"}],
   {duration:185,easing:"cubic-bezier(.2,.8,.2,1)"});
 }
 document.body.dataset.state=state;
 document.getElementById("label").textContent=label;
 document.getElementById("percent").textContent=percent+"%";
 document.getElementById("mark").setAttribute("d",state==="copied"?"M7 12l3 3 7-7":
   state==="error"?"M12 7v6 M12 16v.2":"M7 9h10v6H7Z");
 const fill=document.getElementById("fill");
 fill.style.transitionDuration=percent<=15?"0ms":"";
 fill.style.transform="scaleX("+(percent/100)+")";
}
