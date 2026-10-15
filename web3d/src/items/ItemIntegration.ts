import { predictionResults } from './PredictionResults';
import { renderLearningResults } from './PredictionPanel';
import type { Game } from '../core/Game';
import type { Application } from '../ui/Application';
import { ItemAssetLibrary } from './ItemAssetLibrary';
import { loadItemCatalog, type ItemCatalog } from './ItemCatalog';
import { ItemEncounterSystem } from './ItemEncounterSystem';
import { disposeFloatingShared } from './FloatingItem';
import { loadGroundTruth, type GroundTruth } from './GroundTruth';
import { ItemSessionStore } from './ItemSessionStore';
import { TrainingController } from './TrainingController';

/**
 * Wires the item system into the existing app: one shared catalog + GLB cache, the Training Lab controller,
 * and (per Game instance — quality changes rebuild the Game) the main-game encounter system.
 * If the item data cannot load, the rest of the game keeps working and the student sees a short notice.
 */
export class ItemIntegration {
  readonly assets: ItemAssetLibrary;
  readonly store = new ItemSessionStore();
  readonly training: TrainingController;
  encounters: ItemEncounterSystem | null = null;
  private game: Game | null = null;
  private encounterSession: string | null = null;
  private completing = false;
  private unavailableSession: string | null = null;

  private constructor(private readonly ui: Application, readonly catalog: ItemCatalog, private readonly truth: GroundTruth) {
    this.assets = new ItemAssetLibrary(catalog);
    this.training = new TrainingController(ui, catalog, this.assets, truth, this.store);
    ui.state.subscribe(() => this.sync());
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
  detachGame(): void { this.encounters?.dispose(); this.encounters = null; this.encounterSession = null; this.game = null; }

  private sync(): void {
    const s = this.ui.state.snapshot; const session = this.ui.session;
    if(s.screen==='RESULTS'&&session)this.renderResults(session.id);
    if(s.screen==='TRAINING_COMPLETE'&&session){const training=this.store.get(session.id).training;this.ui.setTrainingCompletion({exampleCount:training?.responses.length??0,completed:!!training?.responses.length});}
    if(session?.id!==this.unavailableSession)this.unavailableSession=null;
    // dev builds can reach the main game through the ?devSkip shortcut without finished training
    const inMainGame = s.screen === 'MAIN_GAME' && !!session && (session.trainingComplete || import.meta.env.DEV);
    if (session?.id !== this.encounterSession || !this.game) { this.encounters?.dispose(); this.encounters = null; this.encounterSession = null; }
    if (inMainGame && this.game?.grid && session && !this.encounters && this.unavailableSession!==session.id) {
      try {
        const model=this.store.trainModel(session.id,this.catalog);
        this.encounters = new ItemEncounterSystem(this.game, this.catalog, this.assets, this.store, this.ui, session.id, model, this.truth);
        this.encounterSession = session.id;
        this.encounters.onAllMet = () => void this.finishGame(session.id);
      } catch(err) {
        console.error('[KNN] Training examples unavailable',err);this.unavailableSession=session.id;
        this.ui.notify('Munch needs your training examples before predicting. Please return to the Training Lab.','warning');
        this.ui.setEncounterPrompt({itemName:'Teach Munch first',text:'This save has no usable model. No labels or predictions have been invented.',actions:[{id:'train-again',label:'Return to Training Lab',key:'Space',tone:'primary'}]});
        this.ui.onEncounterAction=id=>{if(id==='train-again'){this.unavailableSession=null;void this.ui.returnToTraining();}};
      }
    }
    if (this.encounters) { this.encounters.reduceMotion = this.ui.preferences.reduceMotion; this.encounters.setActive(inMainGame); }
    if (inMainGame && this.encounters?.remaining) this.ui.updateHud({ objective: 'Find items for Munch', instruction: 'Walk up to a floating item and press Space. Munch will use your examples to decide.' });
  }

  private renderResults(sessionId:string) {
    const data=this.store.get(sessionId);const r=predictionResults(data.predictions??[],data.training?.responses.length??0);
    const view={score:r.correct,accuracy:r.accuracy,correctPredictions:r.correct,incorrectPredictions:r.incorrect,stars:(r.accuracy>=90?3:r.accuracy>=65?2:r.total?1:0) as 0|1|2|3,completed:!!data.gameplayCompletedAt};
    this.ui.setResults(view);renderLearningResults(this.ui.learningResultsStage,this.catalog,data.predictions??[],r.trainingExamples);
    return view;
  }
  private async finishGame(sessionId:string):Promise<void>{
    if(this.completing||this.ui.session?.id!==sessionId||this.ui.state.snapshot.screen!=='MAIN_GAME')return;
    this.completing=true;
    try{this.store.completeGameplay(sessionId);await this.ui.showGameResults(this.renderResults(sessionId));}
    catch(err){console.error(err);this.ui.notify('Results could not be saved. Please try opening results again.','warning');
      this.ui.setEncounterPrompt({itemName:'Round complete',text:'Your predictions are preserved.',actions:[{id:'results',label:'View results',key:'Space',tone:'primary'}]});
      this.ui.onEncounterAction=id=>{if(id==='results')void this.finishGame(sessionId);};
    }finally{this.completing=false;}
  }

  dispose(): void { this.detachGame(); this.training.dispose(); this.assets.dispose(); disposeFloatingShared(); }
}
