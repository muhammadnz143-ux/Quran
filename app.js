'use strict';
const $=id=>document.getElementById(id), range=n=>Array.from({length:n},(_,i)=>i+1), sortNames=(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}), dayKey=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const STORAGE='my-hifz-pages-v2';let data={juz:1,page:1,positions:{},marks:[],revisions:[],days:{},versions:{},view:'fit'};try{const s=JSON.parse(localStorage.getItem(STORAGE)||'null');if(s)data={...data,...s}}catch(e){}let juz=Number(data.juz)||1,page=Number(data.page)||1,mode='read',zoom=1,currentMark=null,pending=[],db,replacements={},toastTimer,undoAction=null,lastRevision=null;
let cloudSession=null;
let edition='original',hafizi=null,editionBusy=false,alahazrat=null,alahazratManifest=null;
const ALA_SOURCE='https://raw.githubusercontent.com/muhammadnz143-ux/Quran/main/quran-alahazrat/';
const ALA_VERSION='alahazrat-qudratullah-15-lines-v1';
function validAlaManifest(m){return m?.edition===ALA_VERSION&&Object.keys(m.juz||{}).length===30&&range(30).every(j=>Array.isArray(m.juz[j])&&m.juz[j].length>=15&&m.juz[j].length<=30&&m.juz[j].every((n,i)=>n==='page-'+String(i+1).padStart(2,'0')+'.jpg'))&&m.total===range(30).reduce((n,j)=>n+m.juz[j].length,0)&&m.total>=590&&m.total<=630;}
function alaReady(){return !!alahazrat||validAlaManifest(alahazratManifest);}
async function loadAlaManifest(){if(alaReady())return true;try{const resp=await fetch(ALA_SOURCE+'manifest.json',{cache:'no-cache',signal:AbortSignal.timeout(12000)});if(!resp.ok)return false;const m=await resp.json();if(!validAlaManifest(m))return false;alahazratManifest=m;try{localStorage.setItem('hifz-alahazrat-manifest',JSON.stringify(m));}catch{}return true;}catch{return false;}}
function alaNames(j){return alahazrat?.juz[j]?.map(f=>f.name)||alahazratManifest?.juz[j]||[];}
async function installAlahazrat(file){if(!file||editionBusy)return;editionBusy=true;$('alaZip').disabled=true;$('editionSelect').disabled=true;try{if(!db)throw Error('Device image storage unavailable');const entries=await zipEntries(file),groups={};for(const e of entries){const parts=e.name.split('/');if(parts.length!==2)throw Error('Expected numbered Juz folders');const j=Number(parts[0]),name=parts[1];if(!Number.isInteger(j)||j<1||j>30||!/^page-[0-9]{2}\.jpg$/.test(name))throw Error('Unexpected file: '+e.name);(groups[j]??=[]).push(e);}const files={},m={edition:ALA_VERSION,juz:{},total:0};for(const j of range(30)){const es=(groups[j]||[]).sort(sortNames);m.juz[j]=es.map(e=>e.name.split('/').pop());m.total+=es.length;}if(!validAlaManifest(m))throw Error('Archive must contain all 30 complete Juz in order');if(navigator.storage?.persist)try{await navigator.storage.persist()}catch{}for(const j of range(30)){$('alaInfo').textContent='Checking Juz '+j+' / 30…';files[j]=await materialize(groups[j]);}const value={version:ALA_VERSION,juz:files};await dbOp('put','alahazrat-edition',value);alahazrat=value;alahazratManifest=m;switchEdition('alahazrat');editionUI();toast('Alahazrat Quran installed for offline reading.');}catch(e){$('alaInfo').textContent='Import failed: '+e.message;}finally{editionBusy=false;$('alaZip').disabled=false;$('editionSelect').disabled=false;$('alaZip').value='';}}

const HAFIZI_START=[1,22,42,62,82,102,121,142,162,182,201,222,242,261,282,302,322,342,362,381,402,422,442,462,482,502,522,542,562,586,611];
const HAFIZI_SHARED=new Set([7,11,14,20,21,23]);
function hafiziRange(j){return [HAFIZI_START[j-1],HAFIZI_START[j]-1+(HAFIZI_SHARED.has(j+1)?1:0)];}
function positionsForEdition(){return edition==='alahazrat'?(data.alahazratPositions??={}):edition==='hafizi'?(data.hafiziPositions??={}):data.positions;}
function markInEdition(m){return (m.edition||'original')===edition;}
function editionName(){return edition==='alahazrat'?'Alahazrat 15-line':edition==='hafizi'?'Tarteel 15-line':'Original Quran';}
function editionUI(){ $('editionSelect').value=edition;$('hafiziInfo').textContent=hafizi?'610 pages installed on this device · available offline.':'Import the supplied 15-line Hafizi images ZIP once on this device.'; $('alaInfo').textContent=alahazrat?'All 30 Juz installed on this device · offline ready.':alaReady()?'Available online. Import the GitHub ZIP for offline reading.':'Source scans are being prepared in GitHub; you can also import the finished ZIP.';$('replaceCurrent').disabled=edition!=='original';$('importAll').disabled=edition!=='original';}
async function switchEdition(value){if(!['original','hafizi','alahazrat'].includes(value))return;if(value==='alahazrat'&&!alaReady()){$('alaInfo').textContent='Checking GitHub for the 30 Juz…';if(!await loadAlaManifest()){$('editionSelect').value=edition;$('alaInfo').textContent='The GitHub scan build is not available yet. Import the ZIP once it is ready.';modal('editionDialog');return;}}if(value==='hafizi'&&!hafizi){$('editionSelect').value=edition;$('hafiziInfo').textContent='Choose the 15-line Hafizi ZIP below to install it first.';modal('editionDialog');return;}if(value===edition)return;positionsForEdition()[juz]=page;edition=value;try{localStorage.setItem('hifz-quran-edition',edition)}catch{}selectedMistake=null;revisionScope='all';undoAction=null;zoom=1;page=Math.max(1,Math.min(count(juz),positionsForEdition()[juz]||1));editionUI();goto(juz,page,false);renderLibrary();renderProgress();}
async function installHafizi(file){if(!file||editionBusy)return;editionBusy=true;$('hafiziZip').disabled=true;$('editionSelect').disabled=true;try{if(!db)throw Error('Device image storage unavailable');const entries=await zipEntries(file),numbered=new Map();for(const e of entries){const parts=e.name.split('/');if(parts.length>2)continue;const name=parts.pop();if(!name.endsWith('.png'))continue;const n=Number(name.slice(0,-4));if(!Number.isInteger(n)||n<1||n>610||numbered.has(n))throw Error('Unexpected or duplicate numbered page');numbered.set(n,e);}if(numbered.size!==610)throw Error('Expected all 610 numbered PNG pages in the Hafizi archive');if(navigator.storage?.persist)try{await navigator.storage.persist()}catch{}const files=[];for(const n of range(610)){const blob=await numbered.get(n).read();await checkImage(blob);files.push({name:n+'.png',blob});if(n%20===0)$('hafiziInfo').textContent='Checking '+n+' / 610 pages…';}const value={version:'hafizi-15-lines-610-v1',files};await dbOp('put','hafizi-edition',value);hafizi=value;switchEdition('hafizi');editionUI();toast('15-line Hafizi Quran installed. Available offline.');}catch(e){$('hafiziInfo').textContent='Import failed: '+e.message;}finally{editionBusy=false;$('hafiziZip').disabled=false;$('editionSelect').disabled=false;$('hafiziZip').value='';}}

const freshData=()=>({juz:1,page:1,positions:{},marks:[],revisions:[],days:{},versions:{},view:'fit'});
function readGuest(){try{return {...freshData(),...JSON.parse(localStorage.getItem(STORAGE)||'null')}}catch{return freshData()}}
const save=()=>{data.juz=juz;data.page=edition==='original'?page:(data.positions[juz]||1);try{if(cloudSession)cloudSession.save(data);else localStorage.setItem(STORAGE,JSON.stringify(data));return true}catch(e){toast('Unable to save progress on this device. Download a backup.');return false}};function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4200)}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('my-hifz-scans-v2',1);r.onupgradeneeded=()=>r.result.createObjectStore('juz');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Image storage is blocked by another tab'))})}function dbOp(action,key,value){return new Promise((resolve,reject)=>{if(!db)return reject(new Error('Image storage unavailable'));const t=db.transaction('juz',action==='get'?'readonly':'readwrite'),s=t.objectStore('juz'),r=action==='get'?s.get(key):action==='put'?s.put(value,key):s.delete(key);t.oncomplete=()=>resolve(r.result);t.onerror=()=>reject(t.error||r.error);t.onabort=()=>reject(t.error||new Error('Storage transaction aborted'))})}
function count(j=juz){if(edition==='alahazrat')return alaNames(j).length;if(edition==='hafizi'){const [a,b]=hafiziRange(j);return b-a+1;}return replacements[j]?.files?.length||ORIGINAL[j]?.length||0}function version(j){return edition==='alahazrat'?ALA_VERSION:edition==='hafizi'?hafizi.version:replacements[j]?.version||'original'}function stale(m){return m.version!==version(m.j)}function isMistakeMark(m){return m.type!=='mutashabihat'}function currentMarks(){return data.marks.filter(m=>isMistakeMark(m)&&markInEdition(m)&&m.j===juz&&m.p===page)}function dateActivity(){data.days[dayKey()]=true;save()}
function el(tag,cls,txt){const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x}function button(txt,fn,cls){const b=el('button',cls,txt);b.onclick=fn;return b}function modal(id){const d=$(id);if(!d.open)d.showModal()}function close(id){if($(id).open)$(id).close()}
function showReader(){ $('progress').hidden=true;$('reader').hidden=false;renderReaderTasks();requestAnimationFrame(sizePage)}function goto(j,p,record=true,mistakeId=null){selectedMistake=mistakeId;j=Math.min(30,Math.max(1,Number(j)||1));const changedJuz=j!==juz;if(changedJuz){positionsForEdition()[juz]=page;resetPageChecks(juz,j);$('trackStatus').textContent='';}juz=j;page=Math.max(1,Math.min(count(juz),Number(p)||1));positionsForEdition()[juz]=page;showReader();if(record)dateActivity();else save();renderReader();if(changedJuz)renderLibrary()}
function renderLibrary(){const root=$('juzList');root.replaceChildren();for(const j of range(30)){const r=el('div','juz-row'),b=button('',()=>{goto(j,positionsForEdition()[j]||1);if(innerWidth<=800)$('library').hidden=true},'juz-main'+(j===juz?' selected':''));b.append(el('span','juz-number',j));const text=el('span');text.append(el('b','',`Juz ${j}`),el('small','',`${count(j)} pages · ${data.marks.filter(m=>isMistakeMark(m)&&markInEdition(m)&&m.j===j).length} marks${edition==='original'&&replacements[j]?' · custom':''}`));b.append(text);const rep=button('↻',()=>openReplace(j),'replace-icon');rep.title=`Replace Juz ${j} images`;rep.setAttribute('aria-label',rep.title);const done=button('✓',()=>logRevision(j,[1,2,3,4]),'juz-done');done.title=`Log a whole Juz ${j} revision`;done.setAttribute('aria-label',done.title);r.append(b,done);if(edition==='original')r.append(rep);root.append(r)}}
// Landscape: keep the selected reading location and marks intact, but place it on its printed side.
const landscapeQuery=matchMedia('(orientation: landscape)');
let spreadLocation=null,spreadKey='';
function adjacentPage(location,dir){
 const j=location.j,p=location.p;
 if(p+dir>=1&&p+dir<=count(j))return {j,p:p+dir};
 for(let k=j+dir;k>=1&&k<=30;k+=dir)if(count(k))return {j:k,p:dir>0?1:count(k)};
 return null;
}
function spreadPair(location){
 const {j,p}=location,n=count(j);
 const previous=adjacentPage(location,-1),following=adjacentPage(location,1);
 // Juz boundaries are book spreads: last page on the right, next Juz page 1 on the left.
 // Juz 1 has no preceding scan; align its opening so its final page is on the right.
 const primaryOnLeft=j===1?(n%2===1?p%2===0:p%2===1):p%2===1;
 const left=p===n&&following&&following.j!==j&&p!==1?false:primaryOnLeft;
 return {partner:left?previous:following,primaryOnLeft:left};
}
function turnTarget(location,dir){
 if(!landscapeQuery.matches)return adjacentPage(location,dir);
 const {partner,primaryOnLeft}=spreadPair(location);
 const edge=partner&&((dir>0&&!primaryOnLeft)||(dir<0&&primaryOnLeft))?partner:location;
 return adjacentPage(edge,dir);
}
// Page loads are isolated by slot and generation so a slow response can never
// replace a newer selection or expose mistake marks on the wrong scan.
const readerSlots={
 primary:{wrap:'pageWrap',img:'pageImg',marks:'marks',status:'imageError',key:'',generation:0,ready:false,ratio:.72},
 spread:{wrap:'pageWrap2',img:'pageImg2',marks:'marks2',status:'spreadImageError',key:'',generation:0,ready:false,ratio:.72}
};
const warmPages=new Set();
let preloadTimer=null,preloadJob=null,preloadQueue=[];
function pageAsset({j,p}){
 const file=edition==='alahazrat'?alahazrat?.juz[j]?.[p-1]:edition==='hafizi'?hafizi?.files[hafiziRange(j)[0]+p-2]:replacements[j]?.files[p-1];
 const name=file?.name||(edition==='alahazrat'?alaNames(j)[p-1]:ORIGINAL[j]?.[p-1]);
 const src=file?null:edition==='alahazrat'&&name?ALA_SOURCE+j+'/'+encodeURIComponent(name):edition==='original'&&name?'quran/'+j+'/'+encodeURIComponent(name):null;
 return {file,name,src,key:edition+':'+j+':'+p+':'+version(j)+(file?':local':'')};
}
function pageStatus(slot,message,retry){
 const status=$(slot.status);
 status.hidden=!message;
 status.querySelector('span').textContent=message||'';
 status.querySelector('button').hidden=!retry;
 $(slot.wrap).setAttribute('aria-busy',String(!!message&&!retry));
}
function stopPageLoad(slot){
 slot.generation++;
 slot.cancel?.();slot.cancel=null;
 if(slot.url){URL.revokeObjectURL(slot.url);slot.url=null;}
 slot.ready=false;slot.failed=false;slot.key='';
 const img=$(slot.img);img.hidden=true;img.removeAttribute('src');
 $(slot.marks).hidden=true;
 pageStatus(slot,'',false);
}
function warmSeen(src){
 if(!src)return;
 warmPages.add(src);
 // Small bookkeeping set, not a decoded-image cache.
 if(warmPages.size>80)warmPages.delete(warmPages.values().next().value);
}
function loadPageSlot(slot,loc,force=false){
 const asset=pageAsset(loc);
 if(!force&&slot.key===asset.key)return;
 stopPageLoad(slot);
 slot.key=asset.key;slot.loc=loc;slot.asset=asset;
 const generation=slot.generation,active=()=>slot.generation===generation;
 const src=asset.file?(slot.url=URL.createObjectURL(asset.file.blob)):asset.src;
 const label='Juz '+loc.j+' · Page '+loc.p;
 pageStatus(slot,'Loading '+label+'…',false);
 let attempt=0;
 function fail(){
  if(!active())return;
  slot.failed=true;
  pageStatus(slot,(navigator.onLine?'Could not load ':'Offline · page not saved: ')+label+'.',true);
  sizePage();renderMarks();
 }
 function start(){
  if(!active())return;
  if(!src){fail();return;}
  const image=new Image();
  image.id=slot.img;image.alt='Quran '+label;image.draggable=false;
  image.decoding='async';image.fetchPriority='high';
  let settled=false;
  const cancel=()=>{
   clearTimeout(timer);
   image.onload=null;image.onerror=null;image.removeAttribute('src');
   settled=true;
  };
  const failed=()=>{
   if(settled)return;
   cancel();slot.cancel=null;
   if(!active())return;
   if(!asset.file&&navigator.onLine&&attempt<2){
    attempt++;
    pageStatus(slot,'Retrying '+label+'…',false);
    const delay=setTimeout(start,attempt===1?500:1400);
    slot.cancel=()=>clearTimeout(delay);
   }else fail();
  };
  const timer=setTimeout(failed,45000);
  slot.cancel=cancel;
  image.onload=()=>{
   if(settled||!active())return;
   settled=true;clearTimeout(timer);image.onload=null;image.onerror=null;slot.cancel=null;
   if(!image.naturalWidth||!image.naturalHeight){fail();return;}
   // Only reveal the image and its matching marks together.
   $(slot.img).replaceWith(image);slot.ready=true;slot.failed=false;
   slot.ratio=image.naturalWidth/image.naturalHeight;
   $(slot.marks).hidden=false;pageStatus(slot,'',false);
   warmSeen(asset.src);sizePage();renderMarks();schedulePreload();
  };
  image.onerror=failed;
  if(!asset.file&&(attempt||force)&&navigator.onLine){
   const retryURL=new URL(src,document.baseURI);
   retryURL.searchParams.set('hifz_retry',String(Date.now())+'-'+attempt);
   image.src=retryURL.href;
  }else image.src=src;
 }
 start();
}
for(const slot of Object.values(readerSlots)){
 $(slot.status).querySelector('button').onclick=()=>{if(slot.loc&&slot.key)loadPageSlot(slot,slot.loc,true);};
}
window.addEventListener('online',()=>{
 for(const slot of Object.values(readerSlots))if(slot.failed&&slot.loc&&slot.key)loadPageSlot(slot,slot.loc,true);
 schedulePreload();
});
// Warm the next two scans (one request at a time) after the current page
// is displayed. On data-saver or a very slow connection only warm one.
function schedulePreload(){
 clearTimeout(preloadTimer);preloadQueue=[];
 if(!readerSlots.primary.ready||(spreadLocation&&!readerSlots.spread.ready)||!navigator.onLine)return;
 const current={j:juz,p:page},pair=spreadLocation?spreadPair(current):null;
 const forward=pair?.partner&&!pair.primaryOnLeft?pair.partner:current;
 const back=pair?.partner&&pair.primaryOnLeft?pair.partner:current;
 const first=adjacentPage(forward,1),second=first&&adjacentPage(first,1),previous=adjacentPage(back,-1);
 const conn=navigator.connection,limited=conn?.saveData||/2g/.test(conn?.effectiveType||'');
 const targets=limited?[first]:[first,second,previous];
 preloadQueue=targets.filter(Boolean).map(pageAsset).map(a=>a.src).filter(src=>src&&!warmPages.has(src));
 preloadTimer=setTimeout(runPreload,180);
}
function runPreload(){
 if(preloadJob||!readerSlots.primary.ready||(spreadLocation&&!readerSlots.spread.ready)||!navigator.onLine)return;
 const src=preloadQueue.shift();
 if(!src)return;
 if(warmPages.has(src)){runPreload();return;}
 const image=new Image();image.fetchPriority='low';image.decoding='async';
 const finish=ok=>{
  clearTimeout(timer);image.onload=null;image.onerror=null;
  if(ok)warmSeen(src);else image.removeAttribute('src');
  preloadJob=null;
  runPreload();
 };
 const timer=setTimeout(()=>finish(false),45000);
 preloadJob={image,src};image.onload=()=>finish(true);image.onerror=()=>finish(false);
 image.src=src;
}
function syncSpread(){
 const current={j:juz,p:page},pair=landscapeQuery.matches?spreadPair(current):null;
 const loc=pair?.partner||null,wrap=$('pageWrap2');
 $('stage').classList.toggle('primary-on-left',!!loc&&pair.primaryOnLeft);
 $('stage').classList.toggle('two-page-spread',!!loc);
 const key=loc?pageAsset(loc).key:'';
 if(key!==spreadKey){
  spreadKey=key;spreadLocation=loc;
  wrap.hidden=!loc;
  if(loc)loadPageSlot(readerSlots.spread,loc);
  else stopPageLoad(readerSlots.spread);
  renderMarks();
  schedulePreload();
 }
 $('next').disabled=!turnTarget(current,1);
 $('prev').disabled=!turnTarget(current,-1);
 $('pageNum').title=loc?(pair.primaryOnLeft?'Left page; right page: Juz ':'Right page; left page: Juz ')+loc.j+' · '+loc.p:'Page number';
}
function renderReader(){
 clearTimeout(preloadTimer);preloadQueue=[];
 $('readerTitle').textContent='Juz '+juz;
 $('pageNum').value=page;$('pageNum').max=count();$('pageCount').textContent=count();
 const loc={j:juz,p:page},asset=pageAsset(loc);
 $('filename').textContent='Juz_'+juz+'_page_'+String(page).padStart(2,'0')+' · '+(asset.name||'');
 loadPageSlot(readerSlots.primary,loc);
 $('stage').scrollTop=0;$('stage').scrollLeft=0;
 sizePage();renderMarks();renderQuickTrack();schedulePreload();
}
function sizePage(){
 syncSpread();
 const img=$('pageImg'),stage=$('stage');if(!stage.clientWidth)return;
 const w=Math.max(60,stage.clientWidth-4),h=Math.max(60,stage.clientHeight-4),ratio=readerSlots.primary.ratio;
 const reader=$('reader'),focused=reader.classList.contains('focus-reading'),clean=focused&&(reader.classList.contains('pseudo-full')||!!document.fullscreenElement);
 if(spreadLocation){
  const r2=readerSlots.spread.ratio;
  const baseHeight=clean||data.view==='fit'||focused?Math.min(h,(w-4)/(ratio+r2)):data.view==='width'?(w-4)/(ratio+r2):(img.naturalHeight||h);
  $('pageWrap').style.width=Math.round(baseHeight*ratio*zoom)+'px';
  $('pageWrap2').style.width=Math.round(baseHeight*r2*zoom)+'px';
  $('pageWrap2').style.minHeight=Math.round(baseHeight*zoom)+'px';
 }else{
  const base=clean?Math.min(w,h*ratio):focused?Math.max(w,h*ratio):data.view==='width'?w:data.view==='actual'?(img.naturalWidth||w):Math.min(w,h*ratio);
  $('pageWrap').style.width=Math.round(base*zoom)+'px';
 }
 syncSwipeTouchAction();
}
function updateCounts(){const all=data.marks.filter(m=>isMistakeMark(m)&&markInEdition(m)).length,j=data.marks.filter(m=>isMistakeMark(m)&&markInEdition(m)&&m.j===juz).length;$('totalBadge').textContent=all;$('juzMistakes').textContent=`${j} mistakes`;$('pageMistakes').textContent=`${currentMarks().length} mistakes`;$('progressMistakes').textContent=`Total mistakes: ${all}`;$('reviewHint').hidden=!data.marks.some(m=>isMistakeMark(m)&&markInEdition(m)&&m.j===juz&&stale(m))}
function renderMarks(){
 const roots=[[$('marks'),{j:juz,p:page}],[$('marks2'),spreadLocation]];
 for(const [root,loc] of roots){
  root.replaceChildren();root.classList.toggle('interactive',mode!=='read');
  if(!loc||!(root===$('marks')?readerSlots.primary.ready:readerSlots.spread.ready))continue;
  for(const m of data.marks.filter(m=>markInEdition(m)&&m.j===loc.j&&m.p===loc.p)){
   const b=button('',e=>{e.stopPropagation();if(mode==='erase'){removeMark(m.id);return}if(m.type==='mutashabihat')openMutash(m);else openMark(m)},'mark'+(m.type==='mutashabihat'?' mutash-marker':'')+(stale(m)?' stale':''));
   b.style.left=m.x+'%';b.style.top=m.y+'%';b.title=m.type==='mutashabihat'?(m.note||'Mutashabihat'):(m.note||'Mistake');b.setAttribute('aria-label',(m.type==='mutashabihat'?'Mutashabihat: ':'')+(stale(m)?'Needs review: ':'')+(m.note||'Mistake'));
   if(m.id===selectedMistake){b.style.outline='4px solid #ffb000';b.style.boxShadow='0 0 0 9px rgba(255,190,0,.45)';b.style.zIndex='5';b.dataset.revisionSelected='true'}
   root.append(b);
  }
 }
 updateCounts();updateRevisionNav();
 const selected=$('stage').querySelector('[data-revision-selected]');
 if(selected&&!spreadLocation)requestAnimationFrame(()=>{if(selected.isConnected)selected.scrollIntoView({block:'nearest',inline:'nearest'})});
}
function newMark(e){
 const root=e.currentTarget,loc=root===$('marks2')?spreadLocation:{j:juz,p:page};
 if(!['mark','mutashabihat'].includes(mode)||e.target!==root||!loc||!(root===$('marks')?readerSlots.primary.ready:readerSlots.spread.ready))return;
 const r=root.getBoundingClientRect();if(!r.width||!r.height)return;
 const m={id:globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random(),type:mode==='mutashabihat'?'mutashabihat':'mistake',j:loc.j,p:loc.p,edition,x:100*(e.clientX-r.left)/r.width,y:100*(e.clientY-r.top)/r.height,note:'',version:version(loc.j),time:new Date().toISOString()};
 document.dispatchEvent(new CustomEvent('mistake-created',{detail:m}));
 data.marks.push(m);undoAction={type:'add',id:m.id};const saved=save();renderMarks();renderLibrary();if(m.type==='mutashabihat'){openMutash(m);$('mutashSaveStatus').textContent=saved?'Marker saved. Add your reference and notes.':'Marker added; save may need retry.';}else{openMark(m);markStatus(saved?'Mistake saved. Add a note if you wish.':'Not saved to this browser. Try Save again or download a backup.',!saved)}
}
function removeMark(id){const m=data.marks.find(x=>x.id===id);if(!m)return;data.marks=data.marks.filter(x=>x.id!==id);undoAction={type:'delete',mark:m};save();renderMarks();renderLibrary();if($('listDialog').open)renderMistakeList();toast('Mistake removed. Undo is available.')}
function markStatus(message='',error=false){const status=$('markSaveStatus');status.textContent=message;status.classList.toggle('warning',error);status.hidden=!message}

/* Rich mistake notes: plain text remains available for old clients, search and tooltips.
   Only the supported colour/highlight markup is ever restored from storage. */
const noteOriginal=$('note'), noteEditor=el('div','mistake-rich-note');
noteEditor.id='note';noteEditor.contentEditable='true';noteEditor.dir='auto';noteEditor.lang='';
noteEditor.setAttribute('role','textbox');noteEditor.setAttribute('aria-multiline','true');
noteEditor.setAttribute('aria-label','Mistake note');noteEditor.setAttribute('data-placeholder','What do you need to revise?');
const noteTools=el('div','mistake-note-tools');noteTools.setAttribute('role','toolbar');noteTools.setAttribute('aria-label','Note formatting');
const noteLabel=noteOriginal.parentElement;noteLabel.replaceWith(el('div','mistake-note-label','Note (optional)'),noteTools,noteEditor);
const verseLabel=el('div','mistake-verse-picker');
verseLabel.append(el('label','','Mistaken verse (optional)'));
const verseSurah=el('select');verseSurah.id='mistakeSurah';verseSurah.setAttribute('aria-label','Surah');
const verseAyah=el('select');verseAyah.id='mistakeAyah';verseAyah.setAttribute('aria-label','Ayah');
verseLabel.append(verseSurah,verseAyah);
const verseInput=el('input');verseInput.type='hidden';verseInput.id='mistakeVerseRef';verseLabel.append(verseInput);
noteTools.previousElementSibling.before(verseLabel);
const verseCounts=[7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
function normalizeVerseRef(raw){
 const v=String(raw||'').trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
 if(!v)return '';
 const m=/^(\d{1,3})\s*:\s*(\d{1,3})$/.exec(v);
 if(!m||+m[1]<1||+m[1]>114||+m[2]<1||+m[2]>verseCounts[+m[1]-1])return null;
 return +m[1]+':'+ +m[2];
}
function previousVerseRef(ref){const [surah,ayah]=ref.split(':').map(Number);return ayah>1?surah+':'+(ayah-1):surah>1?(surah-1)+':'+verseCounts[surah-2]:'';}
const surahNames=['Al-Fatihah','Al-Baqarah','Aal-E-Imran','An-Nisa','Al-Maidah','Al-Anam','Al-Araf','Al-Anfal','At-Tawbah','Yunus','Hud','Yusuf','Ar-Rad','Ibrahim','Al-Hijr','An-Nahl','Al-Isra','Al-Kahf','Maryam','Ta-Ha','Al-Anbiya','Al-Hajj','Al-Muminun','An-Nur','Al-Furqan','Ash-Shuara','An-Naml','Al-Qasas','Al-Ankabut','Ar-Rum','Luqman','As-Sajdah','Al-Ahzab','Saba','Fatir','Ya-Sin','As-Saffat','Sad','Az-Zumar','Ghafir','Fussilat','Ash-Shura','Az-Zukhruf','Ad-Dukhan','Al-Jathiyah','Al-Ahqaf','Muhammad','Al-Fath','Al-Hujurat','Qaf','Adh-Dhariyat','At-Tur','An-Najm','Al-Qamar','Ar-Rahman','Al-Waqiah','Al-Hadid','Al-Mujadilah','Al-Hashr','Al-Mumtahanah','As-Saff','Al-Jumuah','Al-Munafiqun','At-Taghabun','At-Talaq','At-Tahrim','Al-Mulk','Al-Qalam','Al-Haqqah','Al-Maarij','Nuh','Al-Jinn','Al-Muzzammil','Al-Muddaththir','Al-Qiyamah','Al-Insan','Al-Mursalat','An-Naba','An-Naziat','Abasa','At-Takwir','Al-Infitar','Al-Mutaffifin','Al-Inshiqaq','Al-Buruj','At-Tariq','Al-Ala','Al-Ghashiyah','Al-Fajr','Al-Balad','Ash-Shams','Al-Layl','Ad-Duha','Ash-Sharh','At-Tin','Al-Alaq','Al-Qadr','Al-Bayyinah','Az-Zalzalah','Al-Adiyat','Al-Qariah','At-Takathur','Al-Asr','Al-Humazah','Al-Fil','Quraysh','Al-Maun','Al-Kawthar','Al-Kafirun','An-Nasr','Al-Masad','Al-Ikhlas','Al-Falaq','An-Nas'];
const juzSurahRanges=[[1,2],[2,2],[2,3],[3,4],[4,4],[4,5],[5,6],[6,7],[7,8],[8,9],[9,11],[11,12],[12,14],[15,16],[17,18],[18,20],[21,22],[23,25],[25,27],[27,29],[29,33],[33,36],[36,39],[39,41],[41,45],[46,51],[51,57],[58,66],[67,77],[78,114]];
function refreshAyahOptions(selected=1){
 const n=Number(verseSurah.value)||1;verseAyah.replaceChildren();
 for(let a=1;a<=verseCounts[n-1];a++){const o=el('option','',String(a));o.value=String(a);verseAyah.append(o);}
 verseAyah.value=String(Math.min(verseCounts[n-1],Math.max(1,Number(selected)||1)));
 syncVerseRef();
}
function syncVerseRef(){verseInput.value=verseSurah.value&&verseAyah.value?verseSurah.value+':'+verseAyah.value:'';}
function refreshSurahOptions(juzNumber=1,selectedRef=''){
 const [first,last]=juzSurahRanges[Math.min(30,Math.max(1,Number(juzNumber)||1))-1]||[1,114];
 const parsed=normalizeVerseRef(selectedRef)||'';
 const selectedSurah=parsed?Number(parsed.split(':')[0]):first;
 verseSurah.replaceChildren();
 for(let n=first;n<=last;n++){const o=el('option','',n+'. '+surahNames[n-1]);o.value=String(n);verseSurah.append(o);}
 verseSurah.value=String(selectedSurah>=first&&selectedSurah<=last?selectedSurah:first);
 const selectedAyah=parsed&&Number(parsed.split(':')[0])===Number(verseSurah.value)?Number(parsed.split(':')[1]):1;
 refreshAyahOptions(selectedAyah);
}
verseSurah.addEventListener('change',()=>refreshAyahOptions(1));
verseAyah.addEventListener('change',syncVerseRef);

let noteFontSize=24;
function validNoteSize(v){return Number.isFinite(Number(v))?Math.min(40,Math.max(12,Number(v))):24;}
const sizeReadout=el('span','','24 px');sizeReadout.style.cssText='align-self:center;font-size:12px';
let noteDirection='auto';
const directionButton=button('العربية RTL',()=>{
 rememberNoteSelection();
 noteDirection=noteDirection==='rtl'?'auto':'rtl';
 noteEditor.dir=noteDirection;
 noteEditor.lang=noteDirection==='rtl'?'ar':'';
 directionButton.textContent=noteDirection==='rtl'?'Auto direction':'العربية RTL';
 directionButton.setAttribute('aria-pressed',String(noteDirection==='rtl'));
 noteEditor.focus();
});
directionButton.type='button';directionButton.title='Toggle Arabic right-to-left writing; toggle again for automatic mixed-language direction';
directionButton.setAttribute('aria-label',directionButton.title);
directionButton.setAttribute('aria-pressed','false');
noteTools.append(directionButton);
function applyNoteSize(v){noteFontSize=validNoteSize(v);noteEditor.style.setProperty('font-size',noteFontSize+'px','important');sizeReadout.textContent=noteFontSize+' px';}
for(const [label,delta,desc] of [['A−',-2,'Decrease note font'],['A+',2,'Increase note font']]){
 const b=button(label,()=>applyNoteSize(noteFontSize+delta));b.type='button';b.title=desc;b.setAttribute('aria-label',desc);b.addEventListener('pointerdown',e=>{rememberNoteSelection();e.preventDefault();});noteTools.append(b);
}
noteTools.append(sizeReadout);
const noteCSS=el('style');
noteCSS.textContent='.mistake-note-label{font-weight:700;margin:8px 0 4px}.mistake-note-tools{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px}.mistake-note-tools button{min-height:40px;padding:5px 10px;font-size:15px;font-weight:700;border:1px solid #94a3b8;background:white;color:black;border-radius:7px}.mistake-note-tools button:focus-visible,.mistake-rich-note:focus-visible{outline:2px solid #2563eb;outline-offset:2px}.mistake-rich-note,.mistake-note-preview{font-family:"Noto Naskh Arabic","Noto Sans Arabic","Traditional Arabic",Arial,sans-serif;font-size:24px!important;font-weight:700;line-height:1.8;color:#000;background:#fff;white-space:pre-wrap;overflow-wrap:anywhere;text-align:start;unicode-bidi:plaintext}.mistake-rich-note{min-height:130px;max-height:32dvh;overflow:auto;border:1px solid #94a3b8;border-radius:9px;padding:10px;caret-color:#000}.mistake-rich-note:empty:before{content:attr(data-placeholder);color:#64748b;font-size:15px;font-weight:400;pointer-events:none}.mistake-note-preview{display:block;margin:4px 0;padding:4px 6px;border-radius:5px;font-size:22px!important}.mistake-note-preview span{font:inherit}';
noteCSS.textContent+='.mistake-verse-picker{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:8px 0}.mistake-verse-picker>label{grid-column:1/-1;font-weight:700}.mistake-verse-picker select{width:100%;min-width:0;min-height:42px;padding:7px;border:1px solid #94a3b8;border-radius:7px;background:#fff;color:#111;font-size:15px}';
document.head.append(noteCSS);
const notePalette={'black':'#000000','#000':'#000000','#000000':'#000000','rgb(0,0,0)':'#000000','red':'#b91c1c','#b91c1c':'#b91c1c','rgb(185,28,28)':'#b91c1c','green':'#166534','#15803d':'#166534','rgb(21,128,61)':'#166534','#166534':'#166534','rgb(22,101,52)':'#166534','purple':'#6b21a8','#6b21a8':'#6b21a8','rgb(107,33,168)':'#6b21a8'};
const noteYellow='#ffff00',noteGreen='#c8f7c5',noteBlue='#cce8ff';
const noteHighlights={'yellow':noteYellow,'#ffff00':noteYellow,'rgb(255,255,0)':noteYellow,'#c8f7c5':noteGreen,'rgb(200,247,197)':noteGreen,'#cce8ff':noteBlue,'rgb(204,232,255)':noteBlue};
function safeNoteMarkup(source){
 const input=document.createElement('template');input.innerHTML=String(source||'');
 const output=document.createElement('div');
 const walk=(node,parent)=>{
  if(node.nodeType===3){parent.append(document.createTextNode(node.data));return;}
  if(node.nodeType!==1)return;
  const tag=node.tagName.toLowerCase();if(['script','style','iframe','object','svg','math','img','video','audio','link','meta'].includes(tag))return;
  if(tag==='br'){parent.append(el('br'));return;}
  const out=el(tag==='div'||tag==='p'?'div':'span');
  const colour=String(node.style?.color||node.getAttribute('color')||'').toLowerCase().replace(/\s/g,'');
  const bg=String(node.style?.backgroundColor||'').toLowerCase().replace(/\s/g,'');
  if(Object.prototype.hasOwnProperty.call(notePalette,colour))out.style.color=notePalette[colour];
  if(Object.prototype.hasOwnProperty.call(noteHighlights,bg))out.style.backgroundColor=noteHighlights[bg];
  else if(tag==='mark')out.style.backgroundColor=noteYellow;
  if(['transparent','rgba(0,0,0,0)','#ffffff','rgb(255,255,255)','white'].includes(bg))out.style.backgroundColor='transparent';
  for(const child of node.childNodes)walk(child,out);
  if(out.tagName==='SPAN'&&!out.getAttribute('style'))parent.append(...out.childNodes);else parent.append(out);
 };
 for(const child of input.content.childNodes)walk(child,output);
 return output.innerHTML;
}
let savedNoteSelection=null;
function rememberNoteSelection(){
 const sel=window.getSelection();if(sel?.rangeCount&&noteEditor.contains(sel.anchorNode)&&noteEditor.contains(sel.focusNode))savedNoteSelection=sel.getRangeAt(0).cloneRange();
}
document.addEventListener('selectionchange',rememberNoteSelection);
function noteCommand(command,value){
 rememberNoteSelection();noteEditor.focus();
 const sel=window.getSelection();
 if(savedNoteSelection&&noteEditor.contains(savedNoteSelection.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(savedNoteSelection);}
 else if(!noteEditor.contains(sel.anchorNode)){const range=document.createRange();range.selectNodeContents(noteEditor);range.collapse(false);sel.removeAllRanges();sel.addRange(range);}
 document.execCommand('styleWithCSS',false,true);
 if(command==='hiliteColor'&&!document.execCommand(command,false,value))document.execCommand('backColor',false,value);
 else if(command!=='hiliteColor')document.execCommand(command,false,value);
 rememberNoteSelection();
}
for(const [label,command,value,style,description] of [
 ['Black','foreColor','#000000','color:#000','Black text (default)'],
 ['Red','foreColor','#b91c1c','color:#b91c1c','Red text'],
 ['Green','foreColor','#166534','color:#166534','Dark green text'],
 ['Purple','foreColor','#6b21a8','color:#6b21a8','Deep purple text'],
 ['Yellow','hiliteColor',noteYellow,'background:'+noteYellow+';color:#000','Yellow highlight'],
 ['Light green','hiliteColor',noteGreen,'background:'+noteGreen+';color:#000','Light green highlight'],
 ['Light blue','hiliteColor',noteBlue,'background:'+noteBlue+';color:#000','Light blue highlight'],
 ['Clear highlight','hiliteColor','transparent','color:#000','Remove highlight']
]){
 const b=button(label,()=>noteCommand(command,value));b.type='button';b.style.cssText=style;b.title=description;b.setAttribute('aria-label',description);
 b.addEventListener('pointerdown',e=>{rememberNoteSelection();e.preventDefault();});noteTools.append(b);
}
noteEditor.addEventListener('paste',e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData?.getData('text/plain')||'');});
noteEditor.addEventListener('drop',e=>e.preventDefault());
function loadMistakeNote(m){
 savedNoteSelection=null;
 noteDirection=m.noteDirection==='rtl'?'rtl':'auto';noteEditor.dir=noteDirection;noteEditor.lang=noteDirection==='rtl'?'ar':'';directionButton.textContent=noteDirection==='rtl'?'Auto direction':'العربية RTL';directionButton.setAttribute('aria-pressed',String(noteDirection==='rtl'));
 refreshSurahOptions(m.j,m.verseRef??m.ayahRef??'');
 applyNoteSize(m.noteFontSize??24);
 if(m.noteRich?.text===(m.note||'')&&typeof m.noteRich.html==='string')noteEditor.innerHTML=safeNoteMarkup(m.noteRich.html);
 else noteEditor.textContent=m.note||'';
}
function storeMistakeNote(m){
 const ref=normalizeVerseRef(verseInput.value);
 if(ref===null){markStatus('Enter a valid Surah:verse reference, for example 2:30, or leave it empty.',true);verseInput.focus();return false;}
 m.verseRef=ref;
 m.noteFontSize=noteFontSize;
 m.noteDirection=noteDirection;
 m.note=noteEditor.innerText;
 m.noteRich={text:m.note,html:safeNoteMarkup(noteEditor.innerHTML)};
 return true;
}
function mistakeNotePreview(m){
 const preview=el('small','mistake-note-preview');preview.dir='auto';if(m.noteFontSize!=null)preview.style.setProperty('font-size',validNoteSize(m.noteFontSize)+'px','important');
 if(m.noteRich?.text===(m.note||'')&&typeof m.noteRich.html==='string'&&m.note)preview.innerHTML=safeNoteMarkup(m.noteRich.html);
 else preview.textContent=m.note||'No note';
 return preview;
}

// The note stays in the top layer, but its header can be dragged over the Quran.
const floatingMarkDialog=$('mistakeDialog');
const markDragHandle=$('markDragHandle');
let markDrag=null;
function markViewport(){
 const v=window.visualViewport;
 return {left:v?.offsetLeft||0,top:v?.offsetTop||0,width:v?.width||innerWidth,height:v?.height||innerHeight};
}
function moveMarkDialog(x,y){
 const v=markViewport(),r=floatingMarkDialog.getBoundingClientRect(),pad=6;
 const minX=v.left+pad,minY=v.top+pad;
 const maxX=Math.max(minX,v.left+v.width-r.width-pad);
 const maxY=Math.max(minY,v.top+v.height-r.height-pad);
 floatingMarkDialog.style.left=Math.max(minX,Math.min(x,maxX))+'px';
 floatingMarkDialog.style.top=Math.max(minY,Math.min(y,maxY))+'px';
 floatingMarkDialog.style.right='auto';floatingMarkDialog.style.bottom='auto';floatingMarkDialog.style.margin='0';
}
function resetMarkDialog(){
 for(const key of ['left','top','right','bottom','margin'])floatingMarkDialog.style.removeProperty(key);
}
function clampMarkDialog(){
 if(floatingMarkDialog.open&&floatingMarkDialog.style.left){const r=floatingMarkDialog.getBoundingClientRect();moveMarkDialog(r.left,r.top);}
}
const markHeading=floatingMarkDialog.querySelector('.heading');
markHeading.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0||e.target.closest('[data-close]'))return;
 const r=floatingMarkDialog.getBoundingClientRect();
 markDrag={id:e.pointerId,x:e.clientX-r.left,y:e.clientY-r.top};
 markHeading.setPointerCapture(e.pointerId);e.preventDefault();
});
markHeading.addEventListener('pointermove',e=>{if(markDrag?.id===e.pointerId)moveMarkDialog(e.clientX-markDrag.x,e.clientY-markDrag.y);});
for(const name of ['pointerup','pointercancel','lostpointercapture'])markHeading.addEventListener(name,e=>{if(markDrag?.id===e.pointerId)markDrag=null;});
markDragHandle.addEventListener('keydown',e=>{
 const dx=e.key==='ArrowLeft'?-16:e.key==='ArrowRight'?16:0,dy=e.key==='ArrowUp'?-16:e.key==='ArrowDown'?16:0;
 if(e.key==='Home'){e.preventDefault();resetMarkDialog();return;}
 if(dx||dy){e.preventDefault();const r=floatingMarkDialog.getBoundingClientRect();moveMarkDialog(r.left+dx,r.top+dy);}
});
floatingMarkDialog.addEventListener('close',()=>{markDrag=null;});
window.addEventListener('resize',clampMarkDialog);
window.visualViewport?.addEventListener('resize',clampMarkDialog);
window.visualViewport?.addEventListener('scroll',clampMarkDialog);
if(typeof ResizeObserver!=='undefined')new ResizeObserver(clampMarkDialog).observe(floatingMarkDialog);


/* Mutashabihat markers use a distinct record type and a dedicated note dialog. */
const mutashCurrentSurah=$('mutashCurrentSurah'),mutashCurrentAyah=$('mutashCurrentAyah'),mutashRelatedSurah=$('mutashRelatedSurah'),mutashRelatedAyah=$('mutashRelatedAyah');
function fillMutashSurahs(select,j,all=false,selected=1){select.replaceChildren();const [first,last]=all?[1,114]:(juzSurahRanges[Math.max(1,Math.min(30,j))-1]||[1,114]);for(let n=first;n<=last;n++){const o=el('option','',n+'. '+surahNames[n-1]);o.value=String(n);select.append(o);}select.value=String(Math.max(first,Math.min(last,Number(selected)||first)));}
function fillMutashAyahs(select,surah,selected=1){select.replaceChildren();for(let a=1;a<=verseCounts[Number(surah)-1];a++){const o=el('option','','Ayah '+a);o.value=String(a);select.append(o);}select.value=String(Math.max(1,Math.min(verseCounts[Number(surah)-1],Number(selected)||1)));}
mutashCurrentSurah.onchange=()=>{fillMutashAyahs(mutashCurrentAyah,mutashCurrentSurah.value,1);renderMutashVerseText();};
mutashRelatedSurah.onchange=()=>{fillMutashAyahs(mutashRelatedAyah,mutashRelatedSurah.value,1);renderMutashVerseText();};
mutashCurrentAyah.onchange=renderMutashVerseText;mutashRelatedAyah.onchange=renderMutashVerseText;
let mutashVerseRequest=0;const mutashVerseCache=new Map();
async function getMutashVerse(surah,ayah){const key=surah+':'+ayah;if(mutashVerseCache.has(key))return mutashVerseCache.get(key);const response=await fetch('https://api.alquran.cloud/v1/ayah/'+key+'/quran-uthmani');if(!response.ok)throw Error('Verse lookup failed');const json=await response.json();if(json.code!==200||!json.data?.text)throw Error('Verse text unavailable');mutashVerseCache.set(key,json.data.text);return json.data.text;}
async function renderMutashVerseText(){const request=++mutashVerseRequest,root=$('mutashVerseText'),currentSurah=Number(mutashCurrentSurah.value),currentAyah=Number(mutashCurrentAyah.value),relatedSurah=Number(mutashRelatedSurah.value),relatedAyah=Number(mutashRelatedAyah.value);root.replaceChildren();root.append(el('p','mutash-verse-loading','Loading recorded Quran verses…'));try{const [currentText,relatedText]=await Promise.all([getMutashVerse(currentSurah,currentAyah),getMutashVerse(relatedSurah,relatedAyah)]);if(request!==mutashVerseRequest)return;root.replaceChildren();const current=el('section','mutash-verse-card current'),related=el('section','mutash-verse-card related');current.append(el('strong','mutash-verse-heading','Current Ayah · '+surahNames[currentSurah-1]+' '+currentAyah),el('p','mutash-verse-arabic',currentText));related.append(el('strong','mutash-verse-heading','Recorded Mutashabihat · '+surahNames[relatedSurah-1]+' '+relatedAyah),el('p','mutash-verse-arabic',relatedText));root.append(current,related);}catch{if(request!==mutashVerseRequest)return;root.replaceChildren(el('p','mutash-verse-loading','Could not load the Arabic verse text. Check your internet connection; your saved Surah/Ayah reference and note are still available.'));}}
function openMutash(m){currentMark=m.id;selectedMistake=m.id;fillMutashSurahs(mutashCurrentSurah,m.j,false,m.currentSurah||juzSurahRanges[m.j-1]?.[0]||1);fillMutashAyahs(mutashCurrentAyah,mutashCurrentSurah.value,m.currentAyah||1);fillMutashSurahs(mutashRelatedSurah,1,true,m.relatedSurah||1);fillMutashAyahs(mutashRelatedAyah,mutashRelatedSurah.value,m.relatedAyah||1);$('mutashNote').value=m.note||'';$('mutashLocation').textContent='Marker location: Page '+m.p;$('mutashSaveStatus').textContent='';modal('mutashDialog');renderMutashVerseText();}
function renderCurrentJuzMutash(){const root=$('currentJuzMutashList');root.replaceChildren();const rows=data.marks.filter(m=>m.type==='mutashabihat'&&markInEdition(m)&&Number(m.j)===juz).sort((a,b)=>a.p-b.p||a.y-b.y||a.x-b.x);$('currentJuzMutashTitle').textContent='Juz '+juz+' Mutashabihat ('+rows.length+')';if(!rows.length){root.append(el('p','small','No Mutashabihat markers saved in this Juz yet.'));return;}for(const m of rows){const row=el('div','list-row'),go=button('',()=>{close('currentJuzMutashDialog');openMutash(m)},'go');go.append(el('strong','', 'Page '+m.p+' · '+(m.currentSurah?surahNames[m.currentSurah-1]+' '+(m.currentAyah||''):'Reference not set')),el('small','',m.note||'Open Mutashabihat note'));row.append(go);root.append(row);}}
$('currentJuzMutashBtn').onclick=()=>{renderCurrentJuzMutash();modal('currentJuzMutashDialog')};
$('saveMutash').onclick=()=>{const m=data.marks.find(x=>x.id===currentMark&&x.type==='mutashabihat');if(!m)return;m.currentSurah=Number(mutashCurrentSurah.value);m.currentAyah=Number(mutashCurrentAyah.value);m.relatedSurah=Number(mutashRelatedSurah.value);m.relatedAyah=Number(mutashRelatedAyah.value);m.note=$('mutashNote').value;if(!save()){$('mutashSaveStatus').textContent='Could not save. Your note remains open; please try again.';return;}renderMarks();renderLibrary();close('mutashDialog');toast('Mutashabihat note saved');};
$('deleteMutash').onclick=()=>{const m=data.marks.find(x=>x.id===currentMark&&x.type==='mutashabihat');if(m){removeMark(m.id);close('mutashDialog');if($('currentJuzMutashDialog').open)renderCurrentJuzMutash()}};
function openMark(m){markStatus();selectedMistake=m.id;currentMark=m.id;updateRevisionNav();$('mistakeLocation').textContent=`Juz ${m.j} · Page ${m.p}${stale(m)?' · Position needs review':''}`;loadMistakeNote(m);document.dispatchEvent(new CustomEvent('mistake-opened',{detail:m}));$('reviewActions').hidden=!stale(m);$('movePage').max=count(m.j);$('movePage').value=Math.min(m.p,count(m.j));modal('mistakeDialog');clampMarkDialog()}
let revisionScope='all', selectedMistake=null;
const prevMistake=button('← Previous mistake',()=>stepMistake(-1)), revisionStatus=el('span','',''), noteButton=button('View / edit note',()=>{const m=data.marks.find(m=>m.id===selectedMistake);if(m)openMark(m)}), listButton=button('Mistake list',()=>{renderMistakeList();modal('listDialog')});
$('nextMistake').before(prevMistake);$('nextMistake').after(revisionStatus,noteButton,listButton);
function revisionList(scope=revisionScope){return data.marks.filter(m=>isMistakeMark(m)&&markInEdition(m)&&(scope==='all'||(scope==='review'&&stale(m))||Number(scope)===m.j)).sort((a,b)=>a.j-b.j||a.p-b.p||a.y-b.y||b.x-a.x)}
// Reader arrows always traverse the current edition in Quran order; list filters affect only the list.
function activeMistakeIndex(ms){
 return ms.findIndex(m=>m.id===selectedMistake&&((m.j===juz&&Math.min(m.p,count(m.j))===page)||(spreadLocation&&m.j===spreadLocation.j&&Math.min(m.p,count(m.j))===spreadLocation.p)));
}
function mistakeTarget(ms,dir,currentJuz,index){
 if(index>=0)return ms[index+dir]||null;
 // A newly opened Juz starts at its first mistake (Next) or last mistake (Last).
 // If it has no marks, find the nearest marked Juz in the requested direction.
 if(dir>0)return ms.find(m=>m.j>=currentJuz)||null;
 for(let i=ms.length-1;i>=0;i--)if(ms[i].j<=currentJuz)return ms[i];
 return null;
}
function updateRevisionNav(){
 const ms=revisionList('all'),i=activeMistakeIndex(ms);
 prevMistake.disabled=!mistakeTarget(ms,-1,juz,i);
 $('nextMistake').disabled=!mistakeTarget(ms,1,juz,i);
 noteButton.disabled=i<0;
 const activeJuz=i>=0?ms[i].j:juz,own=ms.filter(m=>m.j===activeJuz);
 revisionStatus.textContent='Juz '+activeJuz+' · '+(i>=0?'Mistake '+(own.findIndex(m=>m.id===selectedMistake)+1)+' of '+own.length:own.length+' mistakes');
}
function focusMistake(m){
 if(innerWidth<=800)$('library').hidden=true;
 goto(m.j,m.p,true,m.id);
 if(m.p>count(m.j))toast('Original page no longer exists. Use View / edit note to relocate this mistake.');
}
function stepMistake(dir){
 const ms=revisionList('all'),target=mistakeTarget(ms,dir,juz,activeMistakeIndex(ms));
 if(target)focusMistake(target);else toast(ms.length?(dir>0?'No further mistakes':'No earlier mistakes'):'No mistakes recorded');
}
function removeJuzMistakes(j){if(!Number.isInteger(j)||j<1||j>30)return;const match=m=>isMistakeMark(m)&&markInEdition(m)&&m.j===j,removed=data.marks.filter(match);if(!removed.length)return;if(!confirm(`Delete all ${removed.length} mistake marks and notes in Juz ${j} of this Quran edition?${cloudSession?' This will also sync to your other devices.':''} Reading progress and recordings will not be affected.`))return;const before=data.marks;data.marks=before.filter(m=>!match(m));if(!save()){data.marks=before;return;}undoAction={type:'deleteJuz',marks:removed};if(removed.some(m=>m.id===selectedMistake))selectedMistake=null;if(removed.some(m=>m.id===currentMark))currentMark=null;renderMarks();renderLibrary();renderMistakeList();toast(`Deleted ${removed.length} mistakes from Juz ${j}. Undo is available.`);}
function renderMistakeList(){exportStatus.textContent='';const sel=$('mistakeFilter');sel.replaceChildren();for(const [value,label] of [['all','All Juz'],...range(30).map(j=>[String(j),'Juz '+j+' ('+data.marks.filter(m=>isMistakeMark(m)&&markInEdition(m)&&m.j===j).length+')']),['review','Needs review']]){const o=el('option','',label);o.value=value;sel.append(o)}if(![...sel.options].some(o=>o.value===revisionScope))revisionScope='all';sel.value=revisionScope;const filter=$('mistakeFilter').value,root=$('mistakeList');root.replaceChildren();const list=revisionList(filter);
exportButton.textContent=filter==='all'?'Export all mistakes':filter==='review'?'Export mistakes needing review':'Export Juz '+filter+' mistakes';
exportButton.disabled=exporting||!list.length;
const selectedJuz=Number(filter),bulk=$('deleteJuzMistakes'),undoBulk=$('undoJuzMistakes');bulk.disabled=!Number.isInteger(selectedJuz)||selectedJuz<1||selectedJuz>30||!list.length;bulk.textContent=Number.isInteger(selectedJuz)&&selectedJuz>=1&&selectedJuz<=30?`Delete all mistakes in Juz ${selectedJuz} (${list.length})`:'Select a Juz to delete its mistakes';bulk.onclick=()=>removeJuzMistakes(selectedJuz);undoBulk.hidden=undoAction?.type!=='deleteJuz';undoBulk.onclick=()=>$('undo').click();if(!list.length){root.append(el('p','','No mistakes recorded.'));return}for(const m of list){const r=el('div','list-row'),go=button(`Juz ${m.j} · Page ${m.p}`,()=>{close('listDialog');focusMistake(m)},'go');if(m.verseRef)go.append(el('small','','Verse '+m.verseRef));go.append(mistakeNotePreview(m));if(stale(m)||m.p>count(m.j))go.append(el('small','',`${stale(m)?'Needs review':''}${m.p>count(m.j)?' · Original page no longer exists':''}`));r.append(go,button('Delete',()=>{if(confirm('Delete this mistake?'))removeMark(m.id)},'danger'));root.append(r)}}
let exporting=false;
const exportArea=el('div','actions');
const previousLabel=el('label','',' Include previous verse (green, in brackets)');
const previousCheck=el('input');previousCheck.type='checkbox';previousCheck.checked=true;previousLabel.prepend(previousCheck);
previousLabel.style.cssText='display:flex;align-items:center;gap:6px;flex-wrap:wrap';
const exportStatus=el('p','small');exportStatus.setAttribute('role','status');
const exportButton=button('Export all mistakes',exportFilteredMistakes);exportButton.type='button';
exportArea.append(previousLabel,exportButton,exportStatus);$('mistakeList').before(exportArea);
const exportSurahCache=new Map();
async function exportSurah(n){
 if(exportSurahCache.has(n))return exportSurahCache.get(n);
 const url='https://api.alquran.cloud/v1/surah/'+n+'/quran-uthmani';
 const response=await fetch(url,{signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Quran text service unavailable');
 const json=await response.json(),surah=json.data;
 if(json.code!==200||surah?.number!==n||!Array.isArray(surah.ayahs)||surah.ayahs.length!==verseCounts[n-1]||surah.ayahs.some((a,i)=>a.numberInSurah!==i+1||typeof a.text!=='string'||!a.text.trim()))throw Error('Unexpected Quran text response');
 exportSurahCache.set(n,surah.ayahs);return surah.ayahs;
}
async function exportFilteredMistakes(){
 const filter=$('mistakeFilter').value,selectedEdition=edition,withPrevious=previousCheck.checked;
 const marks=revisionList(filter).map(m=>({...m}));
 if(exporting||!marks.length)return;
 const scope=filter==='all'?'All Juz':filter==='review'?'Needs review':'Juz '+filter;
 exporting=true;exportButton.disabled=true;$('mistakeFilter').disabled=true;
 exportStatus.textContent='Preparing '+scope+'…';
 try{
  const refs=marks.map(m=>normalizeVerseRef(m.verseRef)).filter(Boolean);
  const needed=new Set();
  for(const ref of refs){needed.add(+ref.split(':')[0]);if(withPrevious){const p=previousVerseRef(ref);if(p)needed.add(+p.split(':')[0]);}}
  const surahs=new Map();
  const numbers=[...needed];for(let i=0;i<numbers.length;i+=4)await Promise.all(numbers.slice(i,i+4).map(async n=>surahs.set(n,await exportSurah(n))));
  const textFor=ref=>{const [n,a]=ref.split(':').map(Number);return surahs.get(n)[a-1].text;};
  const doc=document.implementation.createHTMLDocument(scope+' — Mistakes');
  doc.documentElement.lang='en';const meta=doc.createElement('meta');meta.setAttribute('charset','utf-8');doc.head.prepend(meta);
  const css=doc.createElement('style');css.textContent='body{max-width:800px;margin:24px auto;padding:0 16px;color:#111;background:white;font-family:Arial,sans-serif}h1{font-size:24px}article{border-bottom:1px solid #ddd;padding:12px 0;break-inside:avoid}h2{font-size:15px;margin:0 0 5px}.ayah{font-family:"Noto Naskh Arabic","Traditional Arabic",Arial,sans-serif;font-size:27px;line-height:1.9;text-align:right;margin:5px 0;white-space:pre-wrap}.prev{color:#15803d}.wrong{color:#b91c1c}.note{white-space:pre-wrap;overflow-wrap:anywhere;font-weight:bold;line-height:1.8}.ref{font:13px Arial,sans-serif;direction:ltr;unicode-bidi:isolate;display:inline-block}footer{font-size:12px;color:#555;margin-top:20px}@media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}body{margin:0;max-width:none}button{display:none}}';doc.head.append(css);
  const add=(parent,tag,content,cls)=>{const node=doc.createElement(tag);if(content!=null)node.textContent=content;if(cls)node.className=cls;parent.append(node);return node;};
  add(doc.body,'h1',scope+' — Mistakes ('+marks.length+')');
  add(doc.body,'p','Quran edition: '+selectedEdition+' · '+dayKey());
  const printButton=add(doc.body,'button','Print / Save as PDF');printButton.setAttribute('onclick','window.print()');
  const missing=marks.filter(m=>!normalizeVerseRef(m.verseRef)).length;
  if(missing)add(doc.body,'p',missing+' mistake(s) have no valid verse reference; their page and notes are included.');
  function verseLine(article,ref,previous){
   const line=add(article,'p',null,'ayah');line.dir='rtl';
   if(previous){add(line,'span','['+textFor(previous)+']','prev');line.append(doc.createTextNode(' '));}
   add(line,'span',textFor(ref),'wrong');
  }
  for(const [i,m] of marks.entries()){
   const article=add(doc.body,'article');const ref=normalizeVerseRef(m.verseRef);
   add(article,'h2',(i+1)+'. Juz '+m.j+' · Page '+m.p+(ref?' · '+ref:' · Verse not entered'));
   if(ref)verseLine(article,ref,withPrevious?previousVerseRef(ref):'');
   if(m.note){const note=add(article,'div',null,'note');note.dir='auto';note.style.fontSize=validNoteSize(m.noteFontSize??24)+'px';if(m.noteRich?.text===m.note&&typeof m.noteRich.html==='string')note.innerHTML=safeNoteMarkup(m.noteRich.html);else note.textContent=m.note;}
  }
  if(refs.length)add(doc.body,'footer','Arabic Quran text: Al Quran Cloud (quran-uthmani), https://alquran.cloud/');
  const html='<!doctype html>\n'+doc.documentElement.outerHTML;
  const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
  const a=el('a');a.href=url;a.download='My-Hifz-'+scope.replace(' ','-')+'-mistakes-'+dayKey()+'.html';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  exportStatus.textContent='Exported '+marks.length+' mistake(s) · '+scope+'.';
 }catch(e){exportStatus.textContent='Export could not retrieve Quran verses. Check your internet connection and try again. No incomplete file was downloaded.';}
 finally{exporting=false;$('mistakeFilter').disabled=false;exportButton.disabled=!revisionList().length;}
}
function turn(delta){
 const target=turnTarget({j:juz,p:page},delta);
 if(target)goto(target.j,target.p);
}
let nativeFull=false;function exitReaderFull(){const r=$('reader');r.classList.remove('pseudo-full');document.body.style.overflow='';nativeFull=false;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});fullscreenLabel()}
function toggleFull(){const r=$('reader');if(document.fullscreenElement||r.classList.contains('pseudo-full')){exitReaderFull();return}r.classList.add('pseudo-full');document.body.style.overflow='hidden';fullscreenLabel();// Mobile browsers own the native fullscreen exit toast; avoid requesting it on touch devices.
 const root=document.documentElement;const touchDevice=matchMedia('(any-pointer: coarse)').matches||navigator.maxTouchPoints>0||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
 if(!touchDevice&&root.requestFullscreen){root.requestFullscreen().then(()=>{nativeFull=!!document.fullscreenElement;fullscreenLabel()}).catch(()=>{nativeFull=false})}}
function fullscreenLabel(){const on=!!document.fullscreenElement||$('reader').classList.contains('pseudo-full');$('full').textContent=on?'⛶ Exit full screen':'⛶ Full screen';requestAnimationFrame(sizePage)}
function revCount(j,q){return data.revisions.filter(r=>r.j===j&&r.q===q&&activityOf(r)===activityMode).length}function level(n){return n===0?0:n<=2?1:n<=5?2:n<=9?3:4}function renderProgress(){renderDailyPlan();const root=$('revisionGrid');root.replaceChildren();for(const j of range(30)){const card=el('div','revision-card');card.append(el('b','',`Juz ${j}`));const qrow=el('div','quarters');for(const q of range(4)){const n=revCount(j,q),b=button(n?String(n):'·',()=>logRevision(j,[q]));b.dataset.level=level(n);b.title=`Log Juz ${j}, quarter ${q} (previous completions: ${n})`;b.setAttribute('aria-label',b.title);qrow.append(b)}card.append(qrow,button('✓ Whole Juz',()=>logRevision(j,[1,2,3,4]),'grid-done'));root.append(card)}$('completionTotal').textContent=`${data.revisions.filter(r=>activityOf(r)===activityMode).length} quarter completions`;renderTrackingSummary();renderMonthlyProgress();renderActivityHeatmap();updateCounts()}
let monthOffset=0;
const activityOf=r=>r.activity||'manzil';
let activityMode='manzil';try{const a=localStorage.getItem('hifz-activity-mode');if(['manzil','nazirah'].includes(a))activityMode=a}catch{}
const activityNames={manzil:'Manzil',nazirah:'Nazira'};
const activitySelect=el('select');activitySelect.setAttribute('aria-label','Reading activity');for(const [v,t] of Object.entries(activityNames)){const o=el('option','',t);o.value=v;activitySelect.append(o)}activitySelect.value=activityMode;
$('trackLabel').replaceWith(activitySelect);activitySelect.id='trackLabel';
function changeActivity(v){if(!Object.hasOwn(activityNames,v))return;activityMode=v;activitySelect.value=v;try{localStorage.setItem('hifz-activity-mode',v)}catch{}renderQuickTrack();renderProgress()}
activitySelect.onchange=()=>changeActivity(activitySelect.value);
let heatMode='manzil',heatOffset=0,heatYear=false;
const heatRoot=el('section');$('calendar').parentElement.before(heatRoot);
function renderActivityHeatmap(){
 heatRoot.replaceChildren();heatRoot.append(el('h2','','Daily Quran activity'));
 const controls=el('div');controls.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin:8px 0';
 for(const [v,t] of Object.entries({...activityNames,all:'All activity'})){const b=button(t,()=>{heatMode=v;renderActivityHeatmap()});b.setAttribute('aria-pressed',String(v===heatMode));if(v===heatMode)b.classList.add('primary');controls.append(b)}
 controls.append(button(heatYear?'Monthly view':'Yearly view',()=>{heatYear=!heatYear;heatOffset=0;renderActivityHeatmap()}));heatRoot.append(controls);
 const now=new Date(),start=heatYear?new Date(now.getFullYear()+heatOffset,0,1):new Date(now.getFullYear(),now.getMonth()+heatOffset,1),end=heatYear?new Date(start.getFullYear()+1,0,1):new Date(start.getFullYear(),start.getMonth()+1,1);
 const nav=el('div');nav.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0';const next=button('Next →',()=>{heatOffset++;renderActivityHeatmap()});next.disabled=heatOffset>=0;nav.append(button('← Previous',()=>{heatOffset--;renderActivityHeatmap()}),el('strong','',start.toLocaleDateString(undefined,heatYear?{year:'numeric'}:{year:'numeric',month:'long'})),next);heatRoot.append(nav);
 const targets=dailyGoal();const targetFor=(k,v)=>k===dayKey()?targets[v]:dayTaskSlots(k).filter(x=>x.a===v&&x.j).length;
 const targetRow=el('div');targetRow.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin:8px 0';
 targetRow.append(el('strong','','Today: '+targets.nazirah+' Nazira + '+targets.manzil+' Manzil Juz; previous days use saved tasks'));heatRoot.append(targetRow);
 const byDay=new Map();for(const r of data.revisions){const k=dayKey(new Date(r.time));if(!byDay.has(k))byDay.set(k,[]);byDay.get(k).push(r)}
 const amount=(rs,v)=>rs.filter(r=>activityOf(r)===v).length/4;
 const color=(n,t)=>t===0?(n>0?'#065f46':'#9ca3af'):n===0?'#b91c1c':n<t*.5?'#ea580c':n<t*.75?'#eab308':n<t?'#86c96b':n===t?'#15803d':'#065f46';
 const grid=el('div');grid.style.cssText=heatYear?'display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,14px);grid-auto-columns:14px;gap:3px;overflow-x:auto;padding:5px':'display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px';
 if(!heatYear)for(const d of ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])grid.append(el('small','',d));
 for(let i=0;i<(start.getDay()+6)%7;i++)grid.append(el('span'));
 const details=el('div');details.setAttribute('aria-live','polite');let active=0,met=0,total=0;
 for(let d=new Date(start);d<end;d.setDate(d.getDate()+1)){const k=dayKey(d),rs=byDay.get(k)||[],future=k>dayKey(now),vs=heatMode==='all'?Object.keys(targets):[heatMode],n=amount(rs,heatMode);if(!future){if(vs.some(v=>amount(rs,v)>0))active++;if(vs.some(v=>targetFor(k,v)>0)&&vs.every(v=>amount(rs,v)>=targetFor(k,v)))met++;total+=vs.reduce((a,v)=>a+amount(rs,v),0)}
 const b=button(heatYear?'':String(d.getDate()),()=>{details.replaceChildren(el('h3','',k));for(const v of Object.keys(targets)){const list=rs.filter(r=>activityOf(r)===v);details.append(el('p','',activityNames[v]+': '+amount(rs,v)+' Juz · '+(list.map(r=>'Juz '+r.j+' Q'+r.q).join(', ')||'No logs')))}});
 b.title=k+' · '+vs.map(v=>activityNames[v]+': '+amount(rs,v)).join(' · ');b.setAttribute('aria-label',b.title);b.disabled=future;b.style.cssText='min-width:0;padding:2px;border:0;border-radius:4px;color:white;background:'+(future?'#9ca3af':heatMode==='all'?'#374151':color(n,targetFor(k,heatMode)))+';'+(heatYear?'width:14px;height:14px;min-height:0':'min-height:42px');
 if(!heatYear&&!future&&heatMode!=='all')b.append(el('div','',String(n)));if(heatMode==='all'&&!future){for(const v of vs){const bar=el('div');bar.style.cssText='height:4px;margin:2px;background:'+color(amount(rs,v),targetFor(k,v));b.append(bar)}}grid.append(b)}
 heatRoot.append(el('p','',active+' active days · '+met+' target days · '+total+' Juz logged'),grid,el('p','small','Red: none · orange: below half · yellow: 50–74% · light green: 75–99% · green: target · dark green: above target · grey: future or no task planned. Combined bars: Manzil, Nazira.'),details);
 
}

function renderMonthlyProgress(){
 const cal=$('calendar'),now=new Date(),first=new Date(now.getFullYear(),now.getMonth()+monthOffset,1),year=first.getFullYear(),month=first.getMonth();
 const modes=['manzil','nazirah'],records=Array.from({length:30},()=>Object.fromEntries(modes.map(v=>[v,[[],[],[],[]]])));
 for(const r of data.revisions){const d=new Date(r.time),q=records[r.j-1]?.[activityOf(r)]?.[r.q-1];if(q&&d.getFullYear()===year&&d.getMonth()===month)q.push(d)}
 const monthTarget=goalTotal()*new Date(year,month+1,0).getDate(), scaleMax=Math.max(1,Math.ceil(monthTarget/30));
 const colors=['#b91c1c','#c2410c','#a16207','#4d7c0f','#15803d'];const colorFor=n=>colors[n===0?0:Math.min(4,Math.max(1,Math.ceil(n/scaleMax*4)))];
 cal.replaceChildren();cal.style.cssText='display:block;width:100%;min-width:0';
 const head=el('div');head.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0;flex-wrap:wrap';
 const next=button('Next month →',()=>{monthOffset++;renderMonthlyProgress()});next.disabled=monthOffset>=0;
 head.append(button('← Previous month',()=>{monthOffset--;renderMonthlyProgress()}),el('strong','',first.toLocaleDateString(undefined,{month:'long',year:'numeric'})),next);cal.append(head);
 const grid=el('div');grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(64px,1fr));gap:6px';
 const details=el('div');details.setAttribute('aria-live','polite');let total=0,met=0;
 records.forEach((byMode,i)=>{const counts=modes.map(v=>{const qs=byMode[v];qs.forEach(q=>q.sort((a,b)=>a-b));return Math.min(...qs.map(q=>q.length))});const n=counts.reduce((a,b)=>a+b,0);total+=n;if(n>0)met++;
 const b=button('',()=>{details.replaceChildren(el('h3','','Juz '+(i+1)+' · '+n+' completed'),el('p','','Complete readings and revisions this month'));modes.forEach((v,j)=>{details.append(el('strong','',activityNames[v]+': '+counts[j]));for(let k=0;k<counts[j];k++){const d=new Date(Math.max(...byMode[v].map(q=>q[k].getTime())));details.append(el('div','',d.toLocaleString()))}});details.scrollIntoView({block:'nearest'});});b.style.cssText='background:'+colorFor(n)+';color:white;border:0;border-radius:10px;padding:10px 2px;display:flex;flex-direction:column;align-items:center;gap:4px';b.setAttribute('aria-label','Juz '+(i+1)+': '+n+' completions');b.append(el('strong','','Juz '+(i+1)),el('strong','',String(n)));const dots=el('span','','●'.repeat(Math.min(n,scaleMax,8))+(n>scaleMax?' +':''));dots.style.cssText='font-size:10px;letter-spacing:2px';b.append(dots);grid.append(b)});
 const summary=el('div');summary.style.cssText='display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:12px 0';for(const [value,label] of [[total+'/'+monthTarget,'Activity target'],[Math.max(0,monthTarget-total),'Remaining'],[met+'/30','Distinct Juz read']]){const box=el('div');box.style.cssText='border:1px solid #15803d55;border-radius:10px;padding:10px 4px;text-align:center';const num=el('strong','',String(value));num.style.cssText='display:block;font-size:1.3em';box.append(num,el('small','',label));summary.append(box)}
 
 cal.append(summary,el('p','small',total+' total complete readings and revisions · Tap a Juz for details'),grid);
 const legend=el('div');legend.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin:12px 0';['Unread','Read','Revised','Multiple completions','High activity'].forEach((label,i)=>{const item=el('span','',label);item.style.cssText='background:'+colors[i]+';color:white;padding:5px 8px;border-radius:5px';legend.append(item)});cal.append(legend,details);
}
function showProgress(){if(document.fullscreenElement)document.exitFullscreen();$('reader').classList.remove('pseudo-full');document.body.style.overflow='';$('reader').hidden=true;$('progress').hidden=false;renderProgress();if(innerWidth<=800)$('library').hidden=true}
function openQuarter(j=juz,q=Math.min(4,Math.floor((page-1)*4/Math.max(1,count()))+1)){$('quarterJuz').value=j;$('quarterNumber').value=q;updateQuarter();modal('quarterDialog')}function updateQuarter(){const j=Number($('quarterJuz').value),q=Number($('quarterNumber').value),n=revCount(j,q);$('quarterTitle').textContent=`Juz ${j}`;$('quarterCount').textContent=`${n} quarter completions`;$('undoQuarter').disabled=!n}
function currentQuarter(){return Math.min(4,Math.floor((page-1)*4/Math.max(1,count()))+1)}
// A check cycle lasts until the reader leaves this Juz. Logged revisions are independent.
function resetPageChecks(...js){if(!data.pageChecks)return;for(const key of Object.keys(data.pageChecks)){if(js.includes(Number(key.split('-').pop())))delete data.pageChecks[key];}}
function checkedQuarter(p,total){return Math.min(4,Math.floor((p-1)*4/Math.max(1,total))+1)}
function updatePageCompletion(cycle,selected,checked,j,a){
 const pages=new Set(cycle.pages);for(const p of selected){if(checked)pages.add(p);else pages.delete(p);}
 cycle.pages=[...pages].sort((x,y)=>x-y);
 const existing=data.revisions.find(r=>Object.values(cycle.ids).includes(r.id));
 cycle.group??=existing?.group||existing?.id||crypto.randomUUID?.()||Date.now()+'-'+Math.random();
 const time=new Date().toISOString(),added=[];
 for(const q of range(4)){
  const members=range(cycle.total).filter(p=>checkedQuarter(p,cycle.total)===q);
  const done=members.length?members.every(p=>pages.has(p)):pages.size===cycle.total;
  const id=cycle.ids[q],record=data.revisions.find(r=>r.id===id);
  if(done&&!record){const next=crypto.randomUUID?.()||Date.now()+'-'+Math.random();cycle.ids[q]=next;data.revisions.push({id:next,group:cycle.group,j,q,time,activity:a});added.push(q);}
  else if(done&&record){record.group=cycle.group;}
  else if(id){data.revisions=data.revisions.filter(r=>r.id!==id);delete cycle.ids[q];}
 }
 if(added.length)toast(cycle.pages.length===cycle.total?'Juz '+j+' completed': 'Quarter'+(added.length>1?'s ':' ')+added.join(', ')+' completed');
}
function renderQuickTrack(){
 $('undoProgress').disabled=!lastRevision;renderReaderTasks();
}
function logRevision(j,qs){const time=new Date().toISOString(),group=crypto.randomUUID?.()||`${Date.now()}-${Math.random()}`,records=qs.map(q=>({id:`${group}-${q}`,group,j,q,time,activity:activityMode}));data.revisions.push(...records);lastRevision={ids:records.map(r=>r.id),label:qs.length===4?`Juz ${j} · whole Juz`:`Juz ${j} · quarter ${qs[0]}`};save();renderQuickTrack();renderProgress();if($('quarterDialog').open)updateQuarter();const msg=`✓ ${lastRevision.label} logged`; $('trackStatus').textContent=msg;toast(msg)}
function undoLastRevision(){if(!lastRevision)return;const {ids,label}=lastRevision;data.revisions=data.revisions.filter(r=>!ids.includes(r.id));lastRevision=null;save();renderQuickTrack();renderProgress();if($('quarterDialog').open)updateQuarter();$('trackStatus').textContent=`Undid ${label}`;toast(`Undid ${label}`)}
function renderTrackingSummary(){const today=dayKey(),rs=data.revisions.filter(r=>activityOf(r)===activityMode&&dayKey(new Date(r.time))===today),unique=new Set(rs.map(r=>`${r.j}-${r.q}`)).size,groups=new Map();for(const r of data.revisions){if(activityOf(r)!==activityMode)continue;const id=r.group||r.id;const g=groups.get(id)||{j:r.j,qs:[],time:r.time};g.qs.push(r.q);groups.set(id,g)}const stats=$('todayStats');stats.replaceChildren();for(const [n,label] of [[rs.length,'Quarters logged today'],[unique,'Different quarters today'],[[...groups.values()].filter(g=>g.qs.length===4&&dayKey(new Date(g.time))===today).length,'Whole Juz logs today']]){const b=el('div','stat');b.append(el('strong','',String(n)),el('small','',label));stats.append(b)}const recent=$('recentRevisions');recent.replaceChildren();for(const g of [...groups.values()].reverse().slice(0,8)){const row=el('div','recent-row');row.append(el('b','',`Juz ${g.j} · ${g.qs.length===4?'Whole Juz':'Quarter '+g.qs.join(', ')}`),el('small','',new Date(g.time).toLocaleString()));recent.append(row)}if(!groups.size)recent.append(el('p','','No revisions logged yet.'))}
function recordQuarter(){logRevision(Number($('quarterJuz').value),[Number($('quarterNumber').value)])}
function undoQuarter(){const j=Number($('quarterJuz').value),q=Number($('quarterNumber').value),i=data.revisions.findLastIndex(r=>r.j===j&&r.q===q&&activityOf(r)===activityMode);if(i>=0){const removed=data.revisions.splice(i,1)[0];if(lastRevision?.ids.includes(removed.id))lastRevision=null;save();updateQuarter();renderQuickTrack();renderProgress();toast('Last completion removed')}}
// ZIP central directory reader; works offline in modern Chrome, Edge and Safari.
async function zipEntries(file){const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer);let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(v.getUint32(i,true)===0x06054b50){end=i;break}}if(end<0)throw Error('This is not a valid ZIP');const n=v.getUint16(end+10,true);let p=v.getUint32(end+16,true);const out=[];for(let i=0;i<n;i++){if(v.getUint32(p,true)!==0x02014b50)throw Error('Invalid ZIP directory');const method=v.getUint16(p+10,true),flag=v.getUint16(p+8,true),size=v.getUint32(p+20,true),nameLen=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),off=v.getUint32(p+42,true),name=new TextDecoder().decode(bytes.subarray(p+46,p+46+nameLen)).replace(/\\/g,'/');p+=46+nameLen+extra+comment;if(!/\.(jpe?g|png|webp)$/i.test(name)||/(^|\/)__MACOSX\/|(^|\/)\._/i.test(name))continue;if(flag&1)throw Error('Password-protected ZIPs are not supported');if(v.getUint32(off,true)!==0x04034b50)throw Error('Invalid ZIP entry');const start=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true),raw=bytes.subarray(start,start+size);out.push({name,read:async()=>{const type=/\.png$/i.test(name)?'image/png':/\.webp$/i.test(name)?'image/webp':'image/jpeg';if(method===0)return new Blob([raw],{type});if(method!==8)throw Error('Unsupported ZIP compression');const blob=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();return new Blob([blob],{type})}})}return out}
function identifyJuz(path){const m=path.match(/(?:juz|para|part)[_ .-]*0?(30|[12]\d|[1-9])(?!\d)/i);if(m)return +m[1];for(const seg of path.split('/').slice(0,-1)){if(/^0?(?:[1-9]|[12]\d|30)s?$/i.test(seg))return parseInt(seg,10)}return 0}
async function checkImage(blob){const bm=await createImageBitmap(blob);if(!bm.width||!bm.height)throw Error('Invalid image');bm.close()}
async function materialize(entries){const files=[];for(const entry of entries.sort(sortNames)){const blob=await entry.read();await checkImage(blob);files.push({name:entry.name.split('/').pop(),blob})}return files}
function openReplace(j){if(edition!=='original')return toast('Switch to Original Quran to replace its scans.');$('replaceJuz').value=j;$('replaceFiles').value='';$('preview').replaceChildren();pending=[];$('applyReplace').disabled=true;$('resetJuz').disabled=!replacements[j];modal('replaceDialog')}
async function previewFiles(){const input=[...$('replaceFiles').files];pending=[];$('applyReplace').disabled=true;$('preview').textContent='Checking images…';try{let entries=[];for(const f of input){if(/\.zip$/i.test(f.name))entries.push(...await zipEntries(f));else if(/\.(jpe?g|png|webp)$/i.test(f.name))entries.push({name:f.name,read:async()=>f})}if(!entries.length)throw Error('No supported images found.');const j=Number($('replaceJuz').value);const groups=new Set(entries.map(e=>identifyJuz(e.name)).filter(Boolean));if(groups.size>1)throw Error('This archive contains several Juz. Use Import complete Quran ZIP instead.');if(groups.size===1&&!groups.has(j)&&!confirm(`The filenames suggest Juz ${[...groups][0]}. Replace Juz ${j} anyway?`))throw Error('Replacement cancelled.');pending=await materialize(entries);const root=$('preview');root.replaceChildren();root.append(el('b','',`${pending.length} images ready · currently ${count(j)} pages`));for(let i=0;i<pending.length;i++)root.append(el('div','small',`${i+1}. ${pending[i].name}`));$('applyReplace').disabled=false}catch(e){$('preview').textContent=e.message;pending=[]}}
async function setReplacement(j,files){const value={version:crypto.randomUUID?.()||String(Date.now()),files};await dbOp('put',j,value);replacements[j]=value;data.versions[j]=value.version;if(j===juz){page=Math.min(page,count());data.positions[j]=page}save()}
async function applyReplace(){const j=Number($('replaceJuz').value);if(!pending.length||!confirm(`Replace Juz ${j} with ${pending.length} images? Progress and notes will be retained.`))return;$('applyReplace').disabled=true;try{await setReplacement(j,pending);pending=[];close('replaceDialog');renderLibrary();renderReader();toast(`Juz ${j} replaced successfully`)}catch(e){toast('Could not save replacement: '+e.message);$('applyReplace').disabled=false}}
async function resetJuz(){const j=Number($('replaceJuz').value);if(!confirm(`Restore the built-in images for Juz ${j}?`))return;try{await dbOp('delete',j);delete replacements[j];delete data.versions[j];if(j===juz)page=Math.min(page,count());save();close('replaceDialog');renderReader();renderLibrary();toast('Original scans restored')}catch(e){toast(e.message)}}
async function importAll(file){if(!file||edition!=='original')return;let done=0;try{toast('Reading Quran archive…');const entries=await zipEntries(file),groups={};for(const e of entries){const j=identifyJuz(e.name);if(j)(groups[j]??=[]).push(e)}const js=Object.keys(groups).map(Number).sort((a,b)=>a-b);if(!js.length)throw Error('No Juz folders found. Use folders numbered 1–30.');if(!confirm(`Import ${js.length} Juz containing ${js.reduce((n,j)=>n+groups[j].length,0)} images? Existing notes and revision records are kept.`))return;for(const j of js){toast(`Importing Juz ${j} (${done+1}/${js.length})…`);await setReplacement(j,await materialize(groups[j]));done++}toast(`Imported ${done} Juz successfully`)}catch(e){toast(`${done?`${done} Juz saved. `:''}Import stopped: ${e.message}`)}finally{renderLibrary();renderReader();$('allFiles').value=''}}
async function backupAudioRows(){
 const request=indexedDB.open('hifz-recitation-audio',2);
 const audioDB=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);request.onupgradeneeded=()=>{const db=request.result;for(const name of ['recordings','drafts'])if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'id'});if(!db.objectStoreNames.contains('chunks'))db.createObjectStore('chunks',{keyPath:['id','seq']})}});
 try{return await new Promise((resolve,reject)=>{if(!audioDB.objectStoreNames.contains('recordings'))return resolve([]);const tx=audioDB.transaction('recordings','readonly'),q=tx.objectStore('recordings').getAll();q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>reject(q.error);tx.onerror=()=>reject(tx.error)})}finally{audioDB.close()}
}
function blobToDataURL(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)})}
function dataURLToBlob(value){const [head,body]=value.split(',');const mime=/data:([^;]+)/.exec(head)?.[1]||'application/octet-stream';const raw=atob(body),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return new Blob([bytes],{type:mime})}
async function downloadBackup(){
 const b=$('backup'),label=b.textContent;b.disabled=true;b.textContent='Preparing full backup…';
 try{
  const rows=await backupAudioRows(),audio=[];
  for(let i=0;i<rows.length;i++){const row=rows[i];if(row.blob)audio.push({...row,blob:await blobToDataURL(row.blob)});if(i%5===4)b.textContent='Preparing recordings '+(i+1)+' / '+rows.length+'…'}
  const payload={format:'my-hifz-complete-backup-v3',exported:new Date().toISOString(),progress:data,recordings:audio};
  const blob=new Blob([JSON.stringify(payload)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`My-Hifz-full-backup-${dayKey()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  toast('Full backup downloaded: progress, marks, notes and '+audio.length+' recordings.');
 }catch(e){toast('Backup failed: '+e.message)}
 finally{b.disabled=false;b.textContent=label}
}
async function restoreAudioRows(rows){
 if(!Array.isArray(rows)||!rows.length)return 0;
 const request=indexedDB.open('hifz-recitation-audio',2);
 const audioDB=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);request.onupgradeneeded=()=>{const db=request.result;for(const name of ['recordings','drafts'])if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'id'});if(!db.objectStoreNames.contains('chunks'))db.createObjectStore('chunks',{keyPath:['id','seq']})}});
 try{
  await new Promise((resolve,reject)=>{const tx=audioDB.transaction('recordings','readwrite'),store=tx.objectStore('recordings');for(const row of rows){if(!row||typeof row.id!=='string'||typeof row.blob!=='string')continue;const restored={...row,blob:dataURLToBlob(row.blob)};store.put(restored)}tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Recording restore was interrupted'))});
  return rows.length;
 }finally{audioDB.close()}
}
async function restoreBackup(file){
 if(!file)return;
 try{
  const x=JSON.parse(await file.text()),complete=x.format==='my-hifz-complete-backup-v3',legacy=x.format==='my-hifz-progress-v2',source=complete?x.progress:x;
  if(!complete&&!legacy)throw Error('Unsupported backup format');
  if(!source||!Array.isArray(source.marks)||!Array.isArray(source.revisions))throw Error('Backup is missing progress or marks');
  if(!confirm(cloudSession?'Restore this backup? It replaces this signed-in account’s current progress and mistake notes on all synced devices. Saved recordings will also be restored on this device.':'Restore this backup? It replaces current progress and mistake notes. Saved recordings in a full backup will also be restored.'))return;
  data={...data,...source,positions:source.positions||{},days:source.days||{},versions:{}};
  lastRevision=null;undoAction=null;$('trackStatus').textContent='';
  juz=Math.min(30,Math.max(1,Number(source.juz)||1));page=Math.min(count(juz),Math.max(1,Number(edition!=='original'?positionsForEdition()[juz]:source.page)||1));$('view').value=data.view||'fit';save();renderLibrary();renderReader();renderProgress();
  let restored=0;if(complete)restored=await restoreAudioRows(x.recordings||[]);
  toast('Progress and marks restored'+(complete?' · '+restored+' recordings restored':'')+'.');
 }catch(e){toast('Restore failed: '+e.message)}
 finally{$('restoreInput').value=''}
}
for(const id of ['quarterJuz','replaceJuz'])for(const j of range(30)){const o=el('option','',`Juz ${j}`);o.value=j;$(id).append(o)}
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>close(b.dataset.close);function setReaderMode(next){mode=next;for(const x of document.querySelectorAll('.mode'))x.classList.toggle('active',x.dataset.mode===next);for(const [id,v] of [['markModeBtn','mark'],['eraseModeBtn','erase'],['mutashModeBtn','mutashabihat']])$(id).setAttribute('aria-pressed',String(next===v));$('hint').textContent=next==='mark'?'MARK selected — tap a word or line to add a mistake marker.':next==='erase'?'ERASE selected — tap a marker to remove it.':next==='mutashabihat'?'MUTASHABIHAT selected — tap a word or line to add a narrow purple marker and reference note.':'Choose MARK, ERASE or MUTASHABIHAT.';renderMarks()}for(const b of document.querySelectorAll('.mode'))b.onclick=()=>setReaderMode(b.dataset.mode);$('markModeBtn').onclick=()=>setReaderMode(mode==='mark'?'read':'mark');$('eraseModeBtn').onclick=()=>setReaderMode(mode==='erase'?'read':'erase');$('mutashModeBtn').onclick=()=>setReaderMode(mode==='mutashabihat'?'read':'mutashabihat');$('marks').onclick=newMark;$('marks2').onclick=newMark;$('saveMark').onclick=()=>{const m=data.marks.find(m=>m.id===currentMark);if(!m){markStatus('Mistake not found. Please mark it again.',true);return}if(!storeMistakeNote(m))return;if(!save()){markStatus('Could not save. Your note is still here. Try again or download a backup.',true);return}renderMarks();renderLibrary();if($('listDialog').open)renderMistakeList();close('mistakeDialog');toast('Mistake saved')};$('deleteMark').onclick=()=>{removeMark(currentMark);close('mistakeDialog')};$('reviewMark').onclick=()=>{const m=data.marks.find(m=>m.id===currentMark);if(m){if(!storeMistakeNote(m))return;m.p=Math.max(1,Math.min(count(m.j),Number($('movePage').value)||1));m.version=version(m.j);save();goto(m.j,m.p);close('mistakeDialog');toast('Mark reviewed')}};
$('prev').onclick=()=>turn(-1);$('next').onclick=()=>turn(1);$('pageNum').onchange=()=>goto(juz,$('pageNum').value);$('view').value=data.view||'fit';$('view').onchange=()=>{data.view=$('view').value;zoom=1;save();sizePage()};$('zoomIn').onclick=()=>{zoom=Math.min(5,zoom*1.25);sizePage()};$('zoomOut').onclick=()=>{zoom=Math.max(.5,zoom/1.25);sizePage()};$('focusRead').onclick=()=>{const on=$('reader').classList.toggle('focus-reading');$('focusRead').textContent=on?'Show tools':'Hide tools';$('focusRead').setAttribute('aria-pressed',String(on));requestAnimationFrame(sizePage)};$('full').onclick=()=>{toggleFull();setTimeout(fullscreenLabel,100)};document.addEventListener('fullscreenchange',()=>{if(nativeFull&&!document.fullscreenElement){nativeFull=false;$('reader').classList.remove('pseudo-full');document.body.style.overflow=''}fullscreenLabel()});window.addEventListener('resize',sizePage);landscapeQuery.addEventListener?.('change',()=>{zoom=1;sizePage();$('stage').scrollTop=0;$('stage').scrollLeft=0;});if(window.ResizeObserver)new ResizeObserver(sizePage).observe($('stage'));
$('libraryBtn').onclick=()=>{$('library').hidden=!$('library').hidden;requestAnimationFrame(sizePage)};$('hideLibrary').onclick=()=>{$('library').hidden=true;requestAnimationFrame(sizePage)};$('progressBtn').onclick=showProgress;$('backReading').onclick=showReader;$('mistakesBtn').onclick=()=>{renderMistakeList();modal('listDialog')};$('mistakeFilter').onchange=()=>{revisionScope=$('mistakeFilter').value;renderMistakeList();renderMarks()};$('nextMistake').onclick=()=>stepMistake(1);$('undo').onclick=()=>{if(!undoAction)return toast('Nothing to undo');const a=undoAction;undoAction=null;if(a.type==='add')data.marks=data.marks.filter(m=>m.id!==a.id);if(a.type==='delete')data.marks.push(a.mark);if(a.type==='deleteJuz'){const ids=new Set(data.marks.map(m=>m.id));data.marks.push(...a.marks.filter(m=>!ids.has(m.id)));}if(a.type==='revision')data.revisions=data.revisions.filter(r=>r.id!==a.id);save();renderMarks();renderLibrary();renderProgress();if($('listDialog').open)renderMistakeList();toast('Last action undone')};
$('finishJuz').onclick=()=>logRevision(juz,[1,2,3,4]);$('undoRevision').onclick=undoLastRevision;$('undoProgress').onclick=undoLastRevision;$('logQuarter').onclick=()=>openQuarter();$('quarterJuz').onchange=updateQuarter;$('quarterNumber').onchange=updateQuarter;$('recordQuarter').onclick=recordQuarter;$('undoQuarter').onclick=undoQuarter;$('readQuarter').onclick=()=>{const j=+$('quarterJuz').value,q=+$('quarterNumber').value;close('quarterDialog');goto(j,Math.floor((q-1)*count(j)/4)+1)};
$('replaceCurrent').onclick=()=>openReplace(juz);$('replaceJuz').onchange=()=>{$('resetJuz').disabled=!replacements[+$('replaceJuz').value];$('replaceFiles').value='';pending=[];$('preview').replaceChildren();$('applyReplace').disabled=true};$('replaceFiles').onchange=previewFiles;$('applyReplace').onclick=applyReplace;$('resetJuz').onclick=resetJuz;$('importAll').onclick=()=>$('allFiles').click();$('allFiles').onchange=()=>importAll($('allFiles').files[0]);$('backup').onclick=downloadBackup;$('restore').onclick=()=>$('restoreInput').click();$('restoreInput').onchange=()=>restoreBackup($('restoreInput').files[0]);
document.addEventListener('keydown',e=>{if(e.target.matches('input,select,textarea')||document.querySelector('dialog[open]'))return;if(e.key==='Escape'&&$('reader').classList.contains('pseudo-full')){toggleFull();fullscreenLabel()}if($('reader').hidden)return;if(e.key==='ArrowLeft'){e.preventDefault();turn(1)}if(e.key==='ArrowRight'){e.preventDefault();turn(-1)}if(e.key.toLowerCase()==='f'){e.preventDefault();toggleFull();setTimeout(fullscreenLabel,100)}});// A rightward finger swipe turns forward in an Arabic/RTL book.
let touch=null, swipeClickUntil=0;
const swipeStage=$('stage');
function swipeOwnsHorizontal(){return swipeStage.scrollWidth<=swipeStage.clientWidth;}
function fullScreenSwipes(){
 const reader=$('reader');
 return !!document.fullscreenElement||reader.classList.contains('pseudo-full')||reader.classList.contains('focus-reading');
}
function syncSwipeTouchAction(){
 const fits=swipeOwnsHorizontal();
 swipeStage.style.justifyContent=fits?'safe center':'flex-start';
 swipeStage.style.touchAction=(fits||fullScreenSwipes())?'pan-y':'pan-x pan-y';
 swipeStage.style.overscrollBehaviorX='contain';
}
swipeStage.addEventListener('touchstart',e=>{
 swipeClickUntil=0;
 const wide=!swipeOwnsHorizontal();
 if(e.touches.length!==1||(wide&&!fullScreenSwipes())){touch=null;return;}
 const p=e.touches[0];
 touch={wide,left:swipeStage.scrollLeft,time:e.timeStamp,id:p.identifier,x:p.clientX,y:p.clientY,horizontal:false};
},{passive:true});
swipeStage.addEventListener('touchmove',e=>{
 if(!touch||e.touches.length!==1){touch=null;return;}
 const p=e.touches[0];if(p.identifier!==touch.id){touch=null;return;}
 const dx=p.clientX-touch.x,dy=p.clientY-touch.y;
 if(!touch.horizontal){
  if(Math.abs(dy)>12&&Math.abs(dy)>=Math.abs(dx)){touch=null;return;}
  if(Math.abs(dx)<12||Math.abs(dx)<Math.abs(dy)*1.3)return;
  if(!e.cancelable){touch=null;return;}
  touch.horizontal=true;
 }
 if(e.cancelable)e.preventDefault();
 if(touch.wide)swipeStage.scrollLeft=touch.left-dx;
},{passive:false});
swipeStage.addEventListener('touchend',e=>{
 if(!touch)return;
 const start=touch;touch=null;
 if(e.touches.length||!start.horizontal)return;
 const p=Array.from(e.changedTouches).find(t=>t.identifier===start.id);if(!p)return;
 if(e.cancelable)e.preventDefault();
 swipeClickUntil=Date.now()+350;
 const dx=p.clientX-start.x,dy=p.clientY-start.y;
 const threshold=Math.max(42,Math.min(70,swipeStage.clientWidth*.12));
 if(Math.abs(dx)<threshold||Math.abs(dx)<=Math.abs(dy)*1.3)return;
 if(start.wide){
  // Slow drags pan. A flick anywhere or a swipe out from a page edge turns.
  const elapsed=e.timeStamp-start.time;
  const flick=elapsed<=350&&Math.abs(dx)>=Math.max(64,elapsed*.45);
  const edge=dx>0?start.left<=3:start.left>=swipeStage.scrollWidth-swipeStage.clientWidth-3;
  if(!flick&&!edge)return;
 }
 turn(dx>0?1:-1);
},{passive:false});
swipeStage.addEventListener('touchcancel',()=>{touch=null;});
swipeStage.addEventListener('click',e=>{if(Date.now()<swipeClickUntil&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();}},true);
document.querySelector('main').inert=true;document.querySelector('header nav').inert=true;
const unlockReader=()=>{document.querySelector('main').inert=false;document.querySelector('header nav').inert=false;};
$('editionBtn').onclick=e=>{e.preventDefault();editionUI();modal('editionDialog')};$('editionSelect').onchange=()=>switchEdition($('editionSelect').value);$('hafiziZip').onchange=()=>installHafizi($('hafiziZip').files[0]);$('alaZip').onchange=()=>installAlahazrat($('alaZip').files[0]);
// Storage and account services must never leave the entire reader inert.
function startupDeadline(p,ms,label){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' timed out')),ms)})]).finally(()=>clearTimeout(timer));}
const readerReady=(async()=>{
 try{
  await startupDeadline((async()=>{db=await openDB();const result=await Promise.all([...range(30).map(j=>dbOp('get',j)),dbOp('get','hafizi-edition'),dbOp('get','alahazrat-edition')]);for(const j of range(30)){const r=result[j-1];if(r?.files?.length)replacements[j]=r;}const h=result[30],a=result[31];if(h?.files?.length===610)hafizi=h;if(a?.version===ALA_VERSION&&Object.keys(a.juz||{}).length===30)alahazrat=a;})(),6000,'Image storage');
 }catch(e){console.warn(e);toast('Image storage could not load yet. Built-in pages are available; reload to retry imported scans.');}
 try{const m=JSON.parse(localStorage.getItem('hifz-alahazrat-manifest')||'null');if(validAlaManifest(m))alahazratManifest=m;const wanted=localStorage.getItem('hifz-quran-edition');if((wanted==='hafizi'&&hafizi)||(wanted==='alahazrat'&&alaReady())){edition=wanted;page=positionsForEdition()[juz]||1;}}catch(e){console.warn(e);}
 editionUI();if(innerWidth<=800)$('library').hidden=true;
 // Render without saving or changing the existing reading record on startup.
 juz=Math.max(1,Math.min(30,juz));page=Math.max(1,Math.min(count(juz),page));showReader();renderLibrary();renderReader();renderProgress();
})().catch(e=>{console.error('Reader startup',e);toast('Reader startup was interrupted. Reload to retry.');try{renderLibrary();showReader();renderReader();}catch(err){console.error(err);}});

// Cloud adapter: keep the existing reader and all its local controls intact.
function refreshCloudState(next, {switching=false, followPosition=false}={}) {
  const oldJ=juz, oldP=page;
  if(switching){for(const d of document.querySelectorAll('dialog[open]'))if(d.id!=='accountDialog')d.close();undoAction=null;lastRevision=null;currentMark=null;mode='read';for(const b of document.querySelectorAll('.mode'))b.classList.toggle('active',b.dataset.mode==='read');}
  data={...freshData(),...next,versions:Object.fromEntries(Object.entries(replacements).map(([j,r])=>[j,r.version]))};
  if(switching||followPosition){juz=Math.min(30,Math.max(1,Number(data.juz)||1));page=Math.max(1,Math.min(count(juz),Number(edition!=='original'?positionsForEdition()[juz]:data.page)||1));}
  if(juz!==oldJ&&!switching)resetPageChecks(oldJ,juz);
  data.juz=juz;data.page=edition==='original'?page:(data.positions[juz]||1);
  $('view').value=data.view||'fit';
  if(switching||juz!==oldJ||page!==oldP)renderReader();else{renderMarks();renderQuickTrack();}
  renderLibrary();renderProgress();
  if($('listDialog').open)renderMistakeList();if($('quarterDialog').open)updateQuarter();
  return data;
}
$('accountBtn').onclick=()=>modal('accountDialog');
readerReady.then(()=>import('./firebase-sync.js?v=2')).then(m=>m.startCloud({
  get:()=>data, guest:readGuest, fresh:freshData,
  setSession:s=>{cloudSession=s}, apply:refreshCloudState,
  notice:toast, ready:unlockReader
})).catch(e=>{console.error(e);$('cloudStatus').textContent='Cloud service could not load. Guest records remain on this device; reload to reconnect.';$('accountBtn').textContent='Account !';unlockReader();});
// If the cloud module or Google auth hangs, allow the local reader to be used.
readerReady.finally(()=>setTimeout(unlockReader,3000));

// Pinch the page in either layout. Reserve double-tap for focus mode so tools can mark words.
(()=>{
 const stage=$('stage'),wrap=$('pageWrap');
 let pinch=null,tap=null,start=null,blocked=0;
 const focused=()=>$('reader').classList.contains('focus-reading');
 const distance=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
 const center=t=>({x:(t[0].clientX+t[1].clientX)/2,y:(t[0].clientY+t[1].clientY)/2});
 function anchor(x,y){
  const a=wrap.getBoundingClientRect();
  return {fx:(x-a.left)/(a.width||1),fy:(y-a.top)/(a.height||1)};
 }
 function change(z,x,y,point=anchor(x,y)){
  zoom=Math.max(.5,Math.min(5,z));
  sizePage();
  const b=wrap.getBoundingClientRect();
  stage.scrollLeft+=b.left+point.fx*b.width-x;
  stage.scrollTop+=b.top+point.fy*b.height-y;
 }
 stage.addEventListener('touchstart',e=>{
  if(e.touches.length===2){
   if(e.cancelable)e.preventDefault();
   touch=null;tap=null;start=null;
   const c=center(e.touches);
   pinch={d:distance(e.touches),z:zoom,point:anchor(c.x,c.y)};
   blocked=Date.now()+500;
  }else if(focused()&&e.touches.length===1){
   start={x:e.touches[0].clientX,y:e.touches[0].clientY};
  }
 },{passive:false});
 stage.addEventListener('touchmove',e=>{
  if(!pinch||e.touches.length!==2)return;
  if(e.cancelable)e.preventDefault();
  const c=center(e.touches);
  change(pinch.z*distance(e.touches)/Math.max(1,pinch.d),c.x,c.y,pinch.point);
  blocked=Date.now()+500;
 },{passive:false});
 stage.addEventListener('touchend',e=>{
  if(pinch){
   touch=null;start=null;
   if(e.touches.length===0)pinch=null;
   blocked=Date.now()+500;return;
  }
  if(!focused()||!start||e.touches.length)return;
  const p=e.changedTouches[0],now=Date.now();
  if(Math.hypot(p.clientX-start.x,p.clientY-start.y)<15&&now>blocked){
   if(tap&&now-tap.t<330&&Math.hypot(p.clientX-tap.x,p.clientY-tap.y)<35){
    if(e.cancelable)e.preventDefault();
    change(zoom>1.05?1:2,p.clientX,p.clientY);tap=null;blocked=now+400;
   }else tap={t:now,x:p.clientX,y:p.clientY};
  }
  start=null;
 },{passive:false});
 stage.addEventListener('touchcancel',()=>{pinch=null;start=null;tap=null;touch=null;});
 stage.addEventListener('click',e=>{
  if(Date.now()<blocked){e.preventDefault();e.stopImmediatePropagation();}
 },true);
 stage.addEventListener('dblclick',e=>{
  if(focused()&&Date.now()>blocked){e.preventDefault();change(zoom>1.05?1:2,e.clientX,e.clientY);}
 });
})();

function fullJuzLogs(rs){
 const groups=new Map();
 for(const r of rs){const k=activityOf(r)+'|'+r.j;let g=groups.get(k);if(!g)groups.set(k,g={j:r.j,a:activityOf(r),q:[0,0,0,0]});if(r.q>=1&&r.q<=4)g.q[r.q-1]++;}
 return [...groups.values()].flatMap(g=>Array.from({length:Math.min(...g.q)},()=>({j:g.j,a:g.a})));
}
// Daily task badges and the Progress page share the same dated quarter records.
function tenDayStart(now=new Date()){
 return dayKey(new Date(now.getFullYear(),now.getMonth(),now.getDate()-9));
}
function tenDayLogs(now=new Date()){
 const start=tenDayStart(now),end=dayKey(now);
 return fullJuzLogs(data.revisions.filter(r=>{const k=dayKey(new Date(r.time));return k>=start&&k<=end}));
}
function dailyGoal(){
 const g=data.dailyTarget;
 // Replace the former 3+1 preset until the user explicitly saves a new split.
 if(g?.nazirah===3 && g.manzil===1 && !g.customSplit)return {nazirah:2,manzil:1};
 const n=Number(g?.nazirah),m=Number(g?.manzil);return Number.isInteger(n)&&Number.isInteger(m)&&n>=0&&n<=3&&m>=0&&m<=3&&n+m>0?{nazirah:n,manzil:m}:{nazirah:2,manzil:1};}
function goalTotal(){const g=dailyGoal();return g.nazirah+g.manzil;}
function visibleTaskSlots(rows){const goal=dailyGoal();return ['nazirah','manzil'].flatMap(a=>{const all=rows.filter(x=>x.a===a),selected=all.filter(x=>x.j);return [...selected,...all.filter(x=>!x.j).slice(0,Math.max(0,goal[a]-selected.length))].sort((x,y)=>x.i-y.i);});}
function dayTaskSlots(k,plans=data.dailyPlans||{}){
 return ['nazirah','nazirah','manzil','manzil','nazirah','manzil'].map((a,i)=>({i,a,j:Number(plans[k]?.[i]||0)}));
}
function dailyFullLogs(k,logs=data.revisions){return fullJuzLogs(logs.filter(r=>dayKey(new Date(r.time))===k));}
// Late task completions are assigned to their original plan date, but retain their actual reading timestamp.
function isExtraReading(r){return String(r.group||'').startsWith('extra-juz-')}
function taskLogDay(r){if(isExtraReading(r))return null;return /^carry-task-(\d{4}-\d{2}-\d{2})-/.exec(r.group||'')?.[1]||dayKey(new Date(r.time));}
function plannedFullLogs(k,logs=data.revisions){return fullJuzLogs(logs.filter(r=>taskLogDay(r)===k));}
function dayTaskStatuses(k,plans=data.dailyPlans||{},logs=data.revisions){
 const pool=plannedFullLogs(k,logs),seen=new Map();
 return dayTaskSlots(k,plans).map(x=>{const key=x.a+'|'+x.j,ordinal=(seen.get(key)||0)+1;seen.set(key,ordinal);const i=pool.findIndex(y=>y.a===x.a&&y.j===x.j);if(i>=0)pool.splice(i,1);return {...x,ordinal,done:!!x.j&&i>=0};});
}
function overdueTasks(today=dayKey(),plans=data.dailyPlans||{},logs=data.revisions){
 return Object.keys(plans).filter(k=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&k<today).sort().flatMap(k=>dayTaskStatuses(k,plans,logs).filter(x=>x.j&&!x.done).map(x=>({...x,k})));
}
function taskQuarterRecords(logs,k,a,j,ordinal,time){
 const rs=logs.filter(r=>activityOf(r)===a&&Number(r.j)===j&&taskLogDay(r)===k);
 const target=Math.min(...range(4).map(q=>rs.filter(r=>r.q===q).length))+1;
 if(target>ordinal)return [];
 const group=(k===dayKey(new Date(time))?'daily-task-':'carry-task-')+k+'-'+a+'-'+j+'-'+target;
 return range(4).filter(q=>rs.filter(r=>r.q===q).length<target).map(q=>({id:group+'-'+q,group,j,q,time,activity:a}));
}
function taskLabel(a){return a==='manzil'?'Manzil':'Nazira';}
function markDailyTask(i,k=dayKey()){
 const today=dayKey();if(k>today){renderReaderTasks();renderDailyPlan();return;}
 const x=dayTaskStatuses(k)[i];if(!x?.j||x.done)return;
 const records=taskQuarterRecords(data.revisions,k,x.a,x.j,x.ordinal,new Date().toISOString());if(!records.length)return;
 const previousLast=lastRevision,previousDay=data.days[today];
 data.revisions.push(...records);data.days[today]=true;lastRevision={ids:records.map(r=>r.id),label:taskLabel(x.a)+' · Juz '+x.j+(k<today?' · overdue':'')};
 if(!save()){data.revisions=data.revisions.filter(r=>!records.some(n=>n.id===r.id));if(previousDay===undefined)delete data.days[today];else data.days[today]=previousDay;lastRevision=previousLast;renderReaderTasks();renderDailyPlan();return;}
 renderQuickTrack();renderProgress();if($('quarterDialog').open)updateQuarter();toast(taskLabel(x.a)+' · Juz '+x.j+' completed');
}
function undoDailyTask(i,k=dayKey()){
 if(k!==dayKey()){renderReaderTasks();renderDailyPlan();return;}
 const x=dayTaskStatuses(k)[i];if(!x?.done)return;
 const rs=plannedFullLogs(k).filter(y=>y.a===x.a&&y.j===x.j);
 const group='daily-task-'+k+'-'+x.a+'-'+x.j+'-'+rs.length;
 const ids=data.revisions.filter(r=>r.group===group).map(r=>r.id);
 if(!ids.length||rs.length!==x.ordinal){toast('Already recorded. Existing revision history is preserved.');return;}
 if(!confirm('Undo '+taskLabel(x.a)+' Juz '+x.j+' completion?'))return;
 const previous=data.revisions,oldLast=lastRevision;
 data.revisions=data.revisions.filter(r=>!ids.includes(r.id));if(lastRevision?.ids.some(id=>ids.includes(id)))lastRevision=null;
 if(!save()){data.revisions=previous;lastRevision=oldLast;renderReaderTasks();renderDailyPlan();return;}
 renderQuickTrack();renderProgress();if($('quarterDialog').open)updateQuarter();toast('Completion undone');
}
function pendingExtras(){
 const recorded=new Set(data.revisions.filter(isExtraReading).map(r=>r.group));
 return (data.extraTasks||[]).filter(x=>!recorded.has(x.id));
}
function queueExtra(j,a){
 const id='extra-juz-'+(crypto.randomUUID?.()||Date.now()+'-'+Math.random());
 const before=data.extraTasks;
 data.extraTasks=[...(before||[]),{id,j,a,k:dayKey()}];
 if(!save()){data.extraTasks=before;return false}
 renderProgress();return true;
}
function removeExtra(id){
 const before=data.extraTasks;
 data.extraTasks=before.filter(x=>x.id!==id);
 if(!save()){data.extraTasks=before;return}
 renderProgress();
}
function finishExtra(id){
 const x=pendingExtras().find(t=>t.id===id);if(!x)return;
 const k=dayKey(),time=new Date().toISOString(),before=data.revisions,day=data.days[k];
 const records=range(4).map(q=>({id:id+'-'+q,group:id,j:x.j,q,time,activity:x.a}));
 data.revisions=[...before,...records];data.days[k]=true;
 if(!save()){data.revisions=before;if(day===undefined)delete data.days[k];else data.days[k]=day;return}
 lastRevision={ids:records.map(r=>r.id),label:'Extra '+taskLabel(x.a)+' · Juz '+x.j};
 renderQuickTrack();renderProgress();toast(lastRevision.label+' saved');
}
function renderReaderTasks(){
 const k=dayKey(),ss=dayTaskStatuses(k),overdue=overdueTasks(k),extras=pendingExtras();
 for(const a of ['manzil','nazirah']){
  const root=$(a==='manzil'?'readerManzil':'readerNazira');if(!root)continue;root.replaceChildren();
  const old=overdue.filter(x=>x.a===a);
  const row=el('div','task-boxes');
  root.classList.remove('has-overdue');
  root.append(el('span','reader-task-label',taskLabel(a)),row);
  function box(label,action,cls,desc){
   const b=button('',action,'reader-task-number '+cls);
   b.type='button';b.append(el('span','task-digit',label));b.title=desc;
   b.setAttribute('aria-label',desc);row.append(b);
  }
  for(const x of extras.filter(x=>x.a===a).reverse()){
   box(String(x.j),()=>finishExtra(x.id),'is-extra'+(x.k<k?' is-overdue':''),'Complete extra '+taskLabel(a)+' Juz '+x.j);
  }
  const visible=visibleTaskSlots(ss).filter(v=>v.a===a&&!v.done);
  for(const x of visible.filter(v=>v.j)){
   box(String(x.j),()=>markDailyTask(x.i,k),'is-pending','Complete '+taskLabel(a)+' Juz '+x.j);
  }
  for(const x of old)box(String(x.j),()=>markDailyTask(x.i,x.k),'is-overdue','Complete '+taskLabel(a)+' Juz '+x.j+' from '+x.k);
  for(const x of visible.filter(v=>!v.j))box('+',()=>{showProgress();document.querySelector('.goal-task-columns')?.scrollIntoView({block:'center'})},'is-unset','Set today’s '+taskLabel(a)+' task');
  if(!row.childElementCount)root.querySelector('.reader-task-label').hidden=true;
 }
}
// Both activities contribute to the same Quran rounds; repeats cannot replace missing Juz.
function quranCoverage(rows,target){
 const counts=range(30).map(j=>rows.filter(r=>Number(r.j)===j).length);
 return {counts,credited:counts.reduce((sum,n)=>sum+Math.min(n,target),0),complete:Math.min(...counts)};
}
function renderTenDayFigure(rows,oldTiles){
 const map=new Map(range(30).map(j=>[j,{j,n:0,m:0}]));
 for(const r of rows){const x=map.get(Number(r.j));if(x){if(r.a==='nazirah')x.n++;else if(r.a==='manzil')x.m++;}}
 const pending=[...map.values()].filter(x=>x.n+x.m===0),done=[...map.values()].filter(x=>x.n+x.m>0);
 const figure=el('section','weekly-figure'),head=el('div','weekly-figure-head'),info=el('div');
 info.append(el('h2','','Quran coverage · Last 10 days'),el('p','',done.length+' of 30 distinct Juz completed · '+rows.length+' total readings / revisions'));
 head.append(info,el('strong','weekly-percent',Math.round(done.length/30*100)+'%'));figure.append(head);
 /* Numeric coverage is clearer than a decorative progress bar. */
 const layout=el('div','weekly-journey');
 function pile(title,list,side,sub){const panel=el('section','weekly-pile '+side),heading=el('div','weekly-pile-heading'),grid=el('div','weekly-blocks');heading.append(el('div','',title),el('strong','',String(list.length)));panel.append(heading,el('small','',sub),grid);
 for(const x of list){const t=el('div','weekly-block '+(side==='remaining'?'unread':x.n&&x.m?'both':x.m?'manzil':'nazirah'));t.dataset.weekJuz=String(x.j);t.dataset.side=side;t.title='Juz '+x.j+(side==='remaining'?' · not yet completed':' · Nazira '+x.n+' · Manzil '+x.m);t.setAttribute('aria-label',t.title);t.append(el('span','weekly-block-number',String(x.j)));if(side==='complete'&&x.n+x.m>1)t.append(el('small','weekly-repeat','×'+(x.n+x.m)));grid.append(t);}
 if(!list.length)grid.append(el('p','weekly-empty',side==='complete'?'Completed Juz will appear here.':'Alhamdulillah! All 30 Juz covered.'));return panel;}
 layout.append(pile('Remaining',pending,'remaining','Juz left to cover'),el('div','weekly-arrow','→'),pile('Completed',done,'complete','Juz read or revised'));figure.append(layout);
 const legend=el('div','weekly-legend');for(const [c,label] of [['nazirah','Nazira'],['manzil','Manzil'],['both','Both'],['unread','Remaining']]){const item=el('span');item.append(el('i','weekly-swatch '+c),el('span','',label));legend.append(item);}figure.append(legend);
 requestAnimationFrame(()=>{if(!figure.isConnected||!figure.getClientRects().length||matchMedia('(prefers-reduced-motion: reduce)').matches)return;for(const t of figure.querySelectorAll('[data-week-juz]')){const prev=oldTiles.get(t.dataset.weekJuz);if(!prev||!prev.rect.width||prev.side===t.dataset.side||!t.animate)continue;const r=t.getBoundingClientRect();if(r.width)t.animate([{transform:'translate('+(prev.rect.left-r.left)+'px,'+(prev.rect.top-r.top)+'px) scale(.9)',opacity:.7},{transform:'translate(0,0) scale(1.12)',opacity:1,offset:.78},{transform:'translate(0,0) scale(1)',opacity:1}],{duration:650,easing:'cubic-bezier(.2,.75,.25,1)'});}});
 return figure;
}
function renderDailyPlan(){
 const today=dayKey(), root=$('dailyPlan')||el('section');root.id='dailyPlan';
 const oldTiles=new Map([...root.querySelectorAll('[data-week-juz]')].map(t=>[t.dataset.weekJuz,{rect:t.getBoundingClientRect(),side:t.dataset.side}]));
 if(!root.isConnected)$('progress').querySelector('.heading').after(root);
 root.replaceChildren();root.style.cssText='display:grid;gap:12px;margin:12px 0';
 const logs=data.revisions, plans=data.dailyPlans||{}, now=new Date(), month=new Date(now.getFullYear(),now.getMonth(),1);
 const forDay=k=>dailyFullLogs(k,logs);
 const slots=k=>dayTaskSlots(k,plans);
 const goal=dailyGoal(), daily=goalTotal(), monthDays=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
 const statuses=k=>dayTaskStatuses(k,plans,logs);
 const counts=rows=>['nazirah','manzil'].map(a=>rows.filter(x=>x.a===a).length);
 const goalBox=el('section','goal-box'),goalInfo=el('div');goalInfo.append(el('h2','','Set daily target'),el('p','',daily+' Juz per day · '+(daily*10)+' in 10 days · '+(daily*monthDays)+' this month'));
 const control=el('div','goal-controls'),inputs={};
 for(const a of ['nazirah','manzil']){const label=el('label','goal-field '+a);label.append(el('span','',taskLabel(a)));const select=el('select');select.setAttribute('aria-label',taskLabel(a)+' Juz per day');for(let n=0;n<=3;n++){const o=el('option','',String(n));o.value=n;select.append(o);}select.value=goal[a];inputs[a]=select;label.append(select);control.append(label);}
 control.append(button('Save target',()=>{const next={customSplit:true,nazirah:Number(inputs.nazirah.value),manzil:Number(inputs.manzil.value)};if(next.nazirah+next.manzil===0){toast('Choose at least one Juz per day.');return;}const old=data.dailyTarget;data.dailyTarget=next;if(!save()){if(old===undefined)delete data.dailyTarget;else data.dailyTarget=old;return;}renderProgress();toast('Daily target saved');},'primary'));goalBox.append(goalInfo,control);root.append(goalBox);
 const charts=el('div','goal-charts');
 for(const [label,start,days] of [['Today',today,1],['Last 10 days',tenDayStart(now),10],['This month',dayKey(month),monthDays]]){
   const rows=fullJuzLogs(logs.filter(r=>{const k=dayKey(new Date(r.time));return k>=start&&k<=today})),ns=counts(rows),actual=rows.length,total=daily*days;
   const remaining=Math.max(0,total-actual),percent=Math.round(100*Math.min(actual,total)/total);
   const c=el('div','goal-card'),ring=el('div','goal-ring'),nazPct=Math.min(100,100*ns[0]/total),manPct=Math.min(100,nazPct+100*ns[1]/total);
   ring.style.background='conic-gradient(#098e89 0 '+nazPct+'%,#8964ce '+nazPct+'% '+manPct+'%,#e8ebe8 '+manPct+'% 100%)';
   ring.remove();
   c.append(el('strong','goal-period',label),el('div','goal-count',actual+'/'+total+' Juz'),el('small','',remaining?remaining+' left':actual>total?'Target exceeded by '+(actual-total):'Target reached ✓'),el('small','', 'Nazira '+ns[0]+'/'+goal.nazirah*days+' · Manzil '+ns[1]+'/'+goal.manzil*days));
   if(days>1)c.append(el('small','',quranCoverage(rows,1).complete+' complete Quran'+(quranCoverage(rows,1).complete===1?'':'s')));
   charts.append(c);
 }
 root.append(charts);
 const taskColumns=el('div','goal-task-columns'),todayCol=el('section'),historyCol=el('section');for(const col of [todayCol,historyCol])col.style.cssText='display:grid;gap:8px;min-width:0;overflow-wrap:anywhere';taskColumns.append(todayCol,historyCol);root.append(taskColumns);todayCol.append(el('h2','','Daily tasks'));
 const status=statuses(today),planned=status.filter(x=>x.j).length;todayCol.append(el('strong','',status.filter(x=>x.done).length+'/'+planned+' selected tasks completed'),el('small','','Select '+goal.nazirah+' Nazira and '+goal.manzil+' Manzil Juz. Existing selected tasks are kept when you change the target.'));
 visibleTaskSlots(status).forEach(x=>{const i=x.i;const row=el('div');row.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap';const sel=el('select');sel.setAttribute('aria-label',taskLabel(x.a)+' task '+(i>=4?3:i%2+1));for(const j of [0,...range(30)]){const o=el('option','',j?'Juz '+j:'Select Juz');o.value=j;sel.append(o)}sel.value=x.j;sel.onchange=()=>{const p=(data.dailyPlans??={});const before=p[today];const v=slots(today).map(t=>t.j);v[i]=Number(sel.value);p[today]=v;if(!save()){if(before===undefined)delete p[today];else p[today]=before;}renderDailyPlan();renderReaderTasks()};const b=button(x.done?'Completed ✓':'Mark completed',()=>markDailyTask(i,today),x.done?'daily-plan-done':'');b.disabled=!x.j||x.done;row.append(el('strong','',taskLabel(x.a)),sel,b);todayCol.append(row)});
 historyCol.append(el('h2','','Previous three days'));
 for(let i=1;i<=3;i++){
  const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()-i),k=dayKey(d),ss=statuses(k),rows=forDay(k),n=ss.filter(x=>x.done).length;
  const box=el('div','daily-history-card');box.append(el('strong','daily-history-date',(i===1?'Yesterday · ':'')+k+' · '+(ss.some(x=>x.j)?(n===ss.filter(x=>x.j).length?'Completed':n+'/'+ss.filter(x=>x.j).length+' completed'):'No tasks set')));
  for(const a of ['nazirah','manzil']){
   const line=el('div','daily-history-line');line.append(el('strong','daily-history-label '+a,taskLabel(a)));
   const done=rows.filter(x=>x.a===a);for(const x of done){const chip=el('span','history-juz is-done '+a,'Juz '+x.j+' ✓');chip.title=taskLabel(a)+' completed';line.append(chip);}
   for(const x of ss.filter(x=>x.a===a&&x.j&&!x.done)){const chip=button('Juz '+x.j+' · Left',()=>markDailyTask(x.i,k),'history-juz is-pending');chip.title='Complete remaining task from '+k;line.append(chip);}
   for(const x of ss.filter(x=>x.a===a&&x.j&&x.done)){
    const late=logs.some(r=>taskLogDay(r)===k&&dayKey(new Date(r.time))>k&&activityOf(r)===a&&Number(r.j)===x.j);
    if(late)line.append(el('span','history-juz is-done '+a,'Juz '+x.j+' ✓ late'));
   }
   if(!done.length&&!ss.some(x=>x.a===a&&x.j&&!x.done))line.append(el('span','daily-history-none','None'));
   box.append(line);
  }
  historyCol.append(box);
 }
 root.append(renderTenDayFigure(tenDayLogs(now),oldTiles));
 const monthlyRows=fullJuzLogs(logs.filter(r=>{const k=dayKey(new Date(r.time));return k>=dayKey(month)&&k<=today})),monthlyCoverage=quranCoverage(monthlyRows,Math.max(1,Math.ceil(daily*monthDays/30)));
 const coverageBox=el('section','goal-coverage');coverageBox.append(el('h2','','Monthly Quran coverage'),el('small','','Distinct Juz per complete Quran · independent of activity target'));
 for(let cycle=1;cycle<=Math.max(1,Math.ceil(daily*monthDays/30));cycle++){const n=monthlyCoverage.counts.filter(x=>x>=cycle).length;coverageBox.append(el('div','','Quran '+cycle+' · '+n+'/30 distinct Juz'));}
 coverageBox.append(el('strong','',monthlyCoverage.complete+' complete Quran'+(monthlyCoverage.complete===1?'':'s')));root.append(coverageBox);
 const logging=el('label','','Unplanned Juz logging mode ');logging.append(activitySelect);root.append(logging);
 renderReaderTasks();
}
// Refresh today's badges after returning to the app or crossing midnight.
document.addEventListener('visibilitychange',()=>{if(!document.hidden){renderReaderTasks();if(!$('progress').hidden)renderDailyPlan();}});
let lastTaskDay=dayKey();setInterval(()=>{const k=dayKey();if(k!==lastTaskDay){lastTaskDay=k;renderReaderTasks();if(!$('progress').hidden)renderDailyPlan();}},30000);

