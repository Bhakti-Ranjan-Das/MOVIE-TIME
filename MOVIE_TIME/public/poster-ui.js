'use strict';
// Poster references are verified against each movie's source ID. Only fetch visible titles.
const posterSeed=window.MOVIE_POSTER_SEEDS||{};
const posterResolved=new Map(Object.entries(posterSeed));
const posterFailed=new Set(),posterPending=new Map(),posterAsked=new Set(),posterRetries=new Map();
let posterBusy=false,posterTimer=0,posterObserver;
const posterAllowImage=url=>{try{const u=new URL(url);return u.protocol==='https:'&&((u.hostname==='upload.wikimedia.org'&&u.pathname.startsWith('/wikipedia/'))||(u.hostname==='static.tvmaze.com'&&/^\/uploads\/images\/medium_portrait\/\d+\/\d+\.(jpg|jpeg|png|webp)$/i.test(u.pathname)))?u.origin+u.pathname:''}catch{return ''}};
const posterAllowSource=url=>{try{const u=new URL(url);return u.protocol==='https:'&&((/^[a-z-]+\.wikipedia\.org$/.test(u.hostname)&&decodeURIComponent(u.pathname).startsWith('/wiki/File:'))||(u.hostname==='www.tvmaze.com'&&/^\/shows\/\d+\/[a-z0-9-]+$/i.test(u.pathname)))?u.href:''}catch{return ''}};
const posterMeta=t=>[(t.type==='Series'?'Series':'Film'),t.year||''].filter(Boolean).join(' · ');
const posterPalette=t=>Math.abs([...t.id].reduce((v,c)=>(v*31+c.charCodeAt(0))|0,0))%6;
const starterSeriesImdb={familyman:'tt9544034',panchayat:'tt12004706',stranger:'tt4574334',moneyheist:'tt6468322'};
function posterRecord(id){const x=posterResolved.get(id);return Array.isArray(x)&&posterAllowImage(x[0])&&posterAllowSource(x[1])&&!posterFailed.has(id)?x:null}
try{const raw=JSON.parse(localStorage.getItem('movie-time-poster-refs-v3')||'{}');for(const [id,x] of Object.entries(raw).slice(-750))if(!posterResolved.has(id)&&Array.isArray(x)&&x[1]>Date.now()&&(x[0]&&posterAllowImage(x[0][0])&&posterAllowSource(x[0][1])))posterResolved.set(id,x[0])}catch{}
function posterHTML(t,variant='card'){
 const rec=posterRecord(t.id),name=escapeHTML(t.name),id=escapeHTML(t.id);
 return '<span class="real-poster-slot poster-'+variant+' poster-theme-'+posterPalette(t)+'" data-poster-id="'+id+'" data-poster-variant="'+variant+'" aria-label="'+name+' poster">'+(rec?'<img class="real-poster-image" src="'+escapeHTML(posterAllowImage(rec[0]))+'" alt="'+name+' poster" loading="'+(variant==='hero'?'eager':'lazy')+'" decoding="async" referrerpolicy="no-referrer">':'')+'<span class="poster-fallback"><span class="poster-fallback-mark" aria-hidden="true">'+(t.type==='Series'?'TV':'FILM')+'</span><span class="poster-fallback-title">'+name+'</span><span class="poster-fallback-meta">'+escapeHTML(posterMeta(t))+'</span><small>'+(rec?'Loading poster…':!posterResolved.has(t.id)&&!posterFailed.has(t.id)?'Finding poster…':'Official poster unavailable')+'</small></span></span>';
}
function posterCreditHTML(t){const r=posterRecord(t.id);return '<span class="poster-credit" data-poster-credit="'+escapeHTML(t.id)+'">'+(r?'<a href="'+escapeHTML(posterAllowSource(r[1]))+'" target="_blank" rel="noopener noreferrer">'+(r[3]==='TVmaze'?'Poster via TVmaze':'Poster source and rights information')+'</a>. ':'')+'</span>'}
function rememberPosterCache(id,value){
 try{const data=JSON.parse(localStorage.getItem('movie-time-poster-refs-v3')||'{}');delete data[id];data[id]=[value,Date.now()+(value?7*864e5:12*36e5)];const entries=Object.entries(data).slice(-750);localStorage.setItem('movie-time-poster-refs-v3',JSON.stringify(Object.fromEntries(entries)))}catch{}
}
function updatePosterSlots(id){
 const t=get(id);if(!t)return;
 const r=posterRecord(id);
 document.querySelectorAll('[data-poster-id="'+id+'"]').forEach(el=>{
  const existing=el.querySelector('img');if(r&&!existing){const img=document.createElement('img');img.className='real-poster-image';img.alt=t.name+' poster';img.loading=el.dataset.posterVariant==='hero'?'eager':'lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.src=posterAllowImage(r[0]);el.prepend(img)}
  if(!r)existing?.remove();const loaded=el.querySelector('img');el.classList.toggle('has-real-poster',!!r&&!!loaded?.complete&&loaded.naturalWidth>0);
  const small=el.querySelector('.poster-fallback small');if(small)small.textContent=r?'Loading poster…':posterResolved.has(id)||posterFailed.has(id)?'Official poster unavailable':'Finding poster…';
 });
 document.querySelectorAll('[data-poster-credit="'+id+'"]').forEach(el=>{el.innerHTML=r?'<a href="'+escapeHTML(posterAllowSource(r[1]))+'" target="_blank" rel="noopener noreferrer">'+(r[3]==='TVmaze'?'Poster via TVmaze':'Poster source and rights information')+'</a>. ':''});
}
function queuePoster(id){
 if(posterResolved.has(id)||posterAsked.has(id)||posterPending.has(id)||posterFailed.has(id))return;
 const t=get(id);if(!t)return;
 const wd=sourceKey(t);let article='';
 try{if(t.catalogArticle){const u=new URL(t.catalogArticle);if(u.hostname==='en.wikipedia.org')article=decodeURIComponent(u.pathname.split('/wiki/')[1]||'').replace(/_/g,' ')}}catch{}
 const imdb=imdbInfo(t).id||starterSeriesImdb[t.id]||null;
 if(!wd&&!article&&!(imdb&&t.type==='Series')){posterResolved.set(id,null);updatePosterSlots(id);return}
 posterPending.set(id,{id,wd:wd||null,article,imdb,type:t.type});clearTimeout(posterTimer);posterTimer=setTimeout(runPosterQueue,100)
}
function retryPoster(id){
 posterAsked.delete(id);const n=(posterRetries.get(id)||0)+1;posterRetries.set(id,n);
 if(n>2){posterFailed.add(id);updatePosterSlots(id);return}
 setTimeout(()=>{if(document.querySelector('[data-poster-id="'+id+'"]'))queuePoster(id)},n*1800);
}
async function runPosterQueue(){
 if(posterBusy||!posterPending.size)return;
 posterBusy=true;const items=[...posterPending.values()].slice(0,12);for(const x of items){posterPending.delete(x.id);posterAsked.add(x.id)}
 try{
  const r=await fetch('/api/posters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items})});
  if(!r.ok)throw Error('Poster lookup unavailable');
  const data=await r.json();
  for(const x of items){if(!Object.hasOwn(data.results||{},x.id)){retryPoster(x.id);continue}const rec=data.results[x.id];const value=Array.isArray(rec)&&posterAllowImage(rec[0])&&posterAllowSource(rec[1])?rec:null;posterResolved.set(x.id,value);rememberPosterCache(x.id,value);updatePosterSlots(x.id)}
 }catch{for(const x of items)retryPoster(x.id)}
 finally{posterBusy=false;if(posterPending.size)posterTimer=setTimeout(runPosterQueue,250)}
}
function initPosters(){
 // MutationObserver handles pagination, search, hero selection, modal details, collections.
 if(typeof IntersectionObserver==='undefined'||typeof MutationObserver==='undefined')return;
 posterObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){posterObserver.unobserve(e.target);queuePoster(e.target.dataset.posterId)}},{rootMargin:'180px 100px'});
 const watch=node=>{if(node.nodeType!==1)return;if(node.matches?.('[data-poster-id]')&&!posterResolved.has(node.dataset.posterId))posterObserver.observe(node);node.querySelectorAll?.('[data-poster-id]').forEach(el=>{if(!posterResolved.has(el.dataset.posterId))posterObserver.observe(el)})};
 watch(document.body);
 const ready=image=>{if(image?.matches?.('.real-poster-image')&&image.naturalWidth>0)image.closest('[data-poster-id]')?.classList.add('has-real-poster')};
 document.addEventListener('load',e=>ready(e.target),true);document.querySelectorAll('.real-poster-image').forEach(ready);
 window.addEventListener('online',()=>{for(const id of posterFailed){posterFailed.delete(id);posterAsked.delete(id);posterRetries.delete(id);if(document.querySelector('[data-poster-id="'+id+'"]'))queuePoster(id)}});
 new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(watch))).observe(document.body,{childList:true,subtree:true});
 document.addEventListener('error',e=>{const image=e.target;if(!image?.matches?.('.real-poster-image'))return;const id=image.closest('[data-poster-id]')?.dataset.posterId;if(!id)return;posterResolved.delete(id);posterAsked.delete(id);posterFailed.delete(id);rememberPosterCache(id,null);updatePosterSlots(id);retryPoster(id)},true)
}
