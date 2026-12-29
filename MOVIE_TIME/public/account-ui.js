'use strict';
let accountView={signedIn:false,name:'Local guest',provider:'guest',googleAvailable:false,phoneAvailable:false},authBusy=false,authFlow=null,authAttempt=0;
const authDialog=()=>document.querySelector('#authDialog');
async function authAPI(path,data){
 const response=await fetch('/api/auth/'+path,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',credentials:'same-origin'});
 const result=await response.json();if(!response.ok)throw Error(result.error||'Unable to connect.');return result;
}
function authStatus(text,error=false){const el=document.querySelector('#authNotice');if(el){el.textContent=text;el.classList.toggle('auth-error',error)}}
function refreshAccountUI(){
 const btn=document.querySelector('#loginTop');if(btn){btn.textContent=accountView.signedIn?'My account':'Log in';btn.setAttribute('aria-label',accountView.signedIn?'Open your account':'Log in to Movie Time')}
 if(typeof accountRefresh==='function')accountRefresh();
}
async function loadAccount(){try{accountView=await authAPI('status');refreshAccountUI()}catch{refreshAccountUI()}}
function accountPanel(){
 const sign=accountView.signedIn;
 return '<section class="account-panel professional-account"><div class="account-icon" aria-hidden="true">◉</div><div class="account-copy"><span class="account-kicker">'+(sign?'VERIFIED ACCOUNT':'LOCAL GUEST')+'</span><h3>'+escapeHTML(sign?accountView.name:'Your movie profile')+'</h3><p>'+(sign?'Signed in via '+(accountView.provider==='google'?'Google':'verified mobile number')+'. Your saved library is isolated to this account on this computer.':'Browse and save as a guest, or sign in to create your own private library.')+'</p></div><div class="account-actions"><button type="button" class="btn '+(sign?'outline':'primary')+'" '+(sign?'data-logout':'data-login')+'>'+(sign?'Sign out':'Log in / Sign up')+'</button></div></section>';
}
async function switchAllowed(){
 if(typeof syncCloud==='function')await syncCloud(true);
 if(cloudBusy||cloudMeta.pending.length){authStatus('Please wait until your existing changes are saved before switching accounts.',true);return false}return true;
}
async function finishLogin(){
 authStatus('Verified! Opening your private library…');
 // Clear browser-only view/cache; SQLite data is intentionally preserved.
 for(const k of ['movie-time-v1','movie-time-cloud-v2','movie-time-extra-catalog-v1'])try{localStorage.removeItem(k)}catch{}
 location.hash='profile';location.reload();
}
function setAuthBusy(value){authBusy=value;authDialog().querySelectorAll('button[data-auth-action],input').forEach(el=>el.disabled=value)}
function loadGoogleScript(){
 if(window.google?.accounts?.id)return Promise.resolve();
 return new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('Google sign-in could not load. Check your internet connection.'))};document.head.appendChild(script)});
}
async function openLogin(){
 if(accountView.signedIn){navigate('profile');return}
 if(authDialog().open)return;
 authDialog().showModal();authStatus('Connecting to sign-in services…');authAttempt++;const attempt=authAttempt;authFlow=null;
 document.querySelector('#googleSignIn').replaceChildren();document.querySelector('#phoneStep').hidden=true;document.querySelector('#phoneUnavailable').hidden=true;document.querySelector('#otpStep').hidden=true;document.querySelector('#otpInput').value='';
 document.querySelector('#phoneInput').value='';document.querySelector('#smsConsent').checked=false;document.querySelector('#providerSetup').hidden=true;setAuthBusy(false);
 try{
  const config=await authAPI('begin',{});if(attempt!==authAttempt||!authDialog().open)return;authFlow=config;
  document.querySelector('#phoneStep').hidden=!config.phoneAvailable;document.querySelector('#phoneUnavailable').hidden=!!config.phoneAvailable;
  document.querySelector('#providerSetup').hidden=!!(config.phoneAvailable&&config.clientId);
  authStatus('');
  if(config.clientId){
   await loadGoogleScript();if(attempt!==authAttempt||!authDialog().open)return;
   google.accounts.id.initialize({client_id:config.clientId,nonce:config.nonce,auto_select:false,callback:async data=>{
    if(attempt!==authAttempt||!authDialog().open||authBusy)return;setAuthBusy(true);
    try{if(!await switchAllowed())return;await authAPI('google',{credential:data.credential});await finishLogin()}catch(err){authStatus(err.message,true)}finally{setAuthBusy(false)}
   }});
   google.accounts.id.renderButton(document.querySelector('#googleSignIn'),{theme:'outline',size:'large',text:'continue_with',shape:'rectangular',width:Math.min(340,document.querySelector('#googleSignIn').clientWidth||340)});
  }else{document.querySelector('#googleSignIn').textContent='Google sign-in setup required.'}
 }catch(err){authStatus(err.message,true);document.querySelector('#providerSetup').hidden=false}
}
async function sendOTP(){
 if(authBusy||!authFlow)return;const raw=document.querySelector('#phoneInput').value.replace(/[\s()-]/g,'');
 const phone=raw.startsWith('+')?raw:document.querySelector('#countryCode').value+raw;
 if(!/^\+[1-9]\d{7,14}$/.test(phone)){authStatus('Enter a valid mobile number with country code.',true);return}
 if(!document.querySelector('#smsConsent').checked){authStatus('Please consent to receiving a verification SMS.',true);return}
 setAuthBusy(true);try{await authAPI('sms/start',{phone,consent:true});document.querySelector('#otpStep').hidden=false;document.querySelector('#otpInput').focus();authStatus('Verification code sent. Enter the code from your SMS.')}catch(err){authStatus(err.message,true)}finally{setAuthBusy(false)}
}
async function verifyOTP(){
 if(authBusy)return;const code=document.querySelector('#otpInput').value.trim();if(!/^\d{4,10}$/.test(code)){authStatus('Enter the verification code.',true);return}
 setAuthBusy(true);try{if(!await switchAllowed())return;await authAPI('sms/check',{code});await finishLogin()}catch(err){authStatus(err.message,true)}finally{setAuthBusy(false)}
}
async function logout(){if(authBusy)return;authBusy=true;try{if(!await switchAllowed()){toast('Wait for Saved to SQLite before signing out.');return}await authAPI('logout',{});await finishLogin()}catch(e){toast(e.message)}finally{authBusy=false}}
function initAccount(){
 authDialog().addEventListener('close',()=>{authAttempt++});
 document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.matches('[data-login]'))void openLogin();else if(b.matches('[data-logout]'))void logout();else if(b.matches('[data-auth-close]'))authDialog().close();
  else if(b.matches('[data-send-otp]'))void sendOTP();else if(b.matches('[data-verify-otp]'))void verifyOTP();
 });
 document.querySelector('#phoneInput').addEventListener('keydown',e=>{if(e.key==='Enter')void sendOTP()});document.querySelector('#otpInput').addEventListener('keydown',e=>{if(e.key==='Enter')void verifyOTP()});void loadAccount();window.addEventListener('focus',()=>void loadAccount());
}
