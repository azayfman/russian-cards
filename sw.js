// Offline cache for the flashcard app. Version changes whenever the app or its cards change.
const V='rc-d7431d24c5';
const CORE=["./", "index.html", "cards.json", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "fonts/rubik-cyrillic.woff2", "fonts/rubik-latin.woff2", "fonts/inter-cyrillic.woff2", "fonts/inter-latin.woff2"];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith(caches.open(V).then(async c=>{const hit=await c.match(r,{ignoreSearch:true})||(r.mode==='navigate'?await c.match('index.html'):undefined);
  if(hit)return hit;try{const res=await fetch(r);if(res&&res.ok)c.put(r,res.clone());return res}catch(err){return new Response('Offline',{status:503,statusText:'Offline'})}}))});
