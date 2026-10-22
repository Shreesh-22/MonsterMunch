export type Checkpoint = 'TUTORIAL'|'TRAINING'|'TRAINING_COMPLETE'|'MAIN_GAME'|'EXPLORATION'|'RESULTS';
/** Local identity + progress record. firstName/lastName exist only for sessions created with the two-field form;
 * older sessions keep their single `displayName` (nickname) untouched. Names never enter research or item records. */
export interface LocalSession { id:string; displayName:string; firstName?:string; lastName?:string; enteredIdentity?:{firstName:string;lastName:string}; identityCollected?:boolean; checkpoint:Checkpoint; tutorialComplete:boolean; trainingComplete:boolean; lastSavedAt:string }
export interface SessionRepository { findByName(name:string):Promise<LocalSession[]>; findByPerson?(first:string,last:string):Promise<LocalSession[]>; save(session:LocalSession):Promise<void> }
export const sessionKey='mmc.sessions.v1';
export const normalizeName=(name:string)=>name.trim().replace(/\s+/g,' ').normalize('NFC').toLocaleLowerCase('en-US');
export const NAME_PART_MAX=30;
/** Letters (any script), spaces, hyphens, apostrophes and periods; must contain a letter. */
export const NAME_PART_PATTERN=/^(?=.*\p{L})[\p{L}\p{M} .'’-]+$/u;
export function cleanNamePart(value:string):string{return value.normalize('NFC').trim().replace(/\s+/g,' ');}
/** Returns a student-friendly problem with one name field, or '' when it is valid. */
export function namePartProblem(value:string,label:'first'|'last'):string{
 const v=cleanNamePart(value),name=label==='first'?'first name':'last name';
 if(!v)return `Please enter your ${name}.`;
 if(v.length>NAME_PART_MAX)return `Your ${name} can be up to ${NAME_PART_MAX} characters.`;
 if(!NAME_PART_PATTERN.test(v))return `Your ${name} can use letters, spaces, hyphens (-), apostrophes (') and periods.`;
 return '';
}
export const fullName=(first:string,last:string)=>`${cleanNamePart(first)} ${cleanNamePart(last)}`.trim();
export function validSession(value:unknown):value is LocalSession {
 const s=value as LocalSession;
 if(s?.enteredIdentity!==undefined){const i=s.enteredIdentity;if(!i||typeof i.firstName!=='string'||typeof i.lastName!=='string'||!i.firstName.trim()||!i.lastName.trim()||i.firstName.length>30||i.lastName.length>30||/[\x00-\x1f\x7f]/.test(i.firstName+i.lastName))return false;}
 return !!s && typeof s.id==='string' && !!s.id && typeof s.displayName==='string' && s.displayName.trim().length>0 && s.displayName.length<=2*NAME_PART_MAX+1 && (s.firstName===undefined||(typeof s.firstName==='string'&&s.firstName.length>0&&s.firstName.length<=NAME_PART_MAX)) && (s.lastName===undefined||(typeof s.lastName==='string'&&s.lastName.length>0&&s.lastName.length<=NAME_PART_MAX)) && ((s.firstName===undefined)===(s.lastName===undefined)) && (s.identityCollected===undefined||typeof s.identityCollected==='boolean') && typeof s.tutorialComplete==='boolean' && typeof s.trainingComplete==='boolean' && typeof s.lastSavedAt==='string' && Number.isFinite(Date.parse(s.lastSavedAt)) && ['TUTORIAL','TRAINING','TRAINING_COMPLETE','MAIN_GAME','EXPLORATION','RESULTS'].includes(s.checkpoint) && (!s.trainingComplete||s.tutorialComplete) && (s.checkpoint==='TUTORIAL'||s.tutorialComplete) && (!['TRAINING_COMPLETE','MAIN_GAME','RESULTS'].includes(s.checkpoint)||s.trainingComplete);
}
/** Browser-only adapter; replace with an authenticated backend adapter later. Never key records by display name. */
export class LocalSessionRepository implements SessionRepository {
 private read():LocalSession[]{
  const raw=localStorage.getItem(sessionKey); if(!raw)return [];
  const data=JSON.parse(raw); if(data.version!==1||!Array.isArray(data.sessions)||!data.sessions.every(validSession)||new Set(data.sessions.map((s:LocalSession)=>s.id)).size!==data.sessions.length)throw new Error('Saved progress could not be read safely.');
  return data.sessions;
 }
 async list():Promise<LocalSession[]>{return this.read();}
 async findByName(name:string):Promise<LocalSession[]>{return this.read().filter(s=>normalizeName(s.displayName)===normalizeName(name));}
 /** Two-field sessions match on first + last name. Older single-name sessions (no firstName) match when their
  *  nickname equals the full name or the first name, so returning students still find them; they are not rewritten. */
 async findByPerson(first:string,last:string):Promise<LocalSession[]>{
  const f=normalizeName(first),l=normalizeName(last),full=normalizeName(fullName(first,last));
  return this.read().filter(s=>s.firstName!==undefined&&s.lastName!==undefined?normalizeName(s.firstName)===f&&normalizeName(s.lastName)===l:[full,f].includes(normalizeName(s.displayName)));
 }
 async save(session:LocalSession):Promise<void>{
  if(!validSession(session))throw new Error('Invalid progress checkpoint.');
  const sessions=this.read(),index=sessions.findIndex(s=>s.id===session.id);
  if(index<0)sessions.push({...session});else sessions[index]={...session};
  localStorage.setItem(sessionKey,JSON.stringify({version:1,sessions}));
 }
}
