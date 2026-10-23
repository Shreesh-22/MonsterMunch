/** Write-only, prospective publication permission. Never confers private research access. */
export interface DisplayPermission {id:string;notBefore:number;scope:'leaderboard-public-name-v1'}
export async function verifyDisplayPermission(token:string,secret:string):Promise<DisplayPermission|null>{
 try{
  if(secret.length<32||token.length>1024)return null;
  const parts=token.split('.');if(parts.length!==2||!/^[A-Za-z0-9_-]+$/.test(parts[0])||!/^[a-f0-9]{64}$/.test(parts[1]))return null;
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const signature=new Uint8Array(parts[1].match(/../g)!.map(x=>parseInt(x,16)));
  if(!await crypto.subtle.verify('HMAC',key,signature,new TextEncoder().encode(parts[0])))return null;
  const p=JSON.parse(atob(parts[0].replace(/-/g,'+').replace(/_/g,'/'))) as DisplayPermission;
  if(p.scope!=='leaderboard-public-name-v1'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.id)||!Number.isSafeInteger(p.notBefore)||p.notBefore<=0||p.notBefore>Date.now())return null;
  return p;
 }catch{return null;}
}
