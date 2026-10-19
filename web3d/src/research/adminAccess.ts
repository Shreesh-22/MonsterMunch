// Separate sign-in/capability client. Only public project configuration ships here.
const base=String(import.meta.env.VITE_SUPABASE_URL??'').replace(/\/+$/,''),key=String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??'');
const AUTH='mmc.research.admin.auth.v1',TEST='mmc.research.admin.selftest.v1';
const status=document.querySelector<HTMLElement>('#status')!,section=document.querySelector<HTMLElement>('#authorized')!,form=document.querySelector<HTMLFormElement>('#signin')!,game=document.querySelector<HTMLAnchorElement>('#game')!;
interface Auth {accessToken:string;refreshToken:string;expiresAt:number}
interface SelfTest {sessionId:string;consentReference:string}
let auth:Auth|null=null,busy=false;
const message=(s:string)=>{status.textContent=s;};
async function api(path:string,body?:unknown,accessToken?:string){
 const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{apikey:key,...(body===undefined?{}:{'Content-Type':'application/json'}),...(accessToken?{Authorization:'Bearer '+accessToken}:{})},body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',cache:'no-store'});
 const data=await r.json();if(!r.ok)throw Error(String(data.error??data.msg??'Request failed.'));return data;
}
function store(){if(auth)sessionStorage.setItem(AUTH,JSON.stringify(auth));else sessionStorage.removeItem(AUTH);}
async function verify(){
 if(!auth)throw Error('Sign in first.');
 if(auth.expiresAt<=Date.now()+30_000){if(!auth.refreshToken)throw Error('Sign-in expired. Request a new link.');const d=await api('/auth/v1/token?grant_type=refresh_token',{refresh_token:auth.refreshToken});auth={accessToken:d.access_token,refreshToken:d.refresh_token,expiresAt:Date.now()+d.expires_in*1000};store();}
 const user=await api('/auth/v1/user',undefined,auth.accessToken);if(!user.email_confirmed_at)throw Error('Verify your email using the invitation first.');
 document.querySelector<HTMLElement>('#identity')!.textContent='Signed in as '+user.email;section.hidden=false;form.hidden=true;
}
async function action(kind:'issue'|'renew'|'revoke'){
 if(busy)return;busy=true;game.hidden=true;
 try{
  await verify();const previous=JSON.parse(sessionStorage.getItem(TEST)??'null') as SelfTest|null;
  if(kind!=='issue'&&!previous)throw Error('Authorize a test session first.');
  if(kind!=='revoke'&&!document.querySelector<HTMLInputElement>('#consent')!.checked)throw Error('Confirm your own test participation first.');
  const consentReference=kind==='issue'?'selftest_'+crypto.randomUUID().replace(/-/g,''):previous!.consentReference;
  const data=await api('/functions/v1/mmc-research-ingest/authorize',{action:kind,...(kind==='issue'?{}:{sessionId:previous!.sessionId}),consentReference,consentVerified:true,selfTest:true},auth!.accessToken);
  if(kind==='revoke'){sessionStorage.removeItem(TEST);message('Your test session authorization is revoked. Existing records are retained; withdrawal/deletion is a separate researcher request.');return;}
  sessionStorage.setItem(TEST,JSON.stringify({sessionId:data.sessionId,consentReference}));
  game.href=location.origin+'/#research='+encodeURIComponent(data.capability);game.hidden=false;
  message('Test session '+data.sessionId+' is authorized for 14 minutes. Open the game and make your own choices. Classroom collection remains disabled.');
 }catch(e){message(e instanceof Error?e.message:'Research access failed.');}finally{busy=false;}
}
form.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;try{await api('/auth/v1/otp?redirect_to='+encodeURIComponent(location.origin+'/?research-test=1'),{email:document.querySelector<HTMLInputElement>('#email')!.value.trim(),create_user:false});message('If this email has an invited account, check its sign-in link.');}catch{message('Sign-in email could not be sent. Please check the address or try later.');}finally{busy=false;}});
for(const kind of ['issue','renew','revoke'] as const)document.getElementById(kind)!.addEventListener('click',()=>void action(kind));
document.getElementById('logout')!.addEventListener('click',async()=>{const prior=auth;auth=null;store();section.hidden=true;form.hidden=false;game.hidden=true;game.removeAttribute('href');if(prior)try{await api('/auth/v1/logout',{},prior.accessToken);}catch{}message('Signed out.');});
async function start(){
 const fragment=new URLSearchParams(location.hash.slice(1));history.replaceState(null,'',location.pathname+location.search);
 try{if(fragment.has('error'))throw Error('This sign-in link is invalid or expired. Request a new one.');
  if(fragment.has('access_token')){auth={accessToken:fragment.get('access_token')!,refreshToken:fragment.get('refresh_token')??'',expiresAt:Date.now()+Number(fragment.get('expires_in')??3600)*1000};store();}
  else auth=JSON.parse(sessionStorage.getItem(AUTH)??'null');
  if(auth){await verify();message('Email verified. Only the server-allowlisted administrator can authorize a self-test.');}
 }catch(e){auth=null;store();message(e instanceof Error?e.message:'Sign-in failed.');}
}
void start();
