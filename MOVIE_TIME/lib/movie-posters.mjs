// Poster references only: no generated covers, no unrelated photos, no image mirroring.
const WIKIS=['en','hi','or','ta','te','kn','ml','bn','mr','pa','es','fr','de','ja','ko','zh'];
const posterWord=/poster|one[\s_.-]?sheet|theatrical[\s_.-]?release|promotional[\s_.-]?poster/i;
const idPattern=/^(?:Q\d{1,20}|M[a-f0-9]{16}|[a-z0-9]{1,30})$/;
const qPattern=/^Q\d{1,20}$/;
const memo=new Map();
const maxMemo=3000;
const cleanTitle=s=>String(s||'').replace(/_/g,' ').normalize('NFKC').trim();
const normalTitle=s=>cleanTitle(s).toLowerCase();
const articleURL=(wiki,title)=>'https://'+wiki+'.wikipedia.org/wiki/'+encodeURIComponent(title.replace(/ /g,'_'));
const fileURL=(wiki,name)=>'https://'+wiki+'.wikipedia.org/wiki/File:'+encodeURIComponent(name.replace(/ /g,'_'));
const keyFor=x=>'v3:'+ (x.wd||'')+'|'+(x.imdb||'')+'|'+normalTitle(x.article)+'|'+(x.type||'');
function validArticle(s){return typeof s==='string'&&s.length>0&&s.length<=220&&!/[\u0000-\u001f|#]/.test(s)&&!/^(File|Category|Wikipedia|Help|Special|Template|Talk):/i.test(s)}
export function cleanItem(x){
 if(!x||typeof x.id!=='string'||!idPattern.test(x.id))return null;
 const wd=typeof x.wd==='string'&&qPattern.test(x.wd)?x.wd:null;
 const article=validArticle(x.article)?cleanTitle(x.article):'';
 const imdb=typeof x.imdb==='string'&&/^tt\d{5,12}$/.test(x.imdb)?x.imdb:null;
 const type=x.type==='Series'?'Series':x.type==='Movie'?'Movie':null;
 return wd||article||(imdb&&type)?{id:x.id,wd,article,imdb,type}:null;
}
const allowedImage=s=>{try{const u=new URL(s);return u.protocol==='https:'&&u.hostname==='upload.wikimedia.org'&&/^\/wikipedia\/(?:commons|[a-z-]+)\/(?:thumb\/)?[a-f0-9]\/[a-f0-9]{2}\/[^?]+/i.test(u.pathname)?u.origin+u.pathname:''}catch{return ''}};
const tvmazeImage=s=>{try{const u=new URL(s);return u.protocol==='https:'&&u.hostname==='static.tvmaze.com'&&/^\/uploads\/images\/medium_portrait\/\d+\/\d+\.(?:jpg|jpeg|png|webp)$/i.test(u.pathname)?u.origin+u.pathname:''}catch{return ''}};
const tvmazeSource=s=>{try{const u=new URL(s);return u.protocol==='https:'&&u.hostname==='www.tvmaze.com'&&/^\/shows\/\d+\/[a-z0-9-]+$/i.test(u.pathname)?u.origin+u.pathname:''}catch{return ''}};
export function tvmazeReference(show,item){
 if(item.type!=='Series'||!item.imdb||show?.externals?.imdb!==item.imdb)return null;
 const image=tvmazeImage(show?.image?.medium),source=tvmazeSource(show?.url);
 return image&&source?[image,source,String(show.name||''),'TVmaze']:null;
}
async function lookupSeries(item,fetcher){
 const r=await fetcher('https://api.tvmaze.com/lookup/shows?imdb='+encodeURIComponent(item.imdb),{headers:{'Accept':'application/json'},signal:AbortSignal.timeout(7000)});
 if(r.status===404)return null;
 if(!r.ok)throw Error('Series poster source unavailable');
 return tvmazeReference(await r.json(),item);
}
function referenceValid(ref){if(ref===null)return true;if(!Array.isArray(ref)||ref.length<3)return false;
 try{const src=new URL(ref[1]);return !!((allowedImage(ref[0])&&src.protocol==='https:'&&/^[a-z-]+\.wikipedia\.org$/.test(src.hostname)&&decodeURIComponent(src.pathname).startsWith('/wiki/File:'))||(tvmazeImage(ref[0])&&tvmazeSource(ref[1])))}catch{return false}
}
async function persistentRef(db,key){
 if(!db)return undefined;
 try{const row=await db.prepare('SELECT reference_json,expires_at FROM movie_poster_cache WHERE source_key=?').bind(key).first();
  if(row&&row.expires_at>Date.now()){const ref=JSON.parse(row.reference_json);if(referenceValid(ref))return {value:ref}}}catch{}
}
async function persistRef(db,key,ref){
 if(!db)return;
 try{await db.prepare('INSERT INTO movie_poster_cache(source_key,reference_json,expires_at) VALUES(?,?,?) ON CONFLICT(source_key) DO UPDATE SET reference_json=excluded.reference_json,expires_at=excluded.expires_at').bind(key,JSON.stringify(ref),Date.now()+(ref?30*864e5:30*60e3)).run()}catch{}
}
export function posterReference(page,wiki,expected,caption=''){
 const image=page?.thumbnail,filename=String(page?.pageimage||'');
 if(!image||!filename||!allowedImage(image.source)||Number(image.height)<Number(image.width)*1.03||Number(image.height)<70)return null;
 if(expected.wd&&page.pageprops?.wikibase_item!==expected.wd)return null;
 if(!posterWord.test(filename)&&!posterWord.test(caption))return null;
 return [allowedImage(image.source),fileURL(wiki,filename),String(page.title||'')];
}
async function requestJSON(base,args,fetcher){
 const url=base+'?'+new URLSearchParams({...args,format:'json'});
 const r=await fetcher(url,{headers:{'User-Agent':'MovieTime/1.0 (private film identification; poster metadata)','Accept':'application/json'},signal:AbortSignal.timeout(9000)});
 if(!r.ok)throw new Error('Poster metadata source temporarily unavailable');
 const j=await r.json();if(j.error)throw new Error('Poster metadata source temporarily unavailable');return j;
}
function cachePut(k,value){
 while(memo.size>=maxMemo)memo.delete(memo.keys().next().value);
 memo.set(k,{value,until:Date.now()+(value?7*864e5:30*60e3)});
}
function readCache(k){const r=memo.get(k);return r&&r.until>Date.now()?r:undefined}
async function verifiedCaption(wiki,page,fetcher){
 // Only inspect this film's lead infobox. Never pick an arbitrary article photo.
 const j=await requestJSON('https://'+wiki+'.wikipedia.org/w/api.php',{action:'parse',page:page.title,prop:'text',section:'0',disablelimitreport:'1'},fetcher);
 const markup=j.parse?.text?.['*']||'';
 const box=markup.match(/<table\b[^>]*class="[^"]*\binfobox\b[^"]*"[^>]*>[\s\S]*?<\/table>/i)?.[0]||'';
 const caption=box.match(/(?:class="[^"]*infobox-caption[^"]*"[^>]*>|<caption[^>]*>)([\s\S]{0,500}?)(?:<\/div>|<\/span>|<\/caption>)/i)?.[1]||'';
 const raw=String(page.pageimage||'').replace(/ /g,'_'),file=encodeURIComponent(raw);
 let decoded=box;try{decoded=decodeURIComponent(box)}catch{}
 if(!decoded.includes(raw)&&!box.includes(file))return '';
 return caption.replace(/<[^>]+>/g,' ');
}
async function fetchWikiGroup(wiki,batch,fetcher){
 const titles=[...new Set(batch.map(x=>x.article))];
 const j=await requestJSON('https://'+wiki+'.wikipedia.org/w/api.php',{action:'query',prop:'pageimages|pageprops',piprop:'thumbnail|name',pithumbsize:'350',pilicense:'any',ppprop:'wikibase_item',redirects:'1',titles:titles.join('|')},fetcher);
 const q=j.query||{},redirects=new Map();
 for(const x of [...(q.normalized||[]),...(q.redirects||[])])redirects.set(normalTitle(x.from),normalTitle(x.to));
 const pages=Object.values(q.pages||{}),out={};let captionLookups=0;
 for(const item of batch){
  let name=normalTitle(item.article);
  for(let i=0;i<4&&redirects.has(name);i++)name=redirects.get(name);
  let page=pages.find(p=>normalTitle(p.title)===name&&(!item.wd||p.pageprops?.wikibase_item===item.wd));
  if(!page&&item.wd)page=pages.find(p=>p.pageprops?.wikibase_item===item.wd);
  let result=posterReference(page,wiki,item);
  // File names can omit "poster"; inspect the exact infobox caption for a bounded number.
  if(!result&&captionLookups<6&&page?.thumbnail&&page?.pageimage&&page.thumbnail.height>page.thumbnail.width&&(!item.wd||page.pageprops?.wikibase_item===item.wd)){
   captionLookups++;
   try{result=posterReference(page,wiki,item,await verifiedCaption(wiki,page,fetcher))}catch{}
  }
  out[item.id]=result;
 }
 return out;
}
export async function resolvePosters(raw,fetcher=fetch,db=null){
 const items=[...new Map((Array.isArray(raw)?raw:[]).slice(0,12).map(cleanItem).filter(Boolean).map(x=>[x.id,x])).values()];
 const results={},pending=[];
 await Promise.all(items.map(async x=>{const k=keyFor(x),cached=readCache(k)||await persistentRef(db,k);if(cached)results[x.id]=cached.value;else pending.push(x)}));
 if(!pending.length)return {results,retry:false};
 let retry=false,links={};const unstable=new Set();
 async function settle(x,result){results[x.id]=result;cachePut(keyFor(x),result);await persistRef(db,keyFor(x),result)}
 // Exact IMDb identity, never a name-only search or a random substitute.
 const series=pending.filter(x=>x.type==='Series'&&x.imdb);
 for(let i=0;i<series.length;i+=3)await Promise.all(series.slice(i,i+3).map(async x=>{
  try{const ref=await lookupSeries(x,fetcher);if(ref)await settle(x,ref)}catch{unstable.add(x.id);retry=true}
 }));
 const unresolved=pending.filter(x=>!Object.hasOwn(results,x.id));
 const missing=unresolved.filter(x=>x.wd&&!x.article);
 if(missing.length){
  try{
   const j=await requestJSON('https://www.wikidata.org/w/api.php',{action:'wbgetentities',ids:[...new Set(missing.map(x=>x.wd))].join('|'),props:'sitelinks',sitefilter:WIKIS.map(x=>x+'wiki').join('|')},fetcher);
   links=j.entities||{};
  }catch{retry=true;for(const x of missing)unstable.add(x.id)}
 }
 const groups=new Map();
 for(const x of unresolved){
  let article=x.article,wiki='en';
  if(!article&&x.wd){
   const sitelinks=links[x.wd]?.sitelinks;
   for(const lang of WIKIS){if(sitelinks?.[lang+'wiki']?.title){wiki=lang;article=sitelinks[lang+'wiki'].title;break}}
  }
  if(!article){if(!unstable.has(x.id))await settle(x,null);continue}
  if(!groups.has(wiki))groups.set(wiki,[]);
  groups.get(wiki).push({...x,article,original:x});
 }
 for(const [wiki,batch] of groups){
  try{const batchResults=await fetchWikiGroup(wiki,batch,fetcher);for(const x of batch){const result=batchResults[x.id]??null;if(result||!unstable.has(x.id))await settle(x.original,result)}}catch{retry=true}
 }
 return {results,retry};
}
export async function handlePosters(request,db=null){
 if(request.method!=='POST')return Response.json({error:'Method not allowed'},{status:405});
 const origin=request.headers.get('origin');
 if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'Invalid origin'},{status:403});
 let raw;try{const body=await request.text();if(body.length>16000)throw Error();raw=JSON.parse(body)}catch{return Response.json({error:'Invalid poster lookup'},{status:400})}
 if(!Array.isArray(raw.items)||raw.items.length>12)return Response.json({error:'At most 12 titles per lookup'},{status:400});
 const result=await resolvePosters(raw.items,fetch,db);
 return Response.json(result,{headers:{'Cache-Control':'no-store'}});
}
