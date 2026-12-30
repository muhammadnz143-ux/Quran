'use strict';
(() => {
 const byId=id=>document.getElementById(id), status=byId('offlineStatus'), download=byId('downloadQuran'), current=byId('downloadJuz');
 const CACHE='my-hifz-offline-pages-v1';
 const paths=j=>ORIGINAL[j].map(name=>new URL('quran/'+j+'/'+encodeURIComponent(name),document.baseURI).href);
 const all=Object.keys(ORIGINAL).flatMap(paths);
 let busy=false,ready=false,installPrompt=null;
 const installButton=byId('installApp'),installStatus=byId('installStatus');
 const installed=()=>window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
 if(installed()){installStatus.textContent='My Hifz is installed on this device.';installButton.hidden=true;}
 window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();installPrompt=event;installButton.hidden=false;
  installStatus.textContent='Ready to install on your home screen.';
 });
 installButton?.addEventListener('click',async()=>{
  if(!installPrompt){installStatus.textContent='In Chrome, open ⋮ menu and choose “Install app” or “Add to Home screen”.';return;}
  installButton.disabled=true;
  try{installPrompt.prompt();const choice=await installPrompt.userChoice;installStatus.textContent=choice.outcome==='accepted'?'Installation accepted. Look for My Hifz on your home screen.':'Installation cancelled.';if(choice.outcome==='accepted')installButton.hidden=true;}
  catch(e){installStatus.textContent='To install, use Chrome ⋮ menu → Install app.';}
  finally{installPrompt=null;installButton.disabled=false;}
 });
 window.addEventListener('appinstalled',()=>{installButton.hidden=true;installStatus.textContent='My Hifz installed successfully.'});

 const refresh=async()=>{
  if(busy)return;
  download.disabled=current.disabled=!ready||!navigator.onLine;
  if(!ready)return;
  try {
   const cache=await caches.open(CACHE), keys=new Set((await cache.keys()).map(r=>r.url));
   const count=all.filter(p=>keys.has(p)).length;
   status.textContent=(navigator.onLine?'Online':'Offline')+' · '+count+' / '+all.length+' original pages saved'+(count===all.length?' · Quran ready offline':'');
  } catch(e){status.textContent='Offline storage unavailable.';}
 };
 async function savePages(urls){
  if(busy||!ready||!navigator.onLine)return;
  busy=true;download.disabled=current.disabled=true;
  let done=0,failed=0;
  try {
   if(navigator.storage?.persist)try{await navigator.storage.persist();}catch(e){}
   const cache=await caches.open(CACHE);
   let next=0;
   async function worker(){
    while(next<urls.length){
     const url=urls[next++];
     try{
      if(!(await cache.match(url))){
       const response=await fetch(url);
       if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw Error('Page unavailable');
       await cache.put(url,response);
      }
      done++;
     }catch(e){failed++;}
     status.textContent='Downloading: '+done+' / '+urls.length+' pages saved'+(failed?' · '+failed+' failed':'');
    }
   }
   await Promise.all(Array.from({length:4},worker));
   if(failed)alert(failed+' pages could not be saved. Reconnect or free storage, then tap Download again. Already saved pages will be kept.');
  }catch(e){alert('Download failed: '+e.message);}
  finally{busy=false;await refresh();}
 }
 download.onclick=()=>savePages(all);
 current.onclick=()=>savePages(paths(String(juz)));
 window.addEventListener('online',refresh);window.addEventListener('offline',refresh);
 if(!('serviceWorker' in navigator)||!('caches' in window)){status.textContent='Offline downloads are not supported in this browser.';return;}
 navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{ready=true;refresh();}).catch(e=>{status.textContent='Offline setup failed. Reload while connected: '+e.message;});
})();
