import { LocalSessionRepository } from '../ui/SessionRepository';
import { ItemSessionStore } from '../items/ItemSessionStore';
import { ResearchRecorder } from './ResearchRecorder';
import { buildResearchBundle,jsonExport,csvZip,exportFilename } from './export';
import './tool.css';
const root=document.getElementById('research-root')!;
async function start(){
 if(!import.meta.env.DEV||!['localhost','127.0.0.1','[::1]'].includes(location.hostname)){root.replaceChildren();const p=document.createElement('p');p.textContent='This local development export utility is unavailable here.';root.append(p);return;}
 root.innerHTML='<h1>Local research export</h1><p class="notice">This utility has no authentication. Anyone with access to this browser profile can read its saves. Use a controlled researcher browser. Exports stay on this computer; nothing is uploaded.</p><p>Only sessions saved on this exact origin are available. Production saves are separate from localhost saves.</p><label>Session<select id="research-session"></select></label><label class="identity-choice"><input type="checkbox" id="include-identity"> Include saved nickname (sensitive; excluded by default)</label><div class="actions"><button id="export-json" type="button">Export JSON</button><button id="export-csv" type="button">Export CSV ZIP</button></div><p id="research-status" role="status" aria-live="polite"></p>';
 const select=root.querySelector<HTMLSelectElement>('#research-session')!,status=root.querySelector<HTMLElement>('#research-status')!;
 const sessions=await new LocalSessionRepository().list();
 for(const session of sessions){const opt=document.createElement('option');opt.value=session.id;opt.textContent=`${session.id} · ${session.checkpoint}`;select.append(opt);}
 if(!sessions.length){status.textContent='No saved sessions on this origin. Start a local adventure, then return here.';root.querySelectorAll('button').forEach(b=>b.disabled=true);return;}
 const recorder=new ResearchRecorder(localStorage);window.addEventListener('pagehide',()=>recorder.flush());
 for(const [button,format] of [['export-json','json'],['export-csv','zip']] as const){root.querySelector('#'+button)!.addEventListener('click',()=>{
  try{
   const session=sessions.find(s=>s.id===select.value)!;const data=new ItemSessionStore().get(session.id);const includeIdentity=root.querySelector<HTMLInputElement>('#include-identity')!.checked;
   buildResearchBundle(session,data,recorder.snapshot(session.id),{includeIdentity}); // validation before recording an export request
   recorder.record(session.id,'session_exported',{screen:'LOCAL_EXPORT',metadata:{format,identityIncluded:includeIdentity,delivery:'download_requested'}});const persisted=recorder.flush();
   const bundle=buildResearchBundle(session,data,recorder.snapshot(session.id),{includeIdentity});
   const bytes=format==='json'?jsonExport(bundle):csvZip(bundle);const blob=new Blob([typeof bytes==='string'?bytes:new Uint8Array(bytes).buffer],{type:format==='json'?'application/json':'application/zip'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=exportFilename(session.id,format);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   status.textContent='Download requested. '+(persisted?'Export event saved locally.':'Research storage warning: the export includes in-memory events; keep this window open and save the file.');
  }catch(err){status.textContent='Export could not be created: '+(err instanceof Error?err.message:String(err))+' Original records have not been deleted.';}
 });}
}
void start().catch(e=>{root.textContent='Local records could not be read: '+String(e)+'. Existing storage has not been replaced.';});
