// Runs before anything else, as a plain script: the page's security policy allows no inline script, so this lives in a file.
// Paint the saved theme's base colour before anything loads, so there is no flash.
// The whole palette and the tone (ui.js applyTheme keeps them in rc3bg), so a light painting starts with dark text and its own tab bar;
// an older rc3bg holds only the colour, and then the theme id comes from the settings.
try{var R=document.documentElement,c=localStorage.getItem("rc3bg")||"",j=null;if(c.charAt(0)==="{")j=JSON.parse(c);
  if(j&&j.p){R.dataset.theme=/^[\w-]{1,40}$/.test(j.id)?j.id:"stanczyk";if(j.tone==="light"||j.tone==="dark")R.dataset.tone=j.tone;for(var k in j.p)if(/^--[\w-]{1,20}$/.test(k)&&/^[#\w(),.%\s-]{1,80}$/.test(j.p[k]))R.style.setProperty(k,j.p[k])}
  else{var s=JSON.parse(localStorage.getItem("rc3")||"{}").set||{};R.dataset.theme=/^[\w-]{1,40}$/.test(s.theme)?s.theme:"stanczyk";if(/^#[0-9a-f]{3,8}$/i.test(c))R.style.setProperty("--bg",c)}}catch(e){}
// A photo chosen as the app icon (Settings, App icon) goes into the icon links at once: the Home Screen reads them when the app is added.
try{var p=localStorage.getItem("rc3icon");if(p&&p.length<700000&&/^data:image\/png;base64,[A-Za-z0-9+\/]+=*$/.test(p)){var L=document.querySelectorAll('link[rel="apple-touch-icon"],link[rel="icon"]');for(var i=0;i<L.length;i++){L[i].setAttribute("data-orig",L[i].getAttribute("href"));L[i].setAttribute("href",p)}}}catch(e){}
// If the app has not started after a while, say so instead of spinning forever. main.js sets __rcBoot to 1 when it runs and to 2 once
// the first screen is up; while it runs, a slow first visit is still saving the course, so wait up to a minute before giving up.
(function watch(n){setTimeout(function(){
  var b=document.querySelector("#v-home .boot");if(!b||window.__rcBoot===2)return;
  if(window.__rcBoot===1&&n<5){var q=b.querySelector("p")||b.appendChild(document.createElement("p"));q.style.cssText="color:var(--mute);max-width:260px;margin:10px auto 0";q.textContent="Still loading. The first start saves the course on this phone.";return watch(n+1)}
  b.innerHTML='<div class="bootmark ru">Русский</div><p style="color:var(--mute);max-width:260px;margin:0 auto"></p><button class="btn p" style="margin:6px auto 0;flex:none">Reload</button>';
  b.querySelector("p").textContent=navigator.onLine===false?"This phone is offline, and the app is not saved on it yet. Connect once, then reload.":"The app could not start. Reload to try again; your progress stays on this phone.";
  b.querySelector("button").addEventListener("click",function(){location.reload()});
},n?10000:12000)})(0);
