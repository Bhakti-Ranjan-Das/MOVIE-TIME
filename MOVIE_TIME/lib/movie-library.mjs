const starter=new Set(['dune','interstellar','oppenheimer','rrr','kantara','12thfail','darkknight','shawshank','familyman','panchayat','stranger','moneyheist']);
const goodId=x=>typeof x==='string'&&(starter.has(x)||/^(?:Q\d{1,20}|M[a-f0-9]{16})$/.test(x));
const goodCollection=x=>typeof x==='string'&&/^c[a-z0-9]{1,50}$/.test(x);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x),str=(x,n)=>typeof x==='string'?x.slice(0,n):'';
const reject=m=>{throw Error(m)},own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const list=a=>Array.isArray(a)?[...new Set(a.filter(goodId))].slice(0,20000):[];
const verdicts=new Set(['love','worth','mixed','skip']);
export const emptyLibrary=()=>({watchlist:[],watched:[],reviews:{},collections:[],profile:'Bhakti',extraCatalog:[]});
function review(r){if(!object(r)||!verdicts.has(r.verdict))reject('Invalid review.');let n=Number(r.rating),vibes={};for(const k of ['action','emotion','humour','suspense','imagination']){let v=Number(r.vibes?.[k]);if(Number.isInteger(v)&&v>=1&&v<=5)vibes[k]=v}return {verdict:r.verdict,text:str(r.text,1800),date:typeof r.date==='string'&&Number.isFinite(Date.parse(r.date))?new Date(r.date).toISOString():'',rating:Number.isInteger(n)&&n>=1&&n<=10?n:null,vibes}}
function collection(c){if(!object(c)||!goodCollection(c.id)||!String(c.name||'').trim())reject('Invalid collection.');return {id:c.id,name:str(c.name,60).trim(),items:list(c.items)}}
function extra(a){if(!Array.isArray(a)||!/^Q\d{1,20}$/.test(a[0])||typeof a[1]!=='string'||!a[1].trim()||!['Movie','Series'].includes(a[3]))reject('Invalid title metadata.');return [a[0],str(a[1],240),Number.isInteger(a[2])&&a[2]>=1800&&a[2]<=2100?a[2]:null,a[3],Array.isArray(a[4])?a[4].filter(x=>typeof x==='string').slice(0,12).map(x=>str(x,60)):[],str(a[5],100),str(a[6],1000),Array.isArray(a[7])?a[7].filter(x=>typeof x==='string').slice(0,12).map(x=>str(x,240)):[]]}
export function normalize(raw){const s=emptyLibrary();if(!object(raw))return s;s.watchlist=list(raw.watchlist);s.watched=list(raw.watched);if(object(raw.reviews))for(const [id,r] of Object.entries(raw.reviews).slice(0,5000)){if(goodId(id))try{s.reviews[id]=review(r)}catch{}}if(Array.isArray(raw.collections))for(const c of raw.collections.slice(0,1000))try{const x=collection(c);if(!s.collections.some(y=>y.id===x.id))s.collections.push(x)}catch{};if(typeof raw.profile==='string'&&raw.profile.trim())s.profile=str(raw.profile.trim(),40);if(Array.isArray(raw.extraCatalog))for(const r of raw.extraCatalog.slice(0,5000))try{const x=extra(r);if(!s.extraCatalog.some(y=>y[0]===x[0]))s.extraCatalog.push(x)}catch{};return s}
export function applyOperations(input,ops){
 if(!Array.isArray(ops)||!ops.length||ops.length>150)reject('Invalid operation batch.');
 const s=normalize(input);
 for(const op of ops){if(!object(op))reject('Invalid operation.');const {type,id,value}=op;
  if(type==='membership'){if(!['watchlist','watched'].includes(op.list)||!goodId(id)||typeof value!=='boolean')reject('Invalid list mutation.');if(value&&!s[op.list].includes(id)){if(s[op.list].length>=20000)reject('Library capacity reached.');s[op.list].push(id)}else if(!value)s[op.list]=s[op.list].filter(x=>x!==id)}
  else if(type==='review.set'){if(!goodId(id))reject('Invalid review title.');if(!own(s.reviews,id)&&Object.keys(s.reviews).length>=5000)reject('Review capacity reached.');s.reviews[id]=review(value)}
  else if(type==='review.delete'){if(!goodId(id))reject('Invalid review title.');delete s.reviews[id]}
  else if(type==='collection.create'){const c=collection(value),old=s.collections.find(x=>x.id===c.id);if(old)old.items=list([...old.items,...c.items]);else{if(s.collections.length>=1000)reject('Collection capacity reached.');s.collections.push(c)}}
  else if(type==='collection.delete'){if(!goodCollection(id))reject('Invalid collection.');s.collections=s.collections.filter(x=>x.id!==id)}
  else if(type==='collection.rename'){if(!goodCollection(id)||typeof value!=='string'||!value.trim())reject('Invalid collection name.');const c=s.collections.find(x=>x.id===id);if(c)c.name=str(value.trim(),60)}
  else if(type==='collection.item'){if(!goodCollection(id)||!goodId(op.title)||typeof value!=='boolean')reject('Invalid collection item.');const c=s.collections.find(x=>x.id===id);if(c){c.items=c.items.filter(x=>x!==op.title);if(value){if(c.items.length>=20000)reject('Collection capacity reached.');c.items.push(op.title)}}}
  else if(type==='profile'){if(typeof value!=='string'||!value.trim())reject('Invalid profile.');s.profile=str(value.trim(),40)}
  else if(type==='extra.add'){const row=extra(value);if(!s.extraCatalog.some(x=>x[0]===row[0])){if(s.extraCatalog.length>=5000)reject('Title capacity reached.');s.extraCatalog.push(row)}}
  else reject('Unknown operation.');
 }
 if(new TextEncoder().encode(JSON.stringify(s)).length>1700000)reject('Library storage limit reached; download a backup.');return s
}
function rowState(r){return r?normalize(JSON.parse(r.state_json)):emptyLibrary()}
const select='SELECT state_json,revision,recent_batches,updated_at FROM movie_library WHERE user_id=?';
export async function readLibrary(db,user){const r=await db.prepare(select).bind(user).first();return {state:rowState(r),revision:Number(r?.revision||0),updatedAt:r?.updated_at||null}}
export async function writeLibrary(db,user,batchId,ops){
 if(typeof batchId!=='string'||!/^[-a-zA-Z0-9_]{8,100}$/.test(batchId))reject('Invalid mutation identifier.');
 await db.prepare('INSERT OR IGNORE INTO movie_library(user_id,state_json,revision,recent_batches,updated_at) VALUES(?,?,0,?,?)').bind(user,JSON.stringify(emptyLibrary()),'[]',Date.now()).run();
 const receipt=()=>db.prepare('SELECT revision FROM movie_library_batches WHERE user_id=? AND batch_id=?').bind(user,batchId).first();
 for(let i=0;i<12;i++){
  const r=await db.prepare(select).bind(user).first();
  let s=rowState(r),rev=Number(r.revision),done=JSON.parse(r.recent_batches||'[]');
  if(done.includes(batchId)||await receipt())return readLibrary(db,user);
  s=applyOperations(s,ops);const now=Date.now();
  // Update the library and commit the permanent idempotency receipt in one transaction.
  // The conditional INSERT is a no-op when another writer won this revision.
  const update=db.prepare('UPDATE movie_library SET state_json=?,revision=?,recent_batches=?,updated_at=? WHERE user_id=? AND revision=?').bind(JSON.stringify(s),rev+1,JSON.stringify([...done,batchId].slice(-128)),now,user,rev);
  const record=db.prepare("INSERT OR IGNORE INTO movie_library_batches(user_id,batch_id,revision,applied_at) SELECT user_id,?,revision,? FROM movie_library WHERE user_id=? AND revision=? AND json_extract(recent_batches,'$[#-1]')=?").bind(batchId,now,user,rev+1,batchId);
  const [result]=await db.batch([update,record]);
  if(Number(result.meta?.changes)===1)return {state:s,revision:rev+1,updatedAt:now};
  if(await receipt())return readLibrary(db,user);
 }
 const e=Error('Concurrent update; retry.');e.retryable=true;throw e
}
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Vary':'Cookie'}});
async function key(user){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user));return Array.from(new Uint8Array(bytes)).map(n=>n.toString(16).padStart(2,'0')).join('')}
function displayName(request){let name=request.headers.get('oai-authenticated-user-full-name');if(name&&request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8')try{name=decodeURIComponent(name)}catch{name=null};return name?str(name,100):'ChatGPT account'}
export async function handleLibrary(request,db){
 const user=request.headers.get('oai-authenticated-user-id');if(!user||user.length>300)return response({error:'Sign in with ChatGPT to synchronize your library.'},401);
 if(!db)return response({error:'Cloud storage unavailable.'},503);
 try{const account=await key(user),name=displayName(request);const expected=request.headers.get('x-movie-account');if(request.method==='POST'&&expected&&expected!==account)return response({error:'Account changed. Reconnect to synchronize.'},409);if(request.method==='GET')return response({account,name,...await readLibrary(db,user)});
 if(request.method!=='POST')return response({error:'Method not allowed.'},405);
 const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');if(site==='cross-site'||(origin&&origin!==new URL(request.url).origin&&site!=='same-origin'))return response({error:'Cross-site mutation rejected.'},403);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return response({error:'JSON required.'},415);
 if(Number(request.headers.get('content-length'))>1000000)return response({error:'Batch too large.'},413);const raw=await request.text();if(raw.length>1000000)return response({error:'Batch too large.'},413);
 let d;try{d=JSON.parse(raw)}catch{return response({error:'Invalid JSON.'},400)}
 if(!object(d)||typeof d.batchId!=='string'||!/^[-a-zA-Z0-9_]{8,100}$/.test(d.batchId))return response({error:'Invalid mutation.'},400);
 try{applyOperations(emptyLibrary(),d.operations)}catch(e){return response({error:e.message},400)}
 try{return response({account,name,...await writeLibrary(db,user,d.batchId,d.operations)})}catch(e){if(e.retryable)return response({error:e.message},409);if(/capacity|limit|Invalid|Unknown/.test(e.message))return response({error:e.message},400);throw e}
 }catch(e){console.error('Movie library request failed:',e?.name||'Error');return response({error:'Cloud storage temporarily unavailable.'},503)}
}
