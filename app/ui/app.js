"use strict";
const el = id => document.getElementById(id);
const storageKey = "dumble-ui-local-v1";
const defaults = {saved: [], recent: [], events: [], theme: "Dark", motion: "Full"};
let state;
try { state = {...defaults, ...JSON.parse(localStorage.getItem(storageKey) || "{}")}; }
catch { state = {...defaults}; }
let savedTab = false;
let editing = null;
let launching = null;
let statusTimer;
let statusExit;
let visiblePage;
let keyboardNavigation = false;
let headingPlayed = false;
let headingQueued = false;
const transitions = new Map();
const typing = new Set();
const persist = () => localStorage.setItem(storageKey, JSON.stringify(state));
const darkMode = matchMedia("(prefers-color-scheme: dark)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
function preferences() {
  document.documentElement.dataset.dark = state.theme === "Dark" || state.theme === "System" && darkMode.matches;
  document.documentElement.dataset.full = state.motion === "Full";
  document.documentElement.dataset.reduce = state.motion === "Reduced";
  for (const radio of document.querySelectorAll(".segments input")) {
    radio.checked = state[radio.name] === radio.value;
  }
  if (state.motion === "Reduced" || state.motion === "Follow system" && reducedMotion.matches) {
    stopTransientMotion();
    document.getAnimations?.().forEach(animation => animation.cancel());
  }
}
function motionEnabled() {
  return state.motion === "Full" || state.motion === "Follow system" && !reducedMotion.matches;
}
function stopTyping() {
  for (const animation of typing) animation.cancel();
  typing.clear();
}
function stopTransientMotion() {
  for (const animation of transitions.values()) animation.cancel();
  transitions.clear();
  stopTyping();
}
function animateOnce(node, frames, options) {
  transitions.get(node)?.cancel();
  transitions.delete(node);
  if (!motionEnabled() || keyboardNavigation) return;
  const animation = node.animate(frames, options);
  transitions.set(node, animation);
  const release = () => { if (transitions.get(node) === animation) transitions.delete(node); };
  animation.onfinish = release;
  animation.oncancel = release;
}
function reveal(node, direction) {
  const horizontal = node.id === "sitesPanel";
  const offset = horizontal ? "translateX(" + direction*7 + "px)" : "translateY(" + direction*8 + "px)";
  animateOnce(node, [{opacity:.68,transform:offset},{opacity:1,transform:"none"}],
    {duration:horizontal ? 155 : 175,easing:"cubic-bezier(.2,.8,.2,1)"});
}
function revealRows(container) {
  if (!motionEnabled() || keyboardNavigation) return;
  for (const [index,row] of Array.from(container.children).slice(0,5).entries()) {
    if (row.className !== "row") continue;
    animateOnce(row,[{opacity:.55,transform:"translateY(4px)"},{opacity:1,transform:"none"}],
      {duration:140,delay:index*20,fill:"backwards",easing:"cubic-bezier(.2,.8,.2,1)"});
  }
}
function updateIndicators(animate = false) {
  const active = document.querySelector("nav a[aria-current=page]");
  const tab = el(savedTab ? "savedTab" : "recentTab");
  for (const [indicator,target,vertical] of [[el("navIndicator"),active,true],[el("indicator"),tab,false]]) {
    if (!target?.offsetWidth) continue;
    const transform = vertical ? "translateY(" + (target.offsetTop + 11) + "px)" : "translateX(" + target.offsetLeft + "px)";
    const width = vertical ? "" : target.offsetWidth + "px";
    if (animate && indicator.style.transform === transform && indicator.style.width === width) continue;
    const placed = !!indicator.style.transform;
    const before = indicator.getBoundingClientRect();
    const parent = indicator.offsetParent.getBoundingClientRect();
    transitions.get(indicator)?.cancel();
    transitions.delete(indicator);
    Object.assign(indicator.style,{transform,width});
    if (animate && placed) {
      const start = vertical ? "translateY(" + (before.top-parent.top) + "px)"
        : "translateX(" + (before.left-parent.left) + "px) scaleX(" + before.width/target.offsetWidth + ")";
      animateOnce(indicator,[{transform:start},{transform}],{duration:185,easing:"cubic-bezier(.22,.75,.22,1)"});
    }
  }
}
function typeSessionHeading() {
  if (headingPlayed || headingQueued || !motionEnabled() || el("session").hidden) return;
  headingQueued = true;
  document.fonts.ready.then(() => {
    headingQueued = false;
    if (headingPlayed || !motionEnabled() || el("session").hidden) return;
    headingPlayed = true;
    if (keyboardNavigation) return;
    const heading = el("sessionTitle"), nodes = [];
    heading.setAttribute("aria-label", heading.textContent);
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    while(walker.nextNode()) nodes.push(walker.currentNode);
    let delay = 0;
    for (const node of nodes) {
      const letters = Array.from(node.data, character => {
        const letter = element("span", character, "typedCharacter");
        letter.setAttribute("aria-hidden", "true");
        return letter;
      });
      node.replaceWith(...letters);
      for (const letter of letters) {
        const animation = letter.animate([{opacity:0},{opacity:1}], {duration:40,delay,easing:"steps(1,end)",fill:"backwards"});
        typing.add(animation);
        animation.onfinish = () => {typing.delete(animation);animation.cancel();};
        animation.oncancel = () => typing.delete(animation);
        delay += 28;
      }
    }
  });
}
function address(raw) {
  const value = raw.trim();
  if (!value) throw Error();
  const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : "https://" + value);
  if (!["http:", "https:"].includes(url.protocol)) throw Error();
  return url.href;
}
function validate(field) {
  try {return address(field.value);} catch {
    field.setCustomValidity("Enter an HTTP or HTTPS website address.");
    field.reportValidity();
  }
}
function activity(title, detail, error = false) {
  state.events.unshift({title, detail, error, at: Date.now()});
  persist();
}
function renderLaunchState() {
  el('launchStatus').title=el('launchStatus').textContent;
  el('startSession').disabled=!!launching||el('startSession').dataset.updateLocked==='true';
  el('startSession').dataset.loading=String(!!launching);
  el('startSession').setAttribute('aria-busy',String(!!launching));
  el('startSession').textContent=launching?(launching.phase==='loading'?'Loading…':'Starting…'):'Start';
}
async function launch(url) {
  if(launching)return;
  clearTimeout(statusTimer);
  statusExit?.cancel();statusExit=null;
  const site = state.saved.find(item => item.url === url) || state.recent.find(item=>item.url===url && item.favicon) || {name: new URL(url).hostname, url};
  launching={url,name:site.name};
  el('launchStatus').hidden=false;el('launchStatus').dataset.state='loading';
  el('launchStatus').textContent='Starting '+site.name+'…';render();
  try {
    if(!window.dumbleSessions)throw Error('Open the Dumble app to start a session.');
    const result=await window.dumbleSessions.start(url);
    if(!result.ok)throw Error(result.error||'Could not start the session. Please try again.');
    state.recent = [site, ...state.recent.filter(item => item.url !== url)];
    activity(site.name, url);
    el('launchStatus').dataset.state='ready';el('launchStatus').textContent=site.name+' is ready.';
    statusTimer=setTimeout(()=>{
      const node=el('launchStatus');
      if(launching||node.dataset.state!=='ready')return;
      if(!motionEnabled()){node.hidden=true;return;}
      statusExit=node.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(4px)'}],{duration:180,easing:'ease-out'});
      statusExit.onfinish=()=>{node.hidden=true;statusExit=null;};
    },3500);
  }catch(error){
    el('launchStatus').dataset.state='error';el('launchStatus').textContent=error.message||'Could not start the session. Please try again.';
    activity('Session could not start',url,true);
  }finally{launching=null;render();}
}
window.dumbleSessions?.onStatus(phase=>{
  if(launching){launching.phase=phase;el('launchStatus').textContent=(phase==='loading'?'Loading ':'Starting ')+launching.name+'…';renderLaunchState();}
});
function element(tag, content, cls) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (cls) node.className = cls;
  return node;
}
function button(label, fn) {
  const node = element("button", label);
  node.onclick = fn;
  return node;
}
function openDialog(dialog) {
  const source = document.activeElement?.getBoundingClientRect();
  dialog.showModal();
  if (!source) return;
  const rect = dialog.getBoundingClientRect();
  const x = Math.max(0, Math.min(rect.width, source.left + source.width/2 - rect.left));
  const y = Math.max(0, Math.min(rect.height, source.top + source.height/2 - rect.top));
  dialog.style.setProperty("--origin",x+"px "+y+"px");
}
function edit(site) {
  editing = site?.url || null;
  el("modalTitle").textContent = editing ? "Edit site" : "Save site";
  el("siteName").value = site?.name || "";
  el("siteUrl").value = site?.url || "";
  el("siteUrl").setCustomValidity("");
  openDialog(el("editor"));
  el("siteName").focus();
}
function rows(container, sites, manage, empty) {
  for (const row of container.children) {
    if (transitions.has(row)) {transitions.get(row).cancel();transitions.delete(row);}
  }
  container.replaceChildren();
  if (!sites.length) {
    const blank = element("div", undefined, "empty");
    blank.textContent = empty === "No matching sites" ? "No sites match your search." :
      empty === "No recent sites" ? "Your recent websites will appear here." : "Your saved websites will appear here.";
    container.append(blank);
  }
  for (const site of sites) {
    const row = element("div", undefined, "row");
    const link = button("", () => launch(site.url));
    link.className = "siteLink";
    link.disabled=!!launching;
    const loading=launching?.url===site.url;
    link.setAttribute('aria-busy',String(loading));
    link.dataset.loading=String(loading);
    const domain = new URL(site.url).hostname;
    const initial = element("span", Array.from(site.name.trim() || domain)[0].toUpperCase(), "siteInitial");
    initial.setAttribute("aria-hidden", "true");
    // Only use embedded icons. Rendering a list must never contact a site.
    if (typeof site.favicon==="string" && site.favicon.length<65536 &&
        /^data:image\/(png|webp|x-icon);base64,[a-z0-9+/]+=*$/i.test(site.favicon)) {
      const icon = element("img");
      icon.alt = "";
      icon.onload = () => initial.replaceChildren(icon);
      icon.src = site.favicon;
    }
    const label = element("span", undefined, "siteLabel");
    label.append(element("span", site.name, "name"));
    if (site.name.trim().toLowerCase() !== domain) {
      label.append(element("span", domain, "domain"));
    }
    const arrow = element("span", "", "siteArrow");
    arrow.setAttribute("aria-hidden", "true");
    link.append(initial, label, arrow);
    row.append(link);
    if (manage) {
      const actions = element("div", undefined, "rowActions");
      actions.append(button("Edit", () => edit(site)), button("Remove", async () => {
        if (!await confirmAction("Remove saved site?", site.name + " will be removed from your saved sites.", "Remove")) return;
        state.saved = state.saved.filter(item => item.url !== site.url);
        persist(); render();
      }));
      for (const action of actions.children) {
        const name = action.textContent;
        action.dataset.tip = name;
        action.setAttribute("aria-label",name+" "+site.name);
        action.replaceChildren(element("span",name,"srOnly"),el(name+"Icon").content.cloneNode(true));
      }
      row.append(actions);
    }
    container.append(row);
  }
}
function filteredEvents() {
  const term = el("logSearch").value.toLowerCase();
  return state.events.filter(event => (el("logFilter").value !== "Errors" || event.error) &&
    (event.title + " " + event.detail).toLowerCase().includes(term));
}
const dayFormat = new Intl.DateTimeFormat(undefined,{year:"numeric",month:"short",day:"numeric"});
const timeFormat = new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit"});
const eventDate = new Intl.DateTimeFormat(undefined, {
  year:'numeric', month:'numeric', day:'numeric', hour:'numeric', minute:'numeric', second:'numeric'
});
function render() {
  renderLaunchState();
  if (!el("session").hidden) {
  for (const [tab, active] of [[el("recentTab"), !savedTab], [el("savedTab"), savedTab]]) {
    tab.setAttribute("aria-selected", String(active)); tab.tabIndex = active ? 0 : -1;
  }
  el("sitesPanel").setAttribute("aria-labelledby", savedTab ? "savedTab" : "recentTab");
  rows(el("sitesPanel"), savedTab ? state.saved : state.recent, false, savedTab ? "No saved sites" : "No recent sites");
  el("listAction").dataset.manage = String(savedTab);
  el("listAction").dataset.tip = savedTab ? "Manage saved sites" : "Clear recent sites";
  el("listAction").setAttribute("aria-label",el("listAction").dataset.tip);
  el("listAction").disabled = !savedTab && !state.recent.length;
  }
  el("clearRecent").disabled = !state.recent.length;
  el("siteSearch").disabled = !state.saved.length;
  el("activityFilters").hidden = el("activityActions").hidden = !state.events.length;
  if (!state.saved.length) el("siteSearch").value = "";
  if (!state.events.length) {
    el("logSearch").value = "";
    el("logFilter").value = "All";
  }
  if (!el("saved").hidden) {
    const term = el("siteSearch").value.toLowerCase();
    rows(el("savedRows"), state.saved.filter(s => (s.name + s.url).toLowerCase().includes(term)), true, term ? "No matching sites" : "No saved sites");
  }
  if (!el("activity").hidden) {
  const events = filteredEvents();
  el("logRows").replaceChildren();
  let previousDay;
  const today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate()-1);
  for (const event of events) {
    const date = new Date(event.at);
    const day = date.toDateString();
    if (day !== previousDay) {
      const title = day === today.toDateString() ? "Today" : day === yesterday.toDateString() ? "Yesterday" : dayFormat.format(date);
      el("logRows").append(element("h2", title,"day"));
      previousDay = day;
    }
    const row = element("div", undefined, "row");
    const info = element("div");
    if (event.error) info.append(element("span", "Failed", "eventError"));
    info.append(element("span", event.title, "name"), element("span", event.detail, "domain"));
    const time=element("time",timeFormat.format(date));
    time.title=eventDate.format(date);
    time.dateTime=date.toISOString();
    row.append(info,time);
    el("logRows").append(row);
  }
  if (!events.length) el("logRows").append(element("p", state.events.length ? "No matching activity" : "No activity", "empty"));
  el("copy").disabled = el("export").disabled = !events.length;
  el("clearActivity").disabled = !state.events.length;
  }
}
function switchTab(next) {
  if (next === savedTab) return;
  savedTab = next;
  render();
  updateIndicators(true);
  el("sitesPanel").scrollTop=0;
  reveal(el("sitesPanel"), next ? 1 : -1);
  revealRows(el("sitesPanel"));
}

function rememberLauncherTab(page){try{if(['session','saved','activity','updates','settings'].includes(page))localStorage.setItem('dumble-launcher-tab',page);}catch{}}
function navigate() {
  const target = location.hash.slice(1);
  const page = ["saved","activity","updates","settings"].includes(target) ? target : "session";
  rememberLauncherTab(page);
  const changed = visiblePage && visiblePage !== page;
  if (changed) {
    stopTyping();
    for (const [node, animation] of transitions) {
      if (node.id !== "navIndicator") {
        animation.cancel();
        transitions.delete(node);
      }
    }
  }
  if(page==='settings' && window.dumbleScreenshot)window.dumbleScreenshot.status().then(status=>{
    const line=el('screenshotStatus');
    line.hidden=false;line.dataset.state=status.state;
    line.textContent=!status.available?'Ctrl+Shift+F8 is in use by another app. Restart Dumble after freeing the shortcut.':status.state==='error'?status.error:status.state==='copied'?'Screenshot copied. Paste with Ctrl+V.':status.state==='capturing'?'Capturing screenshot...' :'No screenshot captured yet.';
  }).catch(()=>{});
  for (const section of document.querySelectorAll("main>section")) section.hidden = section.id !== page;
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + page) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  render();
  updateIndicators(!!changed);
  if (changed) {
    const order=["session","saved","activity","updates","settings"];
    reveal(el(page),Math.sign(order.indexOf(page)-order.indexOf(visiblePage)));
  }
  if (visiblePage !== page && (page==="saved" || page==="session")) {
    revealRows(el(page==="session"?"sitesPanel":"savedRows"));
  }
  visiblePage=page;
  if (page === "session") typeSessionHeading();
}
el("launch").onsubmit = event => {
  event.preventDefault();
  const url = validate(el("url"));
  if (url) launch(url);
};
for (const id of ["url","siteUrl"]) el(id).oninput = () => el(id).setCustomValidity("");
el("paste").onclick = async () => {
  try {el("url").value = await navigator.clipboard.readText(); el("url").setCustomValidity(""); el("notice").hidden=true;}
  catch {el("notice").textContent = "Paste the address with Ctrl+V."; el("notice").hidden=false;}
  el("url").focus();
};
el("bookmark").onclick = () => {
  const url = validate(el("url"));
  if (url) {
    const site = state.saved.find(item => item.url === url);
    edit(site); el("siteUrl").value = url;
  }
};
el("add").onclick = () => edit(null);
el("cancel").onclick = () => el("editor").close();
el("siteForm").onsubmit = event => {
  event.preventDefault();
  const url = validate(el("siteUrl"));
  if (!url) return;
  const name = el("siteName").value.trim() || new URL(url).hostname;
  const stored = [...state.saved,...state.recent].find(s=>s.url===url && s.favicon);
  const updated = stored ? {name,url,favicon:stored.favicon} : {name,url};
  state.saved = [updated, ...state.saved.filter(s => s.url !== editing && s.url !== url)];
  persist(); render(); el("editor").close();
};
el("recentTab").onclick = () => switchTab(false);
el("savedTab").onclick = () => switchTab(true);
document.querySelector("[role=tablist]").onkeydown = event => {
  if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
  event.preventDefault();
  switchTab(event.key === "Home" ? false : event.key === "End" ? true : !savedTab);
  el(savedTab ? "savedTab" : "recentTab").focus();
};
function confirmAction(title, detail, action) {
  const dialog = el("confirmation");
  if (dialog.open) return Promise.resolve(false);
  el("confirmationTitle").textContent = title;
  el("confirmationDetail").textContent = detail;
  el("confirmationAccept").textContent = action;
  dialog.returnValue = "cancel";
  return new Promise(resolve => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), {once:true});
    openDialog(dialog);
    el("confirmationCancel").focus();
  });
}
async function clearRecent() {
  if (!await confirmAction("Clear recent sites?", "Your saved sites will be kept.", "Clear recent")) return;
  state.recent = []; persist(); render();
}
el("clearRecent").onclick = clearRecent;
el("listAction").onclick = () => savedTab ? location.hash = "saved" : clearRecent();
el("clearActivity").onclick = async () => {
  if (await confirmAction("Clear activity?", "This removes your activity history from this device.", "Clear activity")) {state.events = []; persist(); render();}
};
const logText = () => filteredEvents().map(e => [new Date(e.at).toISOString(), e.title, e.detail].join("\t")).join("\n");
el("copy").onclick = async () => {
  try {await navigator.clipboard.writeText(logText());el("copyStatus").textContent="Activity copied.";}
  catch {el("copyStatus").textContent="Clipboard unavailable. Use Export instead.";}
};
el("export").onclick = () => {
  const url = URL.createObjectURL(new Blob([logText()], {type:"text/plain"}));
  const link = element("a"); link.href=url; link.download="dumble-activity.txt"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
for (const key of ["theme","motion"]) el(key).onchange = event => {
  state[key] = event.target.value; persist(); preferences();
};
el("siteSearch").oninput = el("logSearch").oninput = el("logFilter").onchange = render;
darkMode.addEventListener("change", preferences);
reducedMotion.addEventListener("change", preferences);
window.addEventListener("hashchange", navigate);
document.addEventListener("pointerdown", () => {keyboardNavigation=false;document.documentElement.dataset.keyboard=false;});
document.addEventListener("keydown", () => {keyboardNavigation=true;document.documentElement.dataset.keyboard=true;stopTransientMotion();});
document.addEventListener("visibilitychange", () => {document.documentElement.dataset.background=document.hidden;});
window.addEventListener("resize", () => updateIndicators(false));
// Restore only launcher navigation. Never automatically reopen website sessions.
if(!location.hash)try{const last=localStorage.getItem('dumble-launcher-tab');if(['session','saved','activity','updates','settings'].includes(last))history.replaceState(null,'','#'+last);}catch{}
preferences(); navigate();
document.fonts.ready.then(() => updateIndicators(false));

// Avoid dragging decorative app elements as browser content; editing fields stays native.
document.addEventListener("dragstart",event=>{if(!event.target.closest("input,textarea,[contenteditable=true]"))event.preventDefault();});
