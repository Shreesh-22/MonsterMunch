import { zipSync, strToU8 } from 'fflate';
import type { LocalSession } from '../ui/SessionRepository';
import type { ItemSessionData } from '../items/types';
import type { PredictionRecord } from '../items/PredictionResults';
import { notApplicable,notCollected,recorded,stableRecordId,parseResearchBundle,type ResearchBundle,type ResearchJournal,type Observed } from './schema';
const optional=<T>(value:T|undefined,reason:string):Observed<T>=>value===undefined?notCollected(reason):recorded(value);
const missing=(reason:string)=>notCollected(reason);
export function buildResearchBundle(session:LocalSession,data:ItemSessionData,journal:ResearchJournal,options:{includeIdentity?:boolean;exportedAt?:string}={}):ResearchBundle{
 if(data.sessionId!==session.id||journal.sessionId!==session.id)throw new Error('Cannot export mixed sessions.');
 const sid=session.id,predictions=data.predictions??[],entries=data.encounters;
 const encounterId=(e:typeof entries[number])=>e.encounterId??stableRecordId(sid,'encounter',JSON.stringify([e.spawnedAt,e.slot,e.itemId]));
 const association=new Map<PredictionRecord,typeof entries[number]>();
 for(const p of predictions){const e=p.encounterId?entries.find(e=>encounterId(e)===p.encounterId):[...entries].reverse().find(e=>e.itemId===p.itemId&&e.spawnedAt<=p.recordedAt);if(e)association.set(p,e);}
 const roundPrefix=data.round?`r${data.round}:`:'';
 const explanationId=(p:PredictionRecord)=>stableRecordId(sid,'explanation',roundPrefix+p.itemId);
 const firstStart=journal.events.find(e=>e.type==='session_started');
 const correct=predictions.filter(p=>p.correct).length;
 const result={id:stableRecordId(sid,'results',roundPrefix+'initial-model'),sessionId:sid,trainingExamples:data.training?.responses.length??0,itemsEncountered:new Set(entries.filter(e=>e.noticedAt||e.interactedAt).map(e=>e.itemId)).size,totalPredictions:predictions.length,correct,incorrect:predictions.length-correct,accuracy:predictions.length?100*correct/predictions.length:0,score:correct,confusedItemIds:predictions.filter(p=>!p.correct).map(p=>p.itemId),completedAt:optional(data.gameplayCompletedAt,'Round not completed.')};
 const bundle:ResearchBundle={schemaVersion:1,exportedAt:options.exportedAt??new Date().toISOString(),
  session:{id:sid,checkpoint:session.checkpoint,status:data.gameplayCompletedAt?'completed':'incomplete',startedAt:firstStart?recorded(firstStart.at):missing('Session start predates activity recording or was not observed.'),lastSavedAt:session.lastSavedAt,completedAt:optional(data.gameplayCompletedAt,'Round not completed.'),firstObservedAt:journal.events.length?recorded(journal.firstObservedAt):missing('No activity observed for this legacy session.'),activeMs:journal.events.length?recorded(journal.activeMs):missing('Legacy activity duration was not collected.'),screenActiveMs:journal.screenActiveMs,activityCoverage:'prospective-only',feedbackCapability:'not_implemented',retrainingCapability:'not_implemented'},
  // Names are identity, never research data: they appear only when the researcher explicitly opts in, and only here.
  identity:options.includeIdentity?recorded({sessionId:sid,nickname:session.identityCollected===false?notApplicable('Nickname collection disabled for this session.'):session.firstName!==undefined?notApplicable('Session uses separate first and last name fields.'):recorded(session.displayName),
   firstName:session.identityCollected===false?notApplicable('Name collection disabled for this session.'):session.firstName!==undefined?recorded(session.firstName):notCollected('Session created with a single nickname field.'),
   lastName:session.identityCollected===false?notApplicable('Name collection disabled for this session.'):session.lastName!==undefined?recorded(session.lastName):notCollected('Session created with a single nickname field.')}):missing('Identity excluded by export choice.'),
  activities:journal.events,
  training:(data.training?.responses??[]).map(r=>({id:r.responseId??stableRecordId(sid,'training',String(r.order)),sessionId:sid,itemId:r.itemId,order:r.order,featuresDisplayed:r.featuresShown,studentLabel:r.studentLabel,...(r.groundTruthLabel!==undefined?{groundTruthLabel:recorded(r.groundTruthLabel)}:{}),...(r.answerCorrect!==undefined?{answerCorrect:recorded(r.answerCorrect)}:{}),...(r.attempt!==undefined?{attempt:r.attempt}:{}),presentedAt:r.shownAt,respondedAt:r.answeredAt,responseSeconds:r.responseSeconds,responseTimeBasis:r.responseTimeBasis??'legacy-wall',featurePriorities:r.featurePriorities?recorded(r.featurePriorities):missing('Feature priorities are not selected in the current game.')})),
  trainingPlan:data.training?recorded({order:data.training.order,selectionStrategy:data.training.selectionStrategy,completed:data.training.completed,startedAt:data.training.startedAt,completedAt:optional(data.training.completedAt,'Training not completed.')}):missing('Training has not started.'),
  knn:optional(data.knn,'No student-trained model exists yet.'),
  encounters:entries.map(e=>{const p=predictions.find(p=>association.get(p)===e);return{id:encounterId(e),sessionId:sid,itemId:e.itemId,slot:e.slot,encounteredAt:e.spawnedAt,noticedAt:optional(e.noticedAt,'Item not noticed yet.'),inspectedAt:optional(e.interactedAt,'Item not inspected yet.'),resolvedAt:optional(e.resolvedAt,'Encounter not resolved yet.'),features:p?recorded(p.features):e.features?recorded(e.features):missing('No historical feature snapshot for this encounter.'),studentPrediction:missing('The current game does not ask for student predictions.'),munchPrediction:p?recorded(p.predictedLabel):missing('No completed prediction record.'),monsterAction:p?recorded(p.predictedLabel==='food'?'eat' as const:'leave' as const):e.outcome==='fed'?recorded('eat' as const):e.outcome==='left'?recorded('leave' as const):missing('No completed action.'),explanationId:p?recorded(explanationId(p)):missing('No completed explanation.'),groundTruthLabel:p?recorded(p.groundTruthLabel):missing('No recorded evaluation.'),correct:p?recorded(p.correct):missing('No recorded evaluation.'),reactionAnimation:p?recorded(p.animationOutcome):missing('No recorded reaction.'),animationCompleted:p?recorded(p.animationCompleted):missing('No recorded reaction.'),completionStatus:e.resolvedAt?'completed' as const:p?'decision_completed' as const:e.outcome==='cancelled'?'cancelled' as const:e.interactedAt?'inspected' as const:e.noticedAt?'noticed' as const:'spawned' as const,predictionAssociation:p?(p.encounterId?'explicit-id' as const:'legacy-item-time' as const):'not_collected' as const};}),
  explanations:predictions.map(p=>({id:explanationId(p),sessionId:sid,encounterId:association.has(p)?recorded(encounterId(association.get(p)!)):missing('No matching historical encounter.'),itemId:p.itemId,k:p.k,effectiveK:p.effectiveK,encodingVersion:p.encodingVersion,vector:p.vector,predictedLabel:p.predictedLabel,features:p.features,numeric:p.numeric,recordedAt:p.recordedAt,trainedItem:p.trainedItem,groundTruthLabel:p.groundTruthLabel,correct:p.correct,animationOutcome:p.animationOutcome,animationCompleted:p.animationCompleted,neighbors:p.neighbors,votes:p.votes,tied:p.tied,explanation:p.explanation})),
  feedback:journal.feedback,retraining:journal.retraining,
  results:data.gameplayCompletedAt||predictions.length?recorded(result):missing('No predictions or completed round yet.'),
 };
 return parseResearchBundle(bundle);
}
export function jsonExport(bundle:ResearchBundle):string{return JSON.stringify(parseResearchBundle(bundle),null,2)+'\n';}
/** CSV cells retain numeric precision; spreadsheet formulas in string cells are neutralized. */
export function csvCell(value:unknown):string{
 let text=value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):String(value);
 if(typeof value==='string'&&/^[\s]*[=+\-@\t\r]/.test(text))text="'"+text;
 return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;
}
function table(columns:string[],rows:Record<string,unknown>[]):string{return columns.join(',')+'\r\n'+rows.map(r=>columns.map(c=>csvCell(r[c])).join(',')).join('\r\n')+(rows.length?'\r\n':'');}
function flatten(row:object):Record<string,unknown>{const result:Record<string,unknown>={};for(const [k,v]of Object.entries(row)){if(v&&typeof v==='object'&&'status'in v){result[k+'_status']=v.status;result[k+'_value']='value'in v?v.value:null;result[k+'_reason']='reason'in v?v.reason:null;}else result[k]=v;}return result;}
const obs=(key:string)=>[key+'_status',key+'_value',key+'_reason'];
export function csvTables(input:ResearchBundle):Record<string,string>{
 const b=parseResearchBundle(input),sid=b.session.id;
 const files:Record<string,string>={
  'sessions.csv':table(['schemaVersion','id','checkpoint','status',...obs('startedAt'),'lastSavedAt',...obs('completedAt'),...obs('firstObservedAt'),...obs('activeMs'),'screenActiveMs','activityCoverage','feedbackCapability','retrainingCapability','exportedAt'],[{schemaVersion:b.schemaVersion,...flatten(b.session),exportedAt:b.exportedAt}]),
  'session_identity.csv':table(['sessionId',...obs('nickname'),...obs('firstName'),...obs('lastName')],b.identity.status==='recorded'?[flatten(b.identity.value)]:[]),
  'activity_events.csv':table(['id','sessionId','type','at','screen',...obs('itemId'),'metadata',...obs('dedupeKey')],b.activities.map(flatten)),
  'training_responses.csv':table(['id','sessionId','itemId','order','featuresDisplayed','studentLabel','presentedAt','respondedAt','responseSeconds','responseTimeBasis','attempt',...obs('groundTruthLabel'),...obs('answerCorrect'),...obs('featurePriorities')],b.training.map(flatten)),
  'encounters.csv':table(['id','sessionId','itemId','slot','encounteredAt',...['noticedAt','inspectedAt','resolvedAt','features','studentPrediction','munchPrediction','monsterAction','explanationId','groundTruthLabel','correct','reactionAnimation','animationCompleted'].flatMap(obs),'completionStatus','predictionAssociation'],b.encounters.map(flatten)),
  'prediction_explanations.csv':table(['id','sessionId',...obs('encounterId'),'itemId','k','effectiveK','encodingVersion','vector','predictedLabel','features','numeric','recordedAt','trainedItem','groundTruthLabel','correct','animationOutcome','animationCompleted','votes','tied','explanation'],b.explanations.map(p=>{const {neighbors,...rest}=p;return flatten(rest);})),
  'prediction_neighbors.csv':table(['id','sessionId','explanationId','rank','itemId','studentLabel','distance','vector','trainingOrder'],b.explanations.flatMap(p=>p.neighbors.map((n,index)=>({id:stableRecordId(sid,'neighbor',p.id+':'+index),sessionId:sid,explanationId:p.id,rank:index+1,itemId:n.itemId,studentLabel:n.studentLabel,distance:n.distance,vector:n.vector,trainingOrder:n.order})))),
  'training_plans.csv':table(['sessionId','order','selectionStrategy','completed','startedAt',...obs('completedAt')],b.trainingPlan.status==='recorded'?[{sessionId:sid,...flatten(b.trainingPlan.value)}]:[]),
  'knn_models.csv':table(['id','sessionId','k','encodingVersion','encoder','examples','vectors'],b.knn.status==='recorded'?[{id:stableRecordId(sid,'model','initial'),sessionId:sid,...b.knn.value}]:[]),
  'feedback.csv':table(['id','sessionId','at',...obs('itemId'),'kind',...['rating','correctedLabel','changedExamples','changedFeatures','resultsBeforeId','resultsAfterId'].flatMap(obs)],b.feedback.map(flatten)),
  'retraining_events.csv':table(['id','sessionId','startedAt',...['completedAt','resultsBeforeId','resultsAfterId','modelBefore','modelAfter','resultsBefore','resultsAfter'].flatMap(obs)],b.retraining.map(flatten)),
  'results.csv':table(['id','sessionId','trainingExamples','itemsEncountered','totalPredictions','correct','incorrect','accuracy','score','confusedItemIds',...obs('completedAt')],b.results.status==='recorded'?[flatten(b.results.value)]:[]),
 };
 files['manifest.json']=JSON.stringify({schemaVersion:b.schemaVersion,sessionId:sid,exportedAt:b.exportedAt,identityStatus:b.identity.status,trainingPlanStatus:b.trainingPlan.status,knnStatus:b.knn.status,resultsStatus:b.results.status,missingValues:'Empty CSV values use adjacent status/reason columns. Legacy missing values are not reconstructed.',csvStringSafety:'Formula-like strings are prefixed with an apostrophe; JSON retains exact originals.',tables:Object.keys(files)},null,2)+'\n';
 return files;
}
export function csvZip(bundle:ResearchBundle):Uint8Array{return zipSync(Object.fromEntries(Object.entries(csvTables(bundle)).map(([name,value])=>[name,strToU8(value)])));}
export function exportFilename(sessionId:string,format:'json'|'zip'):string {return `monster-munch-session_${sessionId.replace(/[^a-zA-Z0-9_-]/g,'_')}.${format}`;}
