import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {verifyGoogleCredential} from '../local/auth.mjs';
import {createLocalServer} from '../local/server.mjs';

test('Google token signature, audience, nonce, expiration verified',()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});const key=publicKey.export({format:'jwk'});key.kid='testkey';key.alg='RS256';
 const client='test.apps.googleusercontent.com',time=Math.floor(Date.now()/1000),base={iss:'https://accounts.google.com',aud:client,sub:'person-123',name:'Test member',iat:time,exp:time+300,nonce:'nonce'};
 const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const jwt=claims=>{const data=encode({alg:'RS256',kid:'testkey'})+'.'+encode(claims);return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url')};
 assert.equal(verifyGoogleCredential(jwt(base),client,'nonce',[key]).id,'google:person-123');
 assert.throws(()=>verifyGoogleCredential(jwt(base),client,'wrong',[key]));assert.throws(()=>verifyGoogleCredential(jwt({...base,aud:'other'}),client,'nonce',[key]));assert.throws(()=>verifyGoogleCredential(jwt({...base,exp:time-1}),client,'nonce',[key]));
 const original=jwt(base);const pieces=original.split('.');const tampered=pieces[0]+'.'+encode({...base,sub:'attacker'})+'.'+pieces[2];assert.throws(()=>verifyGoogleCredential(tampered,client,'nonce',[key]));
});
test('provider-backed phone flow requires approval, isolates accounts, persists guest data, and revokes session on logout',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'mt-auth-'));let server;
 try{
 const config={google:'',twilio:{account:'test',service:'test',secret:'test'}};
 // Controlled provider fixture only: no real messages sent.
 server=createLocalServer({dbPath:join(dir,'auth.sqlite'),authOptions:{config,smsStart:async()=>({status:'pending'}),smsCheck:async(p,c)=>({status:c==='835274'?'approved':'pending'})}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
 const post=(path,body,cookie='',origin=base)=>fetch(base+path,{method:'POST',headers:{origin,'Content-Type':'application/json',cookie},body:JSON.stringify(body)});
 const guest=await (await fetch(base+'/api/library')).json();
 await post('/api/library',{batchId:'guest_save1',operations:[{type:'membership',list:'watchlist',id:'dune',value:true}]});
 const status=await (await fetch(base+'/api/auth/status')).json();assert.equal(status.signedIn,false);assert.equal(status.phoneAvailable,true);
 const badOrigin=await post('/api/auth/begin',{},'', 'https://evil.test');assert.equal(badOrigin.status,403);
 const start=await post('/api/auth/begin',{});const flow=start.headers.getSetCookie()[0].split(';')[0];
 assert.equal((await post('/api/auth/sms/check',{code:'835274'},flow)).status,400);
 assert.equal((await post('/api/auth/sms/start',{phone:'+919876543210',consent:true},flow)).status,200);
 assert.equal((await post('/api/auth/sms/check',{code:'000000'},flow)).status,401);
 const ok=await post('/api/auth/sms/check',{code:'835274'},flow);assert.equal(ok.status,200);
 const session=ok.headers.getSetCookie().find(c=>c.startsWith('mt_session=')).split(';')[0];
 const signed=await(await fetch(base+'/api/library',{headers:{cookie:session}})).json();assert.notEqual(signed.account,guest.account);assert.deepEqual(signed.state.watchlist,[]);
 await post('/api/library',{batchId:'member_save1',operations:[{type:'membership',list:'watchlist',id:'rrr',value:true}]},session);
 assert.deepEqual((await (await fetch(base+'/api/library',{headers:{cookie:session}})).json()).state.watchlist,['rrr']);
 assert.deepEqual((await (await fetch(base+'/api/library')).json()).state.watchlist,['dune']);
 const mismatch=await fetch(base+'/api/library',{method:'POST',headers:{origin:base,cookie:session,'Content-Type':'application/json','X-Movie-Account':guest.account},body:JSON.stringify({batchId:'wrong_acct1',operations:[{type:'membership',list:'watchlist',id:'dune',value:true}]})});assert.equal(mismatch.status,409);
 assert.equal((await post('/api/auth/logout',{},session)).status,200);
 assert.equal((await (await fetch(base+'/api/auth/status',{headers:{cookie:session}})).json()).signedIn,false);
 assert.deepEqual((await (await fetch(base+'/api/library',{headers:{cookie:session}})).json()).state.watchlist,['dune']);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true})}
});
test('not configured means no fake login; cast search finds existing records',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'mt-guest-'));let server;
 try{server=createLocalServer({dbPath:join(dir,'guest.sqlite'),authOptions:{config:{google:'',twilio:null}}});server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
 const status=await (await fetch(base+'/api/auth/status')).json();assert.equal(status.googleAvailable,false);assert.equal(status.phoneAvailable,false);
 const begin=await fetch(base+'/api/auth/begin',{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:'{}'});const flow=begin.headers.getSetCookie()[0].split(';')[0];
 const denied=await fetch(base+'/api/auth/google',{method:'POST',headers:{origin:base,cookie:flow,'Content-Type':'application/json'},body:JSON.stringify({credential:'pretend'})});assert.equal(denied.status,503);
 const p=await (await fetch(base+'/api/people?q=Shah%20Rukh%20Khan')).json();assert.ok(p.results.some(x=>x.name.toLowerCase().includes('shah rukh khan')));
 }finally{if(server)await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true})}
});
