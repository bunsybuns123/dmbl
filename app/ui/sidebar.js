"use strict";
(() => {
  const sidebar = el("sidebar"), toggle = el("fold"), tip = el("tip");
  let timer, anchor;

  function hideTip() {
    clearTimeout(timer);
    tip.hidden = true;
    anchor = null;
  }

  function showTip(node, delay) {
    if (!node || node.disabled || node === anchor) return;
    hideTip();
    if (sidebar.contains(node) && sidebar.dataset.open === "true" && node !== toggle) return;
    anchor = node;
    timer = setTimeout(() => {
      if (!node.isConnected || !node.offsetWidth) return hideTip();
      tip.textContent = node.dataset.tip;
      tip.hidden = false;
      const r = node.getBoundingClientRect();
      const side = sidebar.contains(node);
      const x = side ? sidebar.offsetWidth+8 : r.left+(r.width-tip.offsetWidth)/2;
      const y = side ? r.top+(r.height-tip.offsetHeight)/2 : r.bottom+6;
      tip.style.left = Math.max(6,Math.min(innerWidth-tip.offsetWidth-6,x))+"px";
      tip.style.top = (y+tip.offsetHeight>innerHeight-4 ? r.top-tip.offsetHeight-6 : y)+"px";
    },delay);
  }

  function setOpen(open) {
    hideTip();
    sidebar.dataset.open = String(open);
    toggle.setAttribute("aria-expanded",String(open));
    toggle.dataset.tip = open ? "Collapse sidebar" : "Expand sidebar";
    toggle.setAttribute("aria-label",toggle.dataset.tip);
  }

  toggle.onclick = () => setOpen(sidebar.dataset.open !== "true");
  el("navigation").addEventListener("click",event => {
    const link=event.target.closest('a');
    if(link){rememberLauncherTab(link.hash.slice(1));setOpen(false);}
  });
  document.addEventListener("pointerdown",event => {
    hideTip();
    if (!sidebar.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown",event => {
    hideTip();
    if (event.key === "Escape" && sidebar.dataset.open === "true") {
      setOpen(false);
      toggle.focus();
    }
  });
  document.addEventListener("pointerover",event => {
    if (event.pointerType === "mouse" && !event.buttons) showTip(event.target.closest("[data-tip]"),360);
  });
  document.addEventListener("pointerout",event => {
    if (anchor && !anchor.contains(event.relatedTarget)) hideTip();
  });
  document.addEventListener("focusin",event => {
    if (!sidebar.contains(event.target)) setOpen(false);
    if (keyboardNavigation) showTip(event.target.closest("[data-tip]"),100);
  });
  document.addEventListener("focusout",hideTip);
  document.addEventListener("scroll",hideTip,true);
  window.addEventListener("resize",hideTip);
  window.addEventListener("blur",hideTip);
  window.addEventListener("hashchange",() => setOpen(false));
})();
