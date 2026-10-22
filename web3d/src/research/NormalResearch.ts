import type {ResearchSync} from './ResearchSync';
const AUTH='mmc.research.admin.auth.v1',CONSENT='mmc.research.own-test-consent.v1',TEST='mmc.research.admin.selftest.v1';
interface Auth {accessToken:string;refreshToken:string;expiresAt:number}
/** Remember only the previously verified administrator's browser identity. Never authorizes visitors by name. */
export class NormalResearch {
 private diagnosticState='local_only_not_initialized';private lastHttpStatus:number|null=null;private renewalWarning=false;
 private consent:HTMLInputElement|null=null;private work:Promise<unknown>=Promise.resolve();private ready:Promise<void>=Promise.resolve();
 private recovery:HTMLElement|null=null;
 constructor(private sync:ResearchSync,private warn:(s:string)=>void,private enabled:boolean){
  if(!enabled){this.diagnosticState='collection_disabled';return;}
  try{const old=sessionStorage.getItem(AUTH);if(old&&!localStorage.getItem(AUTH))localStorage.setItem(AUTH,old);}catch{}
  const fragment=new URLSearchParams(location.hash.slice(1));
  if(fragment.has('access_token')){
   history.replaceState(null,'',location.pathname);
   try{localStorage.setItem(AUTH,JSON.stringify({accessToken:fragment.get('access_token'),refreshToken:fragment.get('refresh_token')??'',expiresAt:Date.now()+Number(fragment.get('expires_in')??3600)*1000}));}catch{}
  }
  if(localStorage.getItem(CONSENT)!=='true'){this.sync.stopAll();localStorage.removeItem(TEST);}
  window.addEventListener('storage',event=>{if(event.key===CONSENT&&event.newValue!=='true'){if(this.consent)this.consent.checked=false;this.sync.stopAll();}});
  this.ready=this.offer();setInterval(()=>void this.renew(),5*60_000);
  window.addEventListener('online',async()=>{if(!this.consent)await this.offer();void this.renew();});
 }
 private async call(path:string,body:unknown|undefined,token?:string){
  const base=String(import.meta.env.VITE_SUPABASE_URL??'').replace(/\/+$/,'');
  const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??'',...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
  this.lastHttpStatus=r.status;if(!r.ok)throw Object.assign(Error('authorization unavailable'),{status:r.status});return r.json();
 }
 private async auth():Promise<Auth|null>{
  const raw=localStorage.getItem(AUTH);if(!raw)return null;let a=JSON.parse(raw) as Auth;
  if(a.expiresAt<Date.now()+60_000){const d=await this.call('/auth/v1/token?grant_type=refresh_token',{refresh_token:a.refreshToken});a={accessToken:d.access_token,refreshToken:d.refresh_token,expiresAt:Date.now()+d.expires_in*1000};localStorage.setItem(AUTH,JSON.stringify(a));}
  return a;
 }
 private async offer(){
  if(this.consent)return;
  const localNote=document.querySelector('#mmc-local-note');if(localNote)localNote.textContent='Your adventure is saved on this browser. Research uploads are off unless this browser is authorized and you choose to participate; entering a name is not consent.';
  try{const a=await this.auth();if(!a){this.diagnosticState='local_only_no_browser_identity';this.offerRecovery();return;}const user=await this.call('/auth/v1/user',undefined,a.accessToken);if(!user.email_confirmed_at){this.diagnosticState='local_only_unverified_identity';this.offerRecovery();return;}
   const eligibility=await this.call('/functions/v1/mmc-research-ingest/authorize',{action:'status'},a.accessToken);
   if(eligibility.eligible!==true)throw Error('owner not eligible');
   this.recovery?.remove();this.recovery=null;
   const note=document.querySelector('#mmc-local-note');if(!note)return;
   const label=document.createElement('label');label.className='mmc-body';const input=document.createElement('input');input.type='checkbox';input.id='mmc-research-participation';input.checked=localStorage.getItem(CONSENT)==='true';
   label.append(input,document.createTextNode(' I consent to uploading my own test Training Lab and gameplay records. Names remain on this browser. Classroom collection is disabled.'));
   note.before(label);this.consent=input;this.diagnosticState=input.checked?'participation_remembered':'participation_required';
   input.addEventListener('change',()=>{localStorage.setItem(CONSENT,String(input.checked));this.diagnosticState=input.checked?'participation_selected':'participation_declined';if(!input.checked){this.sync.stopAll();void this.revoke();}else void this.renew();});
   note.textContent='Your adventure is saved locally first. Only your authorized own-test sessions synchronize; offline records retry when authorization and connectivity are available.';
   if(input.checked)await this.renew();
  }catch(error){this.diagnosticState=(error as {status?:number}).status===403?'local_only_identity_not_authorized':'identity_check_failed_local_only';this.offerRecovery();/* No inferred authorization. */}
 }
 /** Optional owner recovery on the normal page. Email verification never implies participation. */
 private offerRecovery(){
  const note=document.querySelector('#mmc-local-note');if(!note||this.recovery)return;
  const panel=document.createElement('details');panel.id='mmc-owner-access';panel.className='mmc-body';
  const summary=document.createElement('summary');summary.textContent='Owner self-test access';
  const explanation=document.createElement('p');explanation.textContent='Restore this browser using the existing research administrator email. This is optional; ordinary gameplay stays local. After verification, choose participation and start a new adventure. Existing local sessions are not enrolled.';
  const form=document.createElement('form'),label=document.createElement('label'),email=document.createElement('input');
  email.type='email';email.required=true;email.autocomplete='email';email.id='mmc-owner-email';label.htmlFor=email.id;label.className='mmc-field';label.textContent='Research administrator email';label.append(email);
  const button=document.createElement('button');button.type='submit';button.className='mmc-btn mmc-btn--sm';button.textContent='Email sign-in link';
  const status=document.createElement('p');status.setAttribute('role','status');status.id='mmc-owner-access-status';
  form.append(label,button);panel.append(summary,explanation,form,status);note.before(panel);this.recovery=panel;
  form.addEventListener('submit',async event=>{
   event.preventDefault();event.stopPropagation();if(button.disabled)return;button.disabled=true;
   try{
    await this.call('/auth/v1/otp?redirect_to='+encodeURIComponent(location.origin+'/'),{email:email.value.trim(),create_user:false});
    status.textContent='If this is the existing administrator account, check its inbox. Open the latest sign-in link in this same browser, then explicitly choose participation. No saved sessions were enrolled.';
   }catch(error){status.textContent=(error as {status?:number}).status===429?'Too many sign-in requests. Wait before trying again.':'Sign-in email could not be requested. Check connectivity and try again; local records are preserved.';}
   finally{button.disabled=false;}
  });
 }
 private async issue(action:'issue'|'renew'|'revoke',previous?:{sessionId:string;consentReference:string}){
  const a=await this.auth();if(!a)return null;
  const consentReference=previous?.consentReference??'selftest_'+crypto.randomUUID().replace(/-/g,'');
  const d=await this.call('/functions/v1/mmc-research-ingest/authorize',{action,...(previous?{sessionId:previous.sessionId}:{}),consentReference,consentVerified:true,selfTest:true},a.accessToken);
  if(action!=='revoke'&&!this.consent?.checked)return null;
  if(action!=='revoke'){localStorage.setItem(TEST,JSON.stringify({sessionId:d.sessionId,consentReference}));this.sync.acceptLink('#research='+encodeURIComponent(d.capability));}
  this.diagnosticState=action==='revoke'?'authorization_revoked':'authorized_own_test';this.renewalWarning=false;return d;
 }
 diagnostics(){return {enabled:this.enabled,state:this.diagnosticState,participation:this.consent?.checked??false,lastHttpStatus:this.lastHttpStatus};}
 private serial(job:()=>Promise<void>):Promise<void>{const next=this.work.then(job,job);this.work=next.catch(()=>{});return next;}
 async prepareNew(){
  await this.ready;
  return this.serial(async()=>{if(!this.enabled||!this.consent?.checked)return;
   try{await this.issue('issue');}catch{this.diagnosticState='session_authorization_failed_local_only';this.warn('Research authorization is unavailable. This adventure will stay local; gameplay and exports remain available.');}
  });
 }
 private renew(){
  return this.serial(async()=>{if(!this.enabled||!this.consent?.checked)return;
   try{const previous=JSON.parse(localStorage.getItem(TEST)??'null');if(previous){await this.issue('renew',previous);this.sync.online();}}catch{this.diagnosticState='authorization_renewal_blocked';if(!this.renewalWarning){this.renewalWarning=true;this.warn('Research authorization could not renew. Local records remain saved; check research diagnostics. Uploads retry when authorization is restored.');}}
  });
 }
 private async revoke(){
  try{const previous=JSON.parse(localStorage.getItem(TEST)??'null');if(previous){localStorage.removeItem(TEST);this.sync.stopSession(previous.sessionId);await this.issue('revoke',previous);}}catch{this.warn('Local uploads are stopped. Server revocation could not be confirmed; its short authorization still expires.');}
 }
}
