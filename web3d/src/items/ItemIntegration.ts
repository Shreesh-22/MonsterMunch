import { predictionResults } from './PredictionResults';
import type { Game } from '../core/Game';
import type { Application } from '../ui/Application';
import { ItemAssetLibrary } from './ItemAssetLibrary';
import { loadItemCatalog, type ItemCatalog } from './ItemCatalog';
import { ItemEncounterSystem } from './ItemEncounterSystem';
import { disposeFloatingShared } from './FloatingItem';
import { loadGroundTruth, type GroundTruth } from './GroundTruth';
import { ItemSessionStore } from './ItemSessionStore';
import { TrainingController } from './TrainingController';
import { ChallengeController } from './ChallengeController';
import { GameplayTutorial } from './GameplayTutorial';
import { scoreFromPredictions, formatClock } from './Challenge';
import { LocalLeaderboard, entryIdFor } from './Leaderboard';
import { LeaderboardUpdates } from '../leaderboard/LeaderboardUpdates';
import { GlobalLeaderboard } from '../leaderboard/GlobalLeaderboard';
import type { GlobalBoardView } from '../ui/contracts';

/**
 * Wires the item system into the existing app: one shared catalog + GLB cache, the Training Lab controller,
 * and (per Game instance — quality changes rebuild the Game) the main-game encounter system.
 * If the item data cannot load, the rest of the game keeps working and the student sees a short notice.
 */
export class ItemIntegration {
  readonly assets: ItemAssetLibrary;
  readonly store: ItemSessionStore;
  readonly training: TrainingController;
  encounters: ItemEncounterSystem | null = null;
  challenge: ChallengeController | null = null;
  tutorial: GameplayTutorial | null = null;
  readonly leaderboard = new LocalLeaderboard();
  /** Cross-device leaderboard (separate from research; uploads a generated per-round pseudonym and the score). */
  readonly global = new GlobalLeaderboard(undefined,undefined,undefined,undefined,localId=>{
    const m=/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})#(\d+)$/i.exec(localId);if(!m)return;
    const capability=this.ui.researchSync.leaderboardCapability(m[1]);return capability?{sessionId:m[1],round:Number(m[2]),capability}:undefined;
  });
  private updates:LeaderboardUpdates;
  private refreshFlight:Promise<void>|null=null;
  private refreshContext='';
  private game: Game | null = null;
  private encounterSession: string | null = null;
  private completing = false;
  private unavailableSession: string | null = null;

  private constructor(private readonly ui: Application, readonly catalog: ItemCatalog, private readonly truth: GroundTruth) {
    this.updates=new LeaderboardUpdates(()=>this.global.flush(),()=>!document.hidden&&['RESULTS','LEADERBOARD'].includes(this.ui.state.snapshot.screen),()=>this.refreshGlobal(this.ui.state.snapshot.screen==='RESULTS'?'results':'menu',this.ui.state.snapshot.screen==='RESULTS'&&this.ui.session?entryIdFor(this.ui.session.id,this.store.get(this.ui.session.id).round??0):undefined,true));
    this.updates.start();
    window.addEventListener('online',this.wakeLeaderboard);document.addEventListener('visibilitychange',this.wakeLeaderboard);
    this.store = new ItemSessionStore(localStorage,ui.research);
    this.assets = new ItemAssetLibrary(catalog);
    this.training = new TrainingController(ui, catalog, this.assets, truth, this.store);
    ui.state.subscribe(() => this.sync());
    ui.onPlayAgain = () => void this.playAgain();
    ui.leaderboardSource = () => this.leaderboardView();
    ui.onLeaderboardOpened = () => void this.refreshGlobal('menu');
    void this.global.flush();   // retry anything queued while offline last time
  }

  static async create(ui: Application): Promise<ItemIntegration | null> {
    try {
      const [catalog, truth] = await Promise.all([loadItemCatalog(), loadGroundTruth()]);
      return new ItemIntegration(ui, catalog, truth);
    } catch (err) {
      console.error('[items] item data could not load; training items and city encounters are unavailable.', err);
      ui.notify('Items could not load. Check your connection and reload the page.', 'warning');
      return null;
    }
  }

  /** Call after a Game has finished loading (initial load and after each quality rebuild). */
  attachGame(game: Game): void { this.detachGame(); this.game = game; this.sync(); }
  /** Call before a Game is disposed. */
  detachGame(): void { this.disposeRound(); this.game = null; }
  private disposeRound(): void { this.tutorial?.dispose(); this.tutorial = null; this.challenge?.dispose(); this.challenge = null; this.encounters?.dispose(); this.encounters = null; this.encounterSession = null; }

  private sync(): void {
    const s = this.ui.state.snapshot; const session = this.ui.session;
    if(s.screen==='RESULTS'&&session)this.renderResults(session.id);
    if(s.screen==='TRAINING_COMPLETE'&&session){const training=this.store.get(session.id).training;this.ui.setTrainingCompletion({exampleCount:training?.responses.length??0,completed:!!training?.responses.length});}
    if(session?.id!==this.unavailableSession)this.unavailableSession=null;
    // dev builds can reach the main game through the ?devSkip shortcut without finished training
    const inMainGame = s.screen === 'MAIN_GAME' && !!session && (session.trainingComplete || import.meta.env.DEV);
    if (session?.id !== this.encounterSession || !this.game) this.disposeRound();
    if (inMainGame && this.game?.grid && session && !this.encounters && this.unavailableSession!==session.id) {
      try {
        const model=this.store.trainModel(session.id,this.catalog);
        this.encounters = new ItemEncounterSystem(this.game, this.catalog, this.assets, this.store, this.ui, session.id, model, this.truth);
        this.encounterSession = session.id;
        const challenge = new ChallengeController(this.game, this.store, session.id, this.encounters, this.ui);
        this.challenge = challenge;
        this.encounters.onAllMet = () => challenge.allItemsDone();
        challenge.onEnd = () => void this.finishGame(session.id);
        // a save that already ended (e.g. the tab closed during the hand-off) goes straight to results
        if (challenge.clock.ended) queueMicrotask(() => void this.finishGame(session.id));
        else if (this.needsTutorial(session.id)) {
          // practice with the student's FIRST training example (never one of the 23 challenge items)
          const practice = [...model.snapshot.examples].sort((a, b) => a.order - b.order)[0]?.itemId;
          if (practice) { this.tutorial = new GameplayTutorial(this.game, this.encounters, this.store, session.id, this.ui.bubbleHost, practice, this.ui.research); this.tutorial.begin(); }
        }
      } catch(err) {
        console.error('[KNN] Training examples unavailable',err);this.unavailableSession=session.id;
        this.ui.notify('Munch needs your training examples before predicting. Please return to the Training Lab.','warning');
        this.ui.setEncounterPrompt({itemName:'Teach Munch first',text:'This save has no usable model. No labels or predictions have been invented.',actions:[{id:'train-again',label:'Return to Training Lab',key:'Space',tone:'primary'}]});
        this.ui.onEncounterAction=id=>{if(id==='train-again'){this.unavailableSession=null;void this.ui.returnToTraining();}};
      }
    }
    if (this.encounters) { this.encounters.reduceMotion = this.ui.preferences.reduceMotion; this.encounters.setActive(inMainGame); }
    if (inMainGame && this.encounters?.remaining) this.ui.updateHud({ objective: 'Find items for Munch', instruction: 'Follow the glowing arrows to find an item! Press Space when you’re close. Watch how Munch makes his decision! You have 5 minutes.' });
  }

  /** Show the gameplay tutorial once: first round only, before any encounter or challenge time exists. */
  private needsTutorial(sessionId:string):boolean{
    const d=this.store.get(sessionId);
    return !d.tutorial&&(d.round??0)===0&&d.encounters.length===0&&!(d.predictions?.length)&&(d.challenge?.activeSeconds??0)===0;
  }
  private resultsFor(sessionId:string){
    const data=this.store.get(sessionId);const records=data.predictions??[];const r=predictionResults(records,data.training?.responses.length??0);const sc=scoreFromPredictions(records);
    const ch=data.challenge;const reason=ch?.endReason??(data.gameplayCompletedAt?'all-items':undefined);
    return {data,r,sc,ch,reason,round:data.round??0};
  }
  private renderResults(sessionId:string) {
    const {data,r,sc,ch,reason,round}=this.resultsFor(sessionId);
    // a finished challenge is added to this device's leaderboard exactly once (keyed by session + round)
    // this device's board shows the name the player entered (local only; the global board uses generated pseudonyms)
    const me=this.ui.session?.id===sessionId?this.ui.session:null;const localName=me?`${me.firstName??''} ${me.lastName??''}`:null;
    if(data.gameplayCompletedAt)this.leaderboard.submit(sessionId,round,{score:sc.score,correct:sc.correct,completed:sc.completed,finishedAt:data.gameplayCompletedAt},localName);
    // ...and queued once for the global leaderboard (idempotent per round; uploaded in the background, retried later if offline)
    const localId=entryIdFor(sessionId,round);
    if(data.gameplayCompletedAt&&this.global.enabled&&this.ui.session?.id===sessionId)
      this.global.enqueue(localId,this.ui.session.firstName,this.ui.session.lastName,{score:sc.score,correct:sc.correct,wrong:sc.incorrect,items:sc.completed,durationSeconds:Math.round(ch?.activeSeconds??1)});
    const remaining=ch?Math.max(0,ch.limitSeconds-ch.activeSeconds):undefined;
    const view={score:sc.score,accuracy:r.accuracy,correctPredictions:sc.correct,incorrectPredictions:sc.incorrect,stars:(r.accuracy>=90?3:r.accuracy>=65?2:r.total?1:0) as 0|1|2|3,completed:!!data.gameplayCompletedAt,
      endReason:reason,completedEncounters:sc.completed,remainingTime:reason==='all-items'&&remaining!==undefined?formatClock(remaining):undefined,
      leaderboard:this.leaderboardView(entryIdFor(sessionId,round)),pseudonym:this.leaderboard.pseudonym(sessionId,localName),storageWarning:this.leaderboard.lastError??undefined,
      learning:this.learningSummary(data.predictions??[]),global:this.globalView(data.gameplayCompletedAt?localId:undefined,this.global.enabled?'loading':'disabled',[])};
    this.ui.setResults(view);
    void this.refreshGlobal('results',data.gameplayCompletedAt?localId:undefined);
    return view;
  }
  /** Learning summary from the saved prediction records only: the first item Munch got wrong, with the real neighbours it used. */
  private learningSummary(records:readonly import('./PredictionResults').PredictionRecord[]){
    const miss=records.find(p=>p.correct===false);const k=records[0]?.k??3;
    if(!miss)return {k,tricky:null};
    const actual:'food'|'non-food'=miss.groundTruthLabel==='food'?'food':'non-food';
    return {k,tricky:{name:this.catalog.get(miss.itemId)?.displayName??miss.itemId,predicted:miss.predictedLabel,actual,
      neighbors:miss.neighbors.map(n=>({name:this.catalog.get(n.itemId)?.displayName??n.itemId,label:n.studentLabel,distance:n.distance}))}};
  }
  /** What the student sees about the global board and their own upload; queued results are never shown as global rows. */
  private globalView(localId:string|undefined,status:GlobalBoardView['status'],rows:GlobalBoardView['rows']):GlobalBoardView{
    const rec=localId?this.global.record(localId):undefined;
    const mine:GlobalBoardView['mine']=rec?{state:rec.state,score:rec.payload.score,displayName:rec.payload.displayName}
      :localId&&this.global.enabled?{state:'rejected',score:this.leaderboard.view(localId).rows.find(r=>r.you)?.score??0}:undefined;
    return {status,rows,mine};
  }
  private globalRefresh=0;
  private loadedRows=25;
  /** Upload anything pending, then fetch the global top 10 (+ this round's row if it is further down). */
  private wakeLeaderboard=()=>{if(!document.hidden)void this.updates.tick().catch(()=>{});};
  private async refreshGlobal(target:'results'|'menu',localId?:string,background=false):Promise<void>{
    const context=target+':'+(localId??'');
    if(this.refreshFlight){if(background||this.refreshContext===context)return this.refreshFlight;await this.refreshFlight;}
    this.refreshContext=context;
    const flight=this.loadGlobal(target,localId,background);this.refreshFlight=flight;try{await flight;}finally{if(this.refreshFlight===flight)this.refreshFlight=null;}
  }
  private async loadGlobal(target:'results'|'menu',localId?:string,background=false):Promise<void>{
    if(!this.global.enabled){this.ui.setGlobalBoard(target,this.globalView(localId,'disabled',[]));return;}
    const ticket=++this.globalRefresh;
    if(!background)this.ui.setGlobalBoard(target,this.globalView(localId,'loading',[]));
    try{await this.global.flush(!background);}catch{/* stays queued */}
    const entryId=localId?this.global.record(localId)?.entryId:undefined;
    let view:GlobalBoardView;
    try{const page=await this.global.ranked(this.loadedRows,entryId);view=this.globalView(localId,'ready',page.rows);view.total=page.total;view.hasMore=page.rows.length<page.total;view.onLoadMore=()=>{if(this.refreshFlight)return;this.loadedRows+=25;void this.refreshGlobal(target,localId,true);};if(view.mine&&page.own){view.mine.displayName=page.own.displayName;view.mine.rank=page.own.rank;}}
    catch{view=this.globalView(localId,'error',[]);}
    if(ticket===this.globalRefresh)this.ui.setGlobalBoard(target,view);
  }
  private leaderboardView(highlight?:string){const v=this.leaderboard.view(highlight);return v.rows.map(e=>({rank:e.rank,pseudonym:e.pseudonym,score:e.score,correct:e.correct,completed:e.completed,you:e.you}));}
  private async finishGame(sessionId:string):Promise<void>{
    if(this.completing||this.ui.session?.id!==sessionId||this.ui.state.snapshot.screen!=='MAIN_GAME')return;
    this.completing=true;
    try{
      const reason=this.challenge?.clock.remaining===0||this.store.get(sessionId).challenge?.endReason==='time'?'time':'all-items';
      this.store.endChallenge(sessionId,reason,this.challenge?.clock.activeSeconds??0);
      this.store.completeGameplay(sessionId);await this.ui.showGameResults(this.renderResults(sessionId));
    }
    catch(err){console.error(err);this.ui.notify('Results could not be saved. Please try opening results again.','warning');
      this.ui.setEncounterPrompt({itemName:'Round complete',text:'Your predictions are preserved.',actions:[{id:'results',label:'View results',key:'Space',tone:'primary'}]});
      this.ui.onEncounterAction=id=>{if(id==='results')void this.finishGame(sessionId);};
    }finally{this.completing=false;}
  }
  /** Play Again: archive the finished round, keep the trained model, start a fresh 5-minute challenge. */
  private async playAgain():Promise<void>{
    const session=this.ui.session;if(!session||this.ui.state.snapshot.screen!=='RESULTS')return;
    try{this.disposeRound();this.store.startNewRound(session.id);await this.ui.playAgain();}
    catch(err){console.error(err);this.ui.notify('A new challenge could not start. Please try again.','warning');}
  }

  dispose(): void { this.updates.dispose();window.removeEventListener('online',this.wakeLeaderboard);document.removeEventListener('visibilitychange',this.wakeLeaderboard);this.detachGame(); this.training.dispose(); this.assets.dispose(); disposeFloatingShared(); }
}
