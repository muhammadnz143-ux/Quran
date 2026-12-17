'use strict';
const SHELL='my-hifz-shell-v66', PAGES='my-hifz-offline-pages-v1', SDK='my-hifz-sdk-v1';
const scope=new URL(self.registration.scope);
const local=p=>new URL(p,scope).href;
const shell=['index.html','style.css?v=7','pages.js','app.js?v=39','firebase-sync.js?v=2','offline.js','manifest.webmanifest','icon.svg','smart-revision.js?v=3','tilawa-revision.js?v=1'].map(local);
self.addEventListener('install',e=>e.waitUntil((async()=>{await (await caches.open(SHELL)).addAll(shell.map(url=>new Request(url,{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
async function cacheFirst(request,name){
 const cache=await caches.open(name), hit=await cache.match(request);
 if(hit)return hit;
 const response=await fetch(request);
 if(response.ok)try{await cache.put(request,response.clone());}catch(e){}
 return response;
}
const isScan=response=>!!response?.ok&&(response.headers.get('content-type')||'').startsWith('image/');
const revalidating=new Map(), checked=new Map();
const MAX_AGE=24*60*60*1000;
// Time out stalled connections, not the download of a valid large image body.
async function fetchScan(url,cacheMode){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),40000);
 try{return await fetch(url,{cache:cacheMode,signal:controller.signal});}
 finally{clearTimeout(timer);}
}
async function refreshScan(cache,key){
 if(revalidating.has(key))return revalidating.get(key);
 if(checked.has(key)&&Date.now()-checked.get(key)<MAX_AGE)return;
 checked.set(key,Date.now());
 if(checked.size>1000)checked.delete(checked.keys().next().value);
 const work=(async()=>{
  try{
   const response=await fetchScan(key,'no-cache');
   if(isScan(response))await cache.put(key,response);
  }catch(e){}finally{revalidating.delete(key);}
 })();
 revalidating.set(key,work);return work;
}
// A previously read or downloaded scan returns immediately, even on slow or
// nonworking mobile data. Refresh old copies in the background, and never
// cache a 404/error page. Keep the existing offline download cache intact.
function respondScan(event,url){
 const retry=url.searchParams.has('hifz_retry');
 url.searchParams.delete('hifz_retry');
 const key=url.href, tasks=[];
 const response=(async()=>{
  let cache,hit;
  try{cache=await caches.open(PAGES);hit=await cache.match(key);}catch(e){}
  if(isScan(hit)&&!retry){
   const date=Date.parse(hit.headers.get('date')||'');
   if(!Number.isFinite(date)||Date.now()-date>MAX_AGE)tasks.push(refreshScan(cache,key));
   return hit;
  }
  try{
   let fresh=await fetchScan(key,retry?'reload':'default');
   // A retry can also use the exact original scan from the repository if
   // GitHub Pages temporarily serves an error for that file.
   if(retry&&!isScan(fresh)){
    const path=url.pathname.slice(scope.pathname.length);
    const raw='https://raw.githubusercontent.com/muhammadnz143-ux/Quran/main/'+path;
    try{const alternative=await fetchScan(raw,'reload');if(isScan(alternative))fresh=alternative;}catch(e){}
   }
   if(isScan(fresh)&&cache)tasks.push(cache.put(key,fresh.clone()).catch(()=>{}));
   return fresh;
  }catch(e){
   return Response.error();
  }
 })();
 event.respondWith(response);
 // Don't block rendering on writing a potentially multi-megabyte scan to disk.
 event.waitUntil(response.then(()=>Promise.allSettled(tasks),()=>Promise.allSettled(tasks)));
}
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET')return;
 if(u.origin===scope.origin&&u.pathname.startsWith(scope.pathname)){
  if(r.mode==='navigate'&&(u.pathname===scope.pathname||u.pathname===scope.pathname+'index.html')){
   e.respondWith((async()=>{try{const response=await fetch(r);if(response.ok)return response;}catch(e){}return (await caches.open(SHELL)).match(local('index.html'));})());return;
  }
  if(u.pathname.startsWith(scope.pathname+'quran/')){respondScan(e,u);return;}
  if(shell.includes(u.href)){e.respondWith(cacheFirst(r,SHELL));return;}
 }
 // Keep pinned Tilawa SDK imports and ONNX runtime available after initial use.
 if(u.origin==='https://esm.sh'||(u.origin==='https://tilawa.dev'&&u.pathname.startsWith('/v2/runtime/ort/'))){
  e.respondWith(cacheFirst(r,SDK));return;
 }
 if(u.origin==='https://www.gstatic.com'&&u.pathname.startsWith('/firebasejs/')){
  e.respondWith(cacheFirst(r,SDK));
 }
});
