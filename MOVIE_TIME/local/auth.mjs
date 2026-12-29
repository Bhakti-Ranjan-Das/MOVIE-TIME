import {randomBytes,createHash,createPublicKey,verify} from 'node:crypto';
const guest={id:'movie-time-local-owner',name:'Local guest',provider:'guest'};
const hash=s=>createHash('sha256').update(s).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const COOKIE='mt_session',FLOW='mt_flow';
const cookies=req=>Object.fromEntries(String(req.headers.cookie||'').split(';').map(x=>x.trim().split('=')).filter(x=>x.length===2&&/^[a-z_]+$/.test(x[0])));
const cookie=(name,value,age)=>name+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age;
const error=(status,message)=>Object.assign(Error(message),{status});
const isPhone=s=>typeof s==='string'&&/^\+[1-9]\d{7,14}$/.test(s);
const validCode=s=>typeof s==='string'&&/^\d{4,10}$/.test(s);
const now=()=>Date.now();
let keys=null,keysUntil=0;
async function googleKeys(fetcher=fetch){
 if(keys&&now()<keysUntil)return keys;
 const res=await fetcher('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw error(503,'Google verification is temporarily unavailable.');
 keys=(await res.json()).keys||[];keysUntil=now()+Math.min(3600,Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]||300))*1000;return keys;
}
export function verifyGoogleCredential(credential,clientId,nonce,jwks,clock=Date.now()){
 if(typeof credential!=='string'||credential.length>16000)throw error(401,'Invalid Google credential.');
 try{
  const parts=credential.split('.');if(parts.length!==3)throw Error();
  const [head,body,sig]=parts,h=JSON.parse(Buffer.from(head,'base64url')),p=JSON.parse(Buffer.from(body,'base64url'));
  const key=jwks.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256'));
  if(h.alg!=='RS256'||!key||!verify('RSA-SHA256',Buffer.from(head+'.'+body),createPublicKey({key,format:'jwk'}),Buffer.from(sig,'base64url')))throw Error();
  const t=Math.floor(clock/1000);
  if(!['https://accounts.google.com','accounts.google.com'].includes(p.iss)||p.aud!==clientId||(p.azp&&p.azp!==clientId)||!Number.isFinite(p.exp)||p.exp<=t||!Number.isFinite(p.iat)||p.iat>t+60||p.iat<t-3600||typeof p.sub!=='string'||!p.sub||p.sub.length>255||p.nonce!==nonce)throw Error();
  return {id:'google:'+p.sub,name:String(p.name||'Google member').slice(0,100),provider:'google'};
 }catch{throw error(401,'Google could not verify this sign-in. Please try again.')}
}
export function authConfiguration(env=process.env){
 return {google: /^[\w.-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID||'')?env.GOOGLE_CLIENT_ID:'',
 twilio: /^AC[a-f0-9]{32}$/i.test(env.TWILIO_ACCOUNT_SID||'')&&/^VA[a-f0-9]{32}$/i.test(env.TWILIO_VERIFY_SERVICE_SID||'')&&env.TWILIO_AUTH_TOKEN?{account:env.TWILIO_ACCOUNT_SID,service:env.TWILIO_VERIFY_SERVICE_SID,secret:env.TWILIO_AUTH_TOKEN}:null};
}
async function twilio(config,path,body){
 const response=await fetch('https://verify.twilio.com/v2/Services/'+config.service+'/'+path,{method:'POST',headers:{Authorization:'Basic '+Buffer.from(config.account+':'+config.secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw error(response.status===429?429:400,response.status===429?'Too many verification attempts. Try later.':'Verification failed. Check the number or code and try again.');
 return response.json();
}
export function createAuth(db,{config=authConfiguration(),verifyGoogle=async (c,n)=>verifyGoogleCredential(c,config.google,n,await googleKeys()),smsStart=p=>twilio(config.twilio,'Verifications',{To:p,Channel:'sms'}),smsCheck=(p,c)=>twilio(config.twilio,'VerificationCheck',{To:p,Code:c})}={}){
 db.exec('CREATE TABLE IF NOT EXISTS mt_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, provider TEXT NOT NULL, expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS mt_sms_limits (k TEXT PRIMARY KEY, started INTEGER NOT NULL, count INTEGER NOT NULL);');
 const flows=new Map();
 function who(req){
  const value=cookies(req)[COOKIE];
  if(!/^[A-Za-z0-9_-]{43}$/.test(value||''))return guest;
  const row=db.prepare('SELECT user_id,name,provider FROM mt_sessions WHERE id=? AND expires>?').get(hash(value),now());
  return row?{id:row.user_id,name:row.name,provider:row.provider}:guest;
 }
 function startSession(req,res,user){
  const previous=cookies(req)[COOKIE];if(previous)db.prepare('DELETE FROM mt_sessions WHERE id=?').run(hash(previous));
  db.prepare('DELETE FROM mt_sessions WHERE expires<=?').run(now());
  const id=token();db.prepare('INSERT INTO mt_sessions VALUES(?,?,?,?,?)').run(hash(id),user.id,user.name,user.provider,now()+7*86400000);
  flows.delete(cookies(req)[FLOW]);res.setHeader('Set-Cookie',[cookie(COOKIE,id,7*86400),cookie(FLOW,'',0)]);
 }
 function getFlow(req){const id=cookies(req)[FLOW],f=flows.get(id);if(!f||f.expires<=now())throw error(400,'Sign-in session expired. Please restart sign-in.');return f;}
 function limit(k,max,ms){
  const t=now(),row=db.prepare('SELECT started,count FROM mt_sms_limits WHERE k=?').get(k);
  if(row&&t-row.started<ms&&row.count>=max)throw error(429,'Too many requests. Please wait before trying again.');
  db.prepare('INSERT INTO mt_sms_limits(k,started,count) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET started=excluded.started,count=excluded.count').run(k,row&&t-row.started<ms?row.started:t,row&&t-row.started<ms?row.count+1:1);
 }
 const publicUser=u=>({signedIn:u.provider!=='guest',name:u.name,provider:u.provider});
 return {who,account:u=>hash(u.id),async route(req,res,path,body,json){
  try{
   if(path==='/api/auth/status'&&req.method==='GET')return json(200,{...publicUser(who(req)),googleAvailable:!!config.google,phoneAvailable:!!config.twilio});
   if(req.method!=='POST')return json(405,{error:'Method not allowed.'});
   if(path==='/api/auth/begin'){
    for(const [id,x] of flows)if(x.expires<=now())flows.delete(id);
    if(flows.size>=1000)throw error(429,'Try again shortly.');
    const id=token(),nonce=token();flows.set(id,{nonce,expires:now()+10*60000,phone:null,attempts:0,busy:false,last:0});res.setHeader('Set-Cookie',cookie(FLOW,id,600));return json(200,{clientId:config.google||null,phoneAvailable:!!config.twilio,nonce});
   }
   if(path==='/api/auth/logout'){
    const old=cookies(req)[COOKIE];if(old)db.prepare('DELETE FROM mt_sessions WHERE id=?').run(hash(old));
    res.setHeader('Set-Cookie',cookie(COOKIE,'',0));return json(200,publicUser(guest));
   }
   const f=getFlow(req);
   if(f.busy)throw error(409,'Verification is already in progress.');
   if(path==='/api/auth/google'){
    if(!config.google)throw error(503,'Google provider is not configured.');
    limit('google:local',20,600000);f.busy=true;
    try{const user=await verifyGoogle(body?.credential,f.nonce);startSession(req,res,user);return json(200,publicUser(user))}finally{f.busy=false}
   }
   if(path==='/api/auth/sms/start'){
    if(!config.twilio)throw error(503,'SMS provider is not configured.');
    if(body?.consent!==true)throw error(400,'Consent to receiving a verification SMS is required.');
    const phone=body?.phone;if(!isPhone(phone))throw error(400,'Enter a valid international phone number, e.g. +91 followed by 10 digits.');
    if(now()-f.last<60000)throw error(429,'Wait 60 seconds before requesting another SMS.');
    limit('sms:local',5,900000);limit('sms:'+hash(phone),3,900000);
    f.busy=true;f.last=now();f.phone=null;
    try{const result=await smsStart(phone);if(result.status!=='pending')throw error(400,'Unable to send an SMS verification.');f.phone=phone;f.attempts=0;return json(200,{sent:true})}finally{f.busy=false}
   }
   if(path==='/api/auth/sms/check'){
    if(!config.twilio)throw error(503,'SMS provider is not configured.');
    if(!f.phone||!validCode(body?.code))throw error(400,'Request a code and enter the digits from the SMS.');
    if(++f.attempts>5){f.phone=null;throw error(429,'Too many failed attempts. Request a new code.')}
    f.busy=true;try{const result=await smsCheck(f.phone,body.code);if(result.status!=='approved')throw error(401,'Incorrect or expired code.');const user={id:'phone:'+hash(f.phone),name:'Member • '+f.phone.slice(-4),provider:'phone'};startSession(req,res,user);return json(200,publicUser(user))}finally{f.busy=false}
   }
   return json(404,{error:'Not found.'});
  }catch(e){return json(e.status||503,{error:e.status?e.message:'Verification service unavailable. Try again later.'})}
 }};
}
