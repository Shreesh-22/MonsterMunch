/** Installed once by the team on supervised computers; no student UI or private-read authority. */
export const DISPLAY_PERMISSION_KEY='mmc.leaderboard.display-permission.v1';
export interface BrowserDisplayPermission {token:string;preparedAt:number}
export function installDisplayPermission(storage:Pick<Storage,'getItem'|'setItem'>|null):void{
 if(typeof window==='undefined')return;
 const params=new URLSearchParams(window.location.hash.slice(1)),token=params.get('leaderboard-display');
 if(!token)return;
 // Fragments never reach the web server. Remove immediately, including if persistence is blocked.
 params.delete('leaderboard-display');
 window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search+(params.size?'#'+params.toString():''));
 if(!/^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(token)||token.length>1024)return;
 try{const old=readDisplayPermission(storage);if(old?.token===token)return;storage?.setItem(DISPLAY_PERMISSION_KEY,JSON.stringify({token,preparedAt:Date.now()}));}catch{}
}
export function readDisplayPermission(storage:Pick<Storage,'getItem'>|null):BrowserDisplayPermission|undefined{
 try{const p=JSON.parse(storage?.getItem(DISPLAY_PERMISSION_KEY)??'null');return p&&typeof p.token==='string'&&/^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(p.token)&&p.token.length<=1024&&Number.isSafeInteger(p.preparedAt)&&p.preparedAt>0?p:undefined;}catch{return undefined;}
}
