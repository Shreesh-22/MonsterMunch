import type {ResearchSync} from './ResearchSync';
const AUTH='mmc.research.admin.auth.v1',CONSENT='mmc.research.own-test-consent.v1',TEST='mmc.research.admin.selftest.v1';
interface Auth {accessToken:string;refreshToken:string;expiresAt:number}
/** Remember only the previously verified administrator's browser identity. Never authorizes visitors by name. */
export class NormalResearch {
 private consent:HTMLInputElement|null=null;private work:Promise<unknown>=Promise.resolve();private ready:Promise<void>=Promise.resolve();
 constructor(private sync:ResearchSync,private warn:(s:string)=>void,private enabled:boolean){
  if(!enabled)return;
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
  if(!r.ok)throw Error('authorization unavailable');return r.json();
 }
 private async auth():Promise<Auth|null>{
  const raw=localStorage.getItem(AUTH);if(!raw)return null;let a=JSON.parse(raw) as Auth;
  if(a.expiresAt<Date.now()+60_000){const d=await this.call('/auth/v1/token?grant_type=refresh_token',{refresh_token:a.refreshToken});a={accessToken:d.access_token,refreshToken:d.refresh_token,expiresAt:Date.now()+d.expires_in*1000};localStorage.setItem(AUTH,JSON.stringify(a));}
  return a;
 }
 private async offer(){
  const localNote=document.querySelector('#mmc-local-note');if(localNote)localNote.textContent='Your adventure is saved on this browser. Research uploads are off unless this browser is authorized and you choose to participate; entering a name is not consent.';
  try{const a=await this.auth();if(!a)return;const user=await this.call('/auth/v1/user',undefined,a.accessToken);if(!user.email_confirmed_at)return;
   const note=document.querySelector('#mmc-local-note');if(!note)return;
   const label=document.createElement('label');label.className='mmc-body';const input=document.createElement('input');input.type='checkbox';input.id='mmc-research-participation';input.checked=localStorage.getItem(CONSENT)==='true';
   label.append(input,document.createTextNode(' I consent to uploading my own test Training Lab and gameplay records. Names remain on this browser. Classroom collection is disabled.'));
   note.before(label);this.consent=input;
   input.addEventListener('change',()=>{localStorage.setItem(CONSENT,String(input.checked));if(!input.checked){this.sync.stopAll();void this.revoke();}else void this.renew();});
   note.textContent='Your adventure is saved locally first. Only your authorized own-test sessions synchronize; offline records retry when authorization and connectivity are available.';
   if(input.checked)await this.renew();
  }catch{/* No verified identity or offline: ordinary local gameplay. */}
 }
 private async issue(action:'issue'|'renew'|'revoke',previous?:{sessionId:string;consentReference:string}){
  const a=await this.auth();if(!a)return null;
  const consentReference=previous?.consentReference??'selftest_'+crypto.randomUUID().replace(/-/g,'');
  const d=await this.call('/functions/v1/mmc-research-ingest/authorize',{action,...(previous?{sessionId:previous.sessionId}:{}),consentReference,consentVerified:true,selfTest:true},a.accessToken);
  if(action!=='revoke'&&!this.consent?.checked)return null;
  if(action!=='revoke'){localStorage.setItem(TEST,JSON.stringify({sessionId:d.sessionId,consentReference}));this.sync.acceptLink('#research='+encodeURIComponent(d.capability));}
  return d;
 }
 private serial(job:()=>Promise<void>):Promise<void>{const next=this.work.then(job,job);this.work=next.catch(()=>{});return next;}
 async prepareNew(){
  await this.ready;
  return this.serial(async()=>{if(!this.enabled||!this.consent?.checked)return;
   try{await this.issue('issue');}catch{this.warn('Research authorization is unavailable. This adventure will stay local; gameplay and exports remain available.');}
  });
 }
 private renew(){
  return this.serial(async()=>{if(!this.enabled||!this.consent?.checked)return;
   try{const previous=JSON.parse(localStorage.getItem(TEST)??'null');if(previous){await this.issue('renew',previous);this.sync.online();}}catch{/* Keep the durable queue; retry on the next renewal/connectivity event. */}
  });
 }
 private async revoke(){
  try{const previous=JSON.parse(localStorage.getItem(TEST)??'null');if(previous){localStorage.removeItem(TEST);this.sync.stopSession(previous.sessionId);await this.issue('revoke',previous);}}catch{this.warn('Local uploads are stopped. Server revocation could not be confirmed; its short authorization still expires.');}
 }
}
