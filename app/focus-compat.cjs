// Installed before website scripts in each document of the bundled browser.
// Element focus remains native so inputs, menus and keyboard navigation work.
module.exports=function installFocusCompatibility(){
  Object.defineProperties(document,{
    visibilityState:{configurable:true,get:()=> 'visible'},
    hidden:{configurable:true,get:()=>false},
    hasFocus:{configurable:true,value:()=>true}
  });
  window.addEventListener('blur',event=>{
    if(event.target===window)event.stopImmediatePropagation();
  },true);
  window.addEventListener('visibilitychange',event=>event.stopImmediatePropagation(),true);
};
