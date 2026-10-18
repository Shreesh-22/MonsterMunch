import {stableRecordId,type ResearchBundle} from './schema';
/** Opaque technical receipt identifiers, not new research measurements. Shared with server normalization. */
export function deliveryRecordIds(b:ResearchBundle):string[]{
 const sid=b.session.id,groups:Record<string,string[]>={research_sessions:[sid],activity_events:b.activities.map(r=>r.id),training_plans:b.trainingPlan.status==='recorded'?[sid]:[],training_responses:b.training.map(r=>r.id),knn_models:b.knn.status==='recorded'?[stableRecordId(sid,'model','initial')]:[],encounters:b.encounters.map(r=>r.id),prediction_explanations:b.explanations.map(r=>r.id),prediction_neighbors:b.explanations.flatMap(p=>p.neighbors.map((_,i)=>stableRecordId(sid,'neighbor',p.id+':'+i))),session_results:b.results.status==='recorded'?[b.results.value.id]:[],feedback_records:b.feedback.map(r=>r.id),retraining_events:b.retraining.map(r=>r.id)};
 return Object.entries(groups).flatMap(([table,ids])=>ids.map(id=>stableRecordId(sid,table,id)));
}
