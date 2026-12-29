'use strict';
// Account-first storage: localStorage is only a cache and offline retry queue.
const CLOUD_KEY='movie-time-cloud-v2';
let cloudMeta={account:null,revision:0,pending:[]},baseCloud=null,legacyCloud=null,cloudVerified=false,cloudBusy=false,cloudAgain=false,cloudTimer=null,cloudDelay=1500,cloudSavedAt=null,cloudStarted=false,cloudName='',cloudMode='loading';
try{const c=JSON.parse(localStorage.getItem(CLOUD_KEY)||'null');if(c&&typeof c==='object'){cloudMeta.account=typeof c.account==='string'?c.account:null;cloudMeta.revision=Number(c.revision)||0;cloudMeta.pending=Array.isArray(c.pending)?c.pending.filter(b=>b&&typeof b.id==='string'&&Array.isArray(b.ops)&&b.ops.length).slice(0,5000):[];cloudSavedAt=Number(c.savedAt)||null}}catch{}
const OUTBOX_PREFIX='movie-time-outbox-v1:';
const outboxKey=(account,id)=>OUTBOX_PREFIX+(account||'unbound')+':'+id;
function persistOutbox(batch){try{localStorage.setItem(outboxKey(cloudMeta.account,batch.id),JSON.stringify(batch));return true}catch{return false}}
function restoreOutbox(account,includeUnbound=false){
 const found=new Map(cloudMeta.pending.map(b=>[b.id,b]));
 try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key||!(key.startsWith(OUTBOX_PREFIX+(account||'unbound')+':')||(includeUnbound&&key.startsWith(OUTBOX_PREFIX+'unbound:'))))continue;
 const b=JSON.parse(localStorage.getItem(key)||'null');if(b&&typeof b.id==='string'&&Array.isArray(b.ops)&&b.ops.length)found.set(b.id,b)}}catch{}
 const existing=new Set(cloudMeta.pending.map(b=>b.id));cloudMeta.pending=[...cloudMeta.pending,...[...found.values()].filter(b=>!existing.has(b.id)).sort((a,b)=>(a.created||0)-(b.created||0))];
}
function ackOutbox(batch){try{localStorage.removeItem(outboxKey(cloudMeta.account,batch.id));localStorage.removeItem(outboxKey(null,batch.id))}catch{}}
function bindOutbox(account){
 for(const b of cloudMeta.pending){try{localStorage.setItem(outboxKey(account,b.id),JSON.stringify(b));localStorage.removeItem(outboxKey(null,b.id))}catch{}}
}
const cloneCloud=x=>JSON.parse(JSON.stringify(x)),eqCloud=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const blankCloud=()=>({watchlist:[],watched:[],reviews:{},collections:[],profile:'Bhakti',extraCatalog:[]});
const snapCloud=()=>cloneCloud({watchlist:state.watchlist,watched:state.watched,reviews:state.reviews,collections:state.collections,profile:state.profile,extraCatalog:catalogueRows});
function cacheCloud(){try{localStorage.setItem(CLOUD_KEY,JSON.stringify({...cloudMeta,savedAt:cloudSavedAt}));localStorage.setItem('movie-time-v1',JSON.stringify(state));localStorage.setItem('movie-time-extra-catalog-v1',JSON.stringify(catalogueRows));return true}catch{return false}}
function cloudReviewMessage(){return cloudMeta.pending.length?'Waiting for local database confirmation. Keep MOVIE TIME open until Saved to SQLite.':cloudVerified?'Saved reviews are stored on this computer.':'Waiting for the local database.'}
function cloudAccountHTML(){return typeof accountPanel==='function'?accountPanel():'<section class="account-panel">Local library</section>'}
function accountRefresh(){const el=$('#accountMount');if(el)el.innerHTML=cloudAccountHTML()}
function cloudStatus(mode,detail=''){
 cloudMode=mode;const bar=$('#syncBar');if(!bar)return;
 const labels={loading:'Connecting to local database',saving:'Saving to database…',saved:'Saved to SQLite',offline:'Database sync pending',error:'Database sync pending',signin:'Database connection pending'};
 bar.dataset.status=mode;$('#syncLabel').textContent=labels[mode];$('#syncDetail').textContent=detail||({loading:'Retrieving your library.',saving:'Keep this tab open until saved.',saved:'Your library is stored on this computer.',offline:'Changes are queued until you reconnect.',error:'Your changes remain pending.',signin:'Start the local server to save your library.'}[mode]);
 $('#syncRetry').hidden=!['offline','error'].includes(mode);$('#syncSignIn').hidden=true;
 const hint=$('#reviewSyncHint');if(hint)hint.textContent=cloudReviewMessage();accountRefresh()
}
function diffCloud(before,after){
 const ops=[];for(const list of ['watchlist','watched']){const a=new Set(before[list]||[]),b=new Set(after[list]||[]);for(const id of a)if(!b.has(id))ops.push({type:'membership',list,id,value:false});for(const id of b)if(!a.has(id))ops.push({type:'membership',list,id,value:true})}
 for(const id of new Set([...Object.keys(before.reviews||{}),...Object.keys(after.reviews||{})])){const a=before.reviews?.[id],b=after.reviews?.[id];if(!b&&a)ops.push({type:'review.delete',id});else if(b&&!eqCloud(a,b))ops.push({type:'review.set',id,value:b})}
 const a=new Map((before.collections||[]).map(c=>[c.id,c])),b=new Map((after.collections||[]).map(c=>[c.id,c]));
 for(const [id] of a)if(!b.has(id))ops.push({type:'collection.delete',id});
 for(const [id,c] of b){const old=a.get(id);if(!old)ops.push({type:'collection.create',value:c});else{if(old.name!==c.name)ops.push({type:'collection.rename',id,value:c.name});const x=new Set(old.items||[]),y=new Set(c.items||[]);for(const title of x)if(!y.has(title))ops.push({type:'collection.item',id,title,value:false});for(const title of y)if(!x.has(title))ops.push({type:'collection.item',id,title,value:true})}}
 if(before.profile!==after.profile)ops.push({type:'profile',value:after.profile});const ids=new Set((before.extraCatalog||[]).map(r=>r[0]));
 for(const row of after.extraCatalog||[])if(!ids.has(row[0]))ops.push({type:'extra.add',value:row});return ops
}
function applyCloud(input,operations){
 const s=cloneCloud(input||blankCloud());s.watchlist||=[];s.watched||=[];s.reviews||={};s.collections||=[];s.extraCatalog||=[];
 for(const op of operations){if(!op||typeof op!=='object')continue;const {type,id,value}=op;
 if(type==='membership'&&['watchlist','watched'].includes(op.list)){s[op.list]=s[op.list].filter(x=>x!==id);if(value)s[op.list].push(id)}
 else if(type==='review.set'&&typeof id==='string'&&(get(id)||/^Q\d+$/.test(id)))s.reviews[id]=value;
 else if(type==='review.delete')delete s.reviews[id];
 else if(type==='collection.create'&&value){const c=s.collections.find(x=>x.id===value.id);if(c)c.items=[...new Set([...c.items,...(value.items||[])])];else s.collections.push(cloneCloud(value))}
 else if(type==='collection.delete')s.collections=s.collections.filter(c=>c.id!==id);
 else if(type==='collection.rename'){const c=s.collections.find(x=>x.id===id);if(c)c.name=value}
 else if(type==='collection.item'){const c=s.collections.find(x=>x.id===id);if(c){c.items=c.items.filter(x=>x!==op.title);if(value)c.items.push(op.title)}}
 else if(type==='profile'&&typeof value==='string')s.profile=value;
 else if(type==='extra.add'&&Array.isArray(value)&&!s.extraCatalog.some(x=>x[0]===value[0]))s.extraCatalog.push(value)
 }return s
}
function mergeLegacy(remote,local){
 const out=cloneCloud(remote||blankCloud());if(!local)return out;
 for(const list of ['watchlist','watched'])out[list]=[...new Set([...(out[list]||[]),...(local[list]||[])])];
 for(const [id,r] of Object.entries(local.reviews||{})){const old=out.reviews[id];if(!old||(Date.parse(r.date)||0)>(Date.parse(old.date)||0))out.reviews[id]=r}
 for(const c of local.collections||[]){const old=out.collections.find(x=>x.id===c.id);if(old)old.items=[...new Set([...old.items,...c.items])];else out.collections.push(c)}
 if(out.profile==='Bhakti'&&local.profile&&local.profile!=='Bhakti')out.profile=local.profile;
 for(const row of local.extraCatalog||[])if(!out.extraCatalog.some(x=>x[0]===row[0]))out.extraCatalog.push(row);
 return out
}
function enqueueCloud(ops,first=false){let batches=[];for(let i=0;i<ops.length;i+=80)batches.push({id:'mt_'+(crypto.randomUUID?.()||Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)),ops:ops.slice(i,i+80),created:Date.now()+i});for(const b of batches)persistOutbox(b);cloudMeta.pending=first?[...batches,...cloudMeta.pending]:[...cloudMeta.pending,...batches]}
function assignCloud(data){
 const rows=Array.isArray(data.extraCatalog)?data.extraCatalog:[];for(const row of rows)addCatalogueRow(row);catalogueRows=rows.filter(row=>Array.isArray(row)&&/^Q\d+$/.test(row[0]));
 const s={watchlist:Array.isArray(data.watchlist)?[...new Set(data.watchlist.filter(get))]:[],watched:Array.isArray(data.watched)?[...new Set(data.watched.filter(get))]:[],reviews:{},collections:[],profile:typeof data.profile==='string'&&data.profile.trim()?data.profile.trim().slice(0,40):'Bhakti'};
 for(const [id,r] of Object.entries(data.reviews||{}))if(get(id)&&r&&verdicts.some(v=>v.id===r.verdict))s.reviews[id]={verdict:r.verdict,text:String(r.text||'').slice(0,1800),date:String(r.date||''),rating:validRating(r.rating),vibes:cleanVibes(r.vibes)};
 s.collections=Array.isArray(data.collections)?data.collections.filter(c=>c&&/^c[a-z0-9]+$/.test(c.id)&&typeof c.name==='string'&&Array.isArray(c.items)).map(c=>({id:c.id,name:c.name.slice(0,60),items:[...new Set(c.items.filter(get))]})):[];
 const changed=!eqCloud(s,state);state=s;baseCloud=snapCloud();cacheCloud();if(changed){refreshView();refreshDetail()}else updateChrome();accountRefresh()
}
function cloudLocalSave(){if(!cloudStarted)return;const now=snapCloud(),ops=diffCloud(baseCloud||blankCloud(),now);baseCloud=now;if(ops.length){enqueueCloud(ops);const cached=cacheCloud();cloudStatus('saving',cached?'Saving changes to SQLite.':'Keep this tab open until Saved to SQLite.');void syncCloud()}}
async function requestCloud(method,body){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{const json=body?JSON.stringify(body):undefined;const r=await fetch('/api/library',{method,headers:body?{'Content-Type':'application/json','X-Movie-Account':cloudMeta.account||''}:undefined,body:json,credentials:'same-origin',cache:'no-store',signal:controller.signal,keepalive:!!json&&json.length<45000});const ct=r.headers.get('content-type')||'';
 if(!ct.includes('application/json')){const e=Error('Connect to the local server.');e.status=r.redirected||r.status===401?401:503;throw e}
 const data=await r.json();if(!r.ok){const e=Error(data.error||'Local database unavailable.');e.status=r.status;throw e}
 if(!data||typeof data.account!=='string'||!data.state||!Number.isFinite(data.revision))throw Error('Invalid library response.');return data
 }finally{clearTimeout(timer)}
}
function acceptCloud(remote){cloudMeta.account=remote.account;cloudMeta.revision=remote.revision;cloudSavedAt=remote.updatedAt||cloudSavedAt;cloudName=remote.name||'Local profile';assignCloud(applyCloud(remote.state,cloudMeta.pending.flatMap(x=>x.ops)))}
async function syncCloud(refresh=false){
 if(!cloudStarted)return;if(cloudBusy){cloudAgain=true;return}
 cloudBusy=true;cloudAgain=false;let failed=false;clearTimeout(cloudTimer);
 try{if(!cloudVerified||refresh){cloudStatus('loading',cloudMeta.pending.length?'Connecting to sync pending changes.':'Retrieving your saved library.');const remote=await requestCloud('GET');
 if(cloudMeta.account&&cloudMeta.account!==remote.account){for(const b of cloudMeta.pending)persistOutbox(b);try{if(cloudMeta.pending.length)localStorage.setItem('movie-time-pending-'+cloudMeta.account,JSON.stringify(cloudMeta.pending));cloudMeta.pending=JSON.parse(localStorage.getItem('movie-time-pending-'+remote.account)||'[]');localStorage.removeItem('movie-time-pending-'+remote.account)}catch{cloudMeta.pending=[]}restoreOutbox(remote.account);legacyCloud=null}
 else if(!cloudMeta.account&&legacyCloud){const merged=mergeLegacy(remote.state,legacyCloud);enqueueCloud(diffCloud(remote.state,merged),true)}
 restoreOutbox(remote.account,!cloudMeta.account);bindOutbox(remote.account);cloudVerified=true;legacyCloud=null;acceptCloud(remote)}
 while(cloudMeta.pending.length){cloudStatus('saving',cloudMeta.pending.length+' pending '+(cloudMeta.pending.length===1?'change batch':'change batches')+'.');const batch=cloudMeta.pending[0];const r=await requestCloud('POST',{batchId:batch.id,operations:batch.ops});if(r.account!==cloudMeta.account){cloudVerified=false;throw Error('Account changed. Reconnect to sync.')}cloudMeta.pending=cloudMeta.pending.filter(x=>x.id!==batch.id);ackOutbox(batch);acceptCloud(r)}
 cloudDelay=1500;cacheCloud();cloudStatus('saved',cloudSavedAt?'Last synced '+new Date(cloudSavedAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})+' · local SQLite library':'Connected · local SQLite library')
 }catch(e){failed=true;const mode=e?.status===401?'signin':'error';if(mode==='signin'||e?.status===409)cloudVerified=false;const cached=cacheCloud();cloudStatus(mode,cached?(mode==='signin'?'Start the local server to save your changes.':String(e?.message||'Database unavailable.').slice(0,160)+' Changes remain queued.'):'Keep this tab open; browser cache unavailable. Download a backup.');if(mode!=='signin'&&![400,413,415].includes(e?.status)){cloudTimer=setTimeout(()=>void syncCloud(),cloudDelay);cloudDelay=Math.min(cloudDelay*2,45000)}}
 finally{cloudBusy=false;if(cloudAgain&&!failed)queueMicrotask(()=>void syncCloud())}
}
function downloadBackup(){const url=URL.createObjectURL(new Blob([JSON.stringify({format:'MOVIE TIME library backup',version:2,exportedAt:new Date().toISOString(),state:snapCloud()},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='movie-time-library-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Library backup downloaded')}
function cloudInit(){
 if(cloudStarted)return;cloudStarted=true;restoreOutbox(cloudMeta.account,!cloudMeta.account);baseCloud=snapCloud();legacyCloud=cloudMeta.account?null:cloneCloud(baseCloud);
 $('#syncRetry')?.addEventListener('click',()=>void syncCloud(true));
 document.addEventListener('click',e=>{if(e.target.closest('[data-library-backup]'))downloadBackup();if(e.target.closest('[data-cloud-signout]')){if(cloudMeta.pending.length||cloudBusy){e.preventDefault();toast('Wait until Saved to SQLite before signing out.');void syncCloud();return}if(cloudVerified){try{localStorage.removeItem('movie-time-v1');localStorage.removeItem('movie-time-extra-catalog-v1');localStorage.removeItem(CLOUD_KEY)}catch{}}}});
 window.addEventListener('online',()=>void syncCloud(true));window.addEventListener('offline',()=>cloudStatus('offline'));
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void syncCloud(true);else if(cloudMeta.pending.length)void syncCloud()});
 window.addEventListener('pagehide',()=>{for(const b of cloudMeta.pending)persistOutbox(b);if(cloudMeta.pending.length&&!cloudBusy)void syncCloud()});
 window.addEventListener('focus',()=>{if(cloudMeta.pending.length||!cloudVerified)void syncCloud(true)});
 cloudStatus('loading');void syncCloud()
}
