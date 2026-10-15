export type Checkpoint = 'TUTORIAL'|'TRAINING'|'TRAINING_COMPLETE'|'MAIN_GAME'|'EXPLORATION'|'RESULTS';
export interface LocalSession { id:string; displayName:string; checkpoint:Checkpoint; tutorialComplete:boolean; trainingComplete:boolean; lastSavedAt:string }
export interface SessionRepository { findByName(name:string):Promise<LocalSession[]>; save(session:LocalSession):Promise<void> }
export const sessionKey='mmc.sessions.v1';
export const normalizeName=(name:string)=>name.trim().normalize('NFC').toLocaleLowerCase('en-US');
export function validSession(value:unknown):value is LocalSession {
 const s=value as LocalSession;
 return !!s && typeof s.id==='string' && !!s.id && typeof s.displayName==='string' && s.displayName.trim().length>0 && s.displayName.length<=32 && typeof s.tutorialComplete==='boolean' && typeof s.trainingComplete==='boolean' && typeof s.lastSavedAt==='string' && Number.isFinite(Date.parse(s.lastSavedAt)) && ['TUTORIAL','TRAINING','TRAINING_COMPLETE','MAIN_GAME','EXPLORATION','RESULTS'].includes(s.checkpoint) && (!s.trainingComplete||s.tutorialComplete) && (s.checkpoint==='TUTORIAL'||s.tutorialComplete) && (!['TRAINING_COMPLETE','MAIN_GAME','EXPLORATION','RESULTS'].includes(s.checkpoint)||s.trainingComplete);
}
/** Browser-only adapter; replace with an authenticated backend adapter later. Never key records by display name. */
export class LocalSessionRepository implements SessionRepository {
 private read():LocalSession[]{
  const raw=localStorage.getItem(sessionKey); if(!raw)return [];
  const data=JSON.parse(raw); if(data.version!==1||!Array.isArray(data.sessions)||!data.sessions.every(validSession)||new Set(data.sessions.map((s:LocalSession)=>s.id)).size!==data.sessions.length)throw new Error('Saved progress could not be read safely.');
  return data.sessions;
 }
 async findByName(name:string):Promise<LocalSession[]>{return this.read().filter(s=>normalizeName(s.displayName)===normalizeName(name));}
 async save(session:LocalSession):Promise<void>{
  if(!validSession(session))throw new Error('Invalid progress checkpoint.');
  const sessions=this.read(),index=sessions.findIndex(s=>s.id===session.id);
  if(index<0)sessions.push({...session});else sessions[index]={...session};
  localStorage.setItem(sessionKey,JSON.stringify({version:1,sessions}));
 }
}
