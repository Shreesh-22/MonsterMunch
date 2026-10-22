import type {Capability} from './handler.ts';
export interface ResearchGrant extends Capability {aud:'mmc-research';approvalId:string;issuedAt:number;nonce?:string;purpose?:'administrator-self-test'|'automatic-supervised';administratorId?:string;identityAllowed?:boolean;verification?:boolean}
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const encoded=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const key=(secret:string)=>crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
/** Server/researcher authority only. Never bundled in the game or exposed as a public issuing endpoint. */
export async function signCapability(grant:ResearchGrant,secret:string):Promise<string>{
 if(secret.length<32)throw Error('invalid_signing_configuration');
 const payload=encoded(new TextEncoder().encode(JSON.stringify(grant)));
 return payload+'.'+encoded(new Uint8Array(await crypto.subtle.sign('HMAC',await key(secret),new TextEncoder().encode(payload))));
}
export async function verifyCapability(token:string,secret:string,approvalId:string,now=Date.now()):Promise<ResearchGrant|null>{
 if(secret.length<32||!approvalId||token.length>4096)return null;
 try{const parts=token.split('.');if(parts.length!==2)return null;
 if(!await crypto.subtle.verify('HMAC',await key(secret),bytes(parts[1]),new TextEncoder().encode(parts[0])))return null;
 const c=JSON.parse(new TextDecoder().decode(bytes(parts[0]))) as ResearchGrant;
 if(c.aud!=='mmc-research'||c.approvalId!==approvalId||c.scope!=='research:write'||c.collectionApproved!==true||typeof c.sessionId!=='string'||!c.sessionId.trim()||c.sessionId.length>200||!Number.isFinite(c.issuedAt)||c.issuedAt>now||!Number.isFinite(c.expiresAt)||c.expiresAt<=now||c.expiresAt-c.issuedAt>15*60_000)return null;
 return c;
 }catch{return null;}
}
