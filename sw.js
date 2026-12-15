'use strict';
const SHELL='my-hifz-shell-v58', PAGES='my-hifz-offline-pages-v1', SDK='my-hifz-sdk-v1';
const scope=new URL(self.registration.scope);
const local=p=>new URL(p,scope).href;
const shell=['index.html','style.css?v=7','pages.js','app.js?v=36','firebase-sync.js?v=2','offline.js','manifest.webmanifest','icon.svg','smart-revision.js?v=3'].map(local);
self.addEventListener('install',e=>e.waitUntil((async()=>{await (await caches.open(SHELL)).addAll(shell);await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
async function cacheFirst(request,name){
 const cache=await caches.open(name), hit=await cache.match(request);
 if(hit)return hit;
 const response=await fetch(request);
 if(response.ok)try{await cache.put(request,response.clone());}catch(e){}
 return response;
}
// Revalidate built-in Quran images online, keeping the last successful copy for offline reading.
async function freshPage(request){
 const cache=await caches.open(PAGES);
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),8000);
 try{
  const response=await fetch(request,{cache:'no-cache',signal:controller.signal});
  if(response.ok && (response.headers.get('content-type')||'').startsWith('image/')){
   try{await cache.put(request,response.clone());}catch(e){}
   return response;
  }
  return (await cache.match(request)) || response;
 }catch(e){
  const saved=await cache.match(request);
  if(saved)return saved;
  return Response.error();
 }finally{clearTimeout(timer);}
}
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET')return;
 if(u.origin===scope.origin&&u.pathname.startsWith(scope.pathname)){
  if(r.mode==='navigate'&&(u.pathname===scope.pathname||u.pathname===scope.pathname+'index.html')){
   e.respondWith((async()=>{try{const response=await fetch(r);if(response.ok)return response;}catch(e){}return (await caches.open(SHELL)).match(local('index.html'));})());return;
  }
  if(u.pathname.startsWith(scope.pathname+'quran/')){e.respondWith(freshPage(r));return;}
  if(shell.includes(u.href)){e.respondWith(cacheFirst(r,SHELL));return;}
 }
 if(u.origin==='https://www.gstatic.com'&&u.pathname.startsWith('/firebasejs/')){
  e.respondWith(cacheFirst(r,SDK));
 }
});
