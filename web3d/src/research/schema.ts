import { z } from 'zod';
export const RESEARCH_SCHEMA_VERSION = 1 as const;
const id = z.string().min(1).max(1024);
const timestamp = z.iso.datetime({ offset: true });
const json = z.json();
export const observed = <T extends z.ZodType>(value: T) => z.discriminatedUnion('status', [
  z.object({ status: z.literal('recorded'), value }).strict(),
  z.object({ status: z.enum(['not_collected', 'not_applicable']), reason: z.string().min(1) }).strict(),
]);
export type Observed<T> = { status: 'recorded'; value: T } | { status: 'not_collected' | 'not_applicable'; reason: string };
export const recorded = <T>(value:T):Observed<T> => ({status:'recorded',value});
export const notCollected = (reason:string):Observed<never> => ({status:'not_collected',reason});
export const notApplicable = (reason:string):Observed<never> => ({status:'not_applicable',reason});
export function stableRecordId(sessionId:string,kind:string,key:string):string { return [sessionId,kind,key].map(encodeURIComponent).join(':'); }
export function randomRecordId():string { return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''); }
export const eventTypes = ['session_started','session_resumed','session_paused','session_completed','screen_entered','screen_exited','ui_action','training_started','training_item_presented','training_label_submitted','training_completed','gameplay_started','item_encountered','item_inspected','prediction_generated','monster_action_completed','results_viewed','session_exported','feedback_submitted','label_corrected','training_example_added','training_example_removed','feature_selection_changed','retraining_started','retraining_completed'] as const;
export type ActivityEventType = typeof eventTypes[number];
export const ActivityEventSchema = z.object({id,sessionId:id,type:z.enum(eventTypes),at:timestamp,screen:z.string(),itemId:observed(id),metadata:z.record(z.string(),json),dedupeKey:observed(z.string())}).strict();
export type ActivityEvent = z.infer<typeof ActivityEventSchema>;
const label=z.enum(['food','non-food']);
const features=z.object({smell:z.string(),texture:z.string(),softness:z.string(),color:z.string(),shape:z.string()}).strict();
const finite=z.number().finite();
const vector=z.array(finite);
const neighbor=z.object({itemId:id,studentLabel:label,distance:finite.nonnegative(),vector,order:z.number().int().nonnegative()}).strict();
export const ExplanationSchema=z.object({id,sessionId:id,encounterId:observed(id),itemId:id,k:z.number().int().positive(),effectiveK:z.number().int().positive(),encodingVersion:z.string(),vector,predictedLabel:label,features,numeric:z.record(z.string(),finite),recordedAt:timestamp,trainedItem:z.boolean(),groundTruthLabel:z.enum(['food','not_food']),correct:z.boolean(),animationOutcome:z.string(),animationCompleted:z.boolean(),neighbors:z.array(neighbor).min(1),votes:z.object({food:z.number().int().nonnegative(),'non-food':z.number().int().nonnegative()}).strict(),tied:z.boolean(),explanation:z.string()}).strict().superRefine((p,ctx)=>{
 if(p.neighbors.length!==p.effectiveK||p.effectiveK>p.k||p.votes.food+p.votes['non-food']!==p.effectiveK)ctx.addIssue({code:'custom',message:'Neighbor count/votes do not match effective K.'});
 for(const l of ['food','non-food'] as const)if(p.neighbors.filter(n=>n.studentLabel===l).length!==p.votes[l])ctx.addIssue({code:'custom',message:'Votes differ from neighbor labels.'});
 const expected=p.predictedLabel===(p.groundTruthLabel==='food'?'food':'non-food');if(p.correct!==expected)ctx.addIssue({code:'custom',message:'Evaluation correctness conflicts with recorded labels.'});
 if(new Set(p.neighbors.map(n=>n.itemId)).size!==p.neighbors.length)ctx.addIssue({code:'custom',message:'Duplicate neighbor.'});
});
export const FeedbackSchema=z.object({id,sessionId:id,at:timestamp,itemId:observed(id),kind:z.enum(['feedback_submitted','label_corrected','training_example_added','training_example_removed','feature_selection_changed']),rating:observed(z.enum(['up','down'])),correctedLabel:observed(label),changedExamples:observed(z.array(id)),changedFeatures:observed(z.record(z.string(),json)),resultsBeforeId:observed(id),resultsAfterId:observed(id)}).strict();
export type FeedbackRecord=z.infer<typeof FeedbackSchema>;
export const RetrainingSchema=z.object({id,sessionId:id,startedAt:timestamp,completedAt:observed(timestamp),resultsBeforeId:observed(id),resultsAfterId:observed(id),modelBefore:observed(json),modelAfter:observed(json),resultsBefore:observed(json).default({status:'not_collected',reason:'No before-retraining results supplied.'}),resultsAfter:observed(json).default({status:'not_collected',reason:'No after-retraining results supplied.'})}).strict();
export type RetrainingEvent=z.infer<typeof RetrainingSchema>;
export const JournalSchema=z.object({schemaVersion:z.literal(1),sessionId:id,firstObservedAt:timestamp,events:z.array(ActivityEventSchema),activeMs:finite.nonnegative(),screenActiveMs:z.record(z.string(),finite.nonnegative()),feedback:z.array(FeedbackSchema),retraining:z.array(RetrainingSchema)}).strict().superRefine((j,ctx)=>{for(const rows of [j.events,j.feedback,j.retraining]){if(new Set(rows.map(r=>r.id)).size!==rows.length)ctx.addIssue({code:'custom',message:'Duplicate journal ID.'});if(rows.some(r=>r.sessionId!==j.sessionId))ctx.addIssue({code:'custom',message:'Cross-session journal record.'});}});
export type ResearchJournal=z.infer<typeof JournalSchema>;
const ModelSchema=z.object({k:z.number().int().positive(),encodingVersion:z.string(),encoder:z.object({categories:z.record(z.string(),z.array(z.string())),ranges:z.record(z.string(),z.tuple([finite,finite]))}).strict(),examples:z.array(z.object({itemId:id,features,studentLabel:label,order:z.number().int().nonnegative(),numeric:z.record(z.string(),finite)}).strict()),vectors:z.array(vector)}).strict().superRefine((m,ctx)=>{if(m.examples.length!==m.vectors.length||new Set(m.examples.map(e=>e.itemId)).size!==m.examples.length||new Set(m.vectors.map(v=>v.length)).size>1)ctx.addIssue({code:'custom',message:'Invalid model vector/example correspondence.'});});
export const ResearchBundleSchema=z.object({
 schemaVersion:z.literal(1),exportedAt:timestamp,
 session:z.object({id,checkpoint:z.string(),status:z.enum(['incomplete','completed']),startedAt:observed(timestamp),lastSavedAt:timestamp,completedAt:observed(timestamp),firstObservedAt:observed(timestamp),activeMs:observed(finite.nonnegative()),screenActiveMs:z.record(z.string(),finite.nonnegative()),activityCoverage:z.literal('prospective-only'),feedbackCapability:z.literal('not_implemented'),retrainingCapability:z.literal('not_implemented')}).strict(),
 identity:observed(z.object({sessionId:id,nickname:observed(z.string().max(32)),firstName:observed(z.string().max(30)).optional(),lastName:observed(z.string().max(30)).optional()}).strict()),
 activities:z.array(ActivityEventSchema),
 training:z.array(z.object({id,sessionId:id,itemId:id,order:z.number().int().nonnegative(),featuresDisplayed:features,studentLabel:label,groundTruthLabel:observed(z.enum(['food','not_food'])).optional(),answerCorrect:observed(z.boolean()).optional(),attempt:z.number().int().positive().optional(),presentedAt:timestamp,respondedAt:timestamp,responseSeconds:finite.nonnegative(),responseTimeBasis:z.enum(['foreground-active','legacy-wall']),featurePriorities:observed(z.record(z.string(),finite))}).strict()),
 trainingPlan:observed(z.object({order:z.array(id),selectionStrategy:z.string(),completed:z.boolean(),startedAt:timestamp,completedAt:observed(timestamp)}).strict()),
 knn:observed(ModelSchema),
 encounters:z.array(z.object({id,sessionId:id,itemId:id,slot:z.number().int().nonnegative(),encounteredAt:timestamp,noticedAt:observed(timestamp),inspectedAt:observed(timestamp),resolvedAt:observed(timestamp),features:observed(features),studentPrediction:observed(label),munchPrediction:observed(label),monsterAction:observed(z.enum(['eat','leave'])),explanationId:observed(id),groundTruthLabel:observed(z.enum(['food','not_food'])),correct:observed(z.boolean()),reactionAnimation:observed(z.string()),animationCompleted:observed(z.boolean()),completionStatus:z.enum(['spawned','noticed','inspected','decision_completed','completed','cancelled']),predictionAssociation:z.enum(['explicit-id','legacy-item-time','not_collected'])}).strict()),
 explanations:z.array(ExplanationSchema),feedback:z.array(FeedbackSchema),retraining:z.array(RetrainingSchema),
 results:observed(z.object({id,sessionId:id,trainingExamples:z.number().int().nonnegative(),itemsEncountered:z.number().int().nonnegative(),totalPredictions:z.number().int().nonnegative(),correct:z.number().int().nonnegative(),incorrect:z.number().int().nonnegative(),accuracy:finite.min(0).max(100),score:z.number().int().nonnegative(),confusedItemIds:z.array(id),completedAt:observed(timestamp)}).strict()),
}).strict().superRefine((b,ctx)=>{
 const collections=[b.activities,b.training,b.encounters,b.explanations,b.feedback,b.retraining];
 for(const rows of collections){if(new Set(rows.map(r=>r.id)).size!==rows.length)ctx.addIssue({code:'custom',message:'Duplicate record IDs.'});for(const r of rows)if(r.sessionId!==b.session.id)ctx.addIssue({code:'custom',message:'Cross-session association.'});}
 if(b.identity.status==='recorded'&&b.identity.value.sessionId!==b.session.id)ctx.addIssue({code:'custom',message:'Identity belongs to another session.'});
 if(b.results.status==='recorded'){const r=b.results.value;if(r.sessionId!==b.session.id||r.totalPredictions!==r.correct+r.incorrect||r.accuracy!==(r.totalPredictions?100*r.correct/r.totalPredictions:0))ctx.addIssue({code:'custom',message:'Inconsistent results.'});}
 for(const t of b.training){if(t.answerCorrect?.status==='recorded'&&(t.groundTruthLabel?.status!=='recorded'||t.answerCorrect.value!==(t.studentLabel===(t.groundTruthLabel.value==='food'?'food':'non-food'))))ctx.addIssue({code:'custom',message:'Training correctness conflicts with recorded answer key.'});}
 const explanationIds=new Set(b.explanations.map(e=>e.id));const encounterIds=new Set(b.encounters.map(e=>e.id));
 for(const e of b.encounters)if(e.explanationId.status==='recorded'&&!explanationIds.has(e.explanationId.value))ctx.addIssue({code:'custom',message:'Missing explanation reference.'});
 for(const e of b.explanations)if(e.encounterId.status==='recorded'&&!encounterIds.has(e.encounterId.value))ctx.addIssue({code:'custom',message:'Missing encounter reference.'});
});
export type ResearchBundle=z.infer<typeof ResearchBundleSchema>;
/** Explicit version dispatch; unknown future versions fail without rewriting the stored source. */
export function parseResearchBundle(value:unknown):ResearchBundle { return ResearchBundleSchema.parse(value); }
