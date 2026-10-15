import { devFlag } from '../core/devFlags';
export const APP_STATES = ['MAIN_MENU', 'LEADERBOARD', 'TUTORIAL', 'EXPLORATION', 'TRAINING', 'TRAINING_COMPLETE', 'MAIN_GAME', 'PAUSED', 'RESULTS', 'ASSESSMENT', 'STUDENT_DASHBOARD', 'SETTINGS', 'MAP'] as const;
export type AppState = typeof APP_STATES[number];
export type ScreenState = Exclude<AppState, 'PAUSED' | 'SETTINGS' | 'MAP'>;
export type OverlayState = 'PAUSED' | 'SETTINGS' | 'TUTORIAL' | 'DIALOGUE' | 'MAP';
export interface StateSnapshot { screen: ScreenState; overlays: readonly OverlayState[]; current: AppState | 'DIALOGUE'; gameplayEnabled: boolean }
const transitions: Record<ScreenState, readonly ScreenState[]> = {
 MAIN_MENU:['TUTORIAL','LEADERBOARD','STUDENT_DASHBOARD'], LEADERBOARD:['MAIN_MENU'],
 TUTORIAL:['MAIN_MENU','TRAINING'], TRAINING:['MAIN_MENU','TRAINING_COMPLETE'],
 TRAINING_COMPLETE:['MAIN_MENU','MAIN_GAME','TRAINING'], MAIN_GAME:['MAIN_MENU','RESULTS','EXPLORATION','TRAINING'],
 EXPLORATION:['MAIN_MENU','MAIN_GAME'], RESULTS:['MAIN_MENU','MAIN_GAME','ASSESSMENT'],
 ASSESSMENT:['MAIN_MENU','RESULTS','STUDENT_DASHBOARD'], STUDENT_DASHBOARD:['MAIN_MENU','ASSESSMENT'],
};
export class StateManager {
  readonly developmentSkip?:()=>void;
  private developmentAccess=false;
  constructor(){
    if(import.meta.env.DEV&&devFlag('devSkip'))this.developmentSkip=()=>{
      if(this.screen!=='TRAINING'||this.overlays.length||!this.tutorialComplete)return;
      this.developmentAccess=true;this.screen='MAIN_GAME';this.emit();
    };
  }
  private tutorialComplete=false;
  private trainingComplete=false;
  setProgress(tutorial:boolean,training:boolean):void{if(training&&!tutorial)throw new Error('Tutorial required.');this.tutorialComplete=tutorial;this.trainingComplete=training;}
  resume(next:ScreenState):void{if(this.screen!=='MAIN_MENU')throw new Error('Resume starts at menu.');this.developmentAccess=false;this.guard(next);this.screen=next;this.overlays=[];this.emit();}
  private guard(next:ScreenState):void{if(['TRAINING','EXPLORATION'].includes(next)&&!this.tutorialComplete)throw new Error('Tutorial required.');if(!(import.meta.env.DEV&&this.developmentAccess&&['MAIN_GAME','EXPLORATION'].includes(next))&&['TRAINING_COMPLETE','MAIN_GAME','EXPLORATION','RESULTS'].includes(next)&&(!this.tutorialComplete||!this.trainingComplete))throw new Error('Real training completion required.');}
  private screen: ScreenState = 'MAIN_MENU';
  private overlays: OverlayState[] = [];
  private listeners = new Set<(state: StateSnapshot) => void>();
  get snapshot(): StateSnapshot {
    return { screen: this.screen, overlays: [...this.overlays], current: this.overlays[this.overlays.length - 1] ?? this.screen,
      gameplayEnabled: this.overlays.length === 0 && ['EXPLORATION','MAIN_GAME'].includes(this.screen) };
  }
  subscribe(listener: (state: StateSnapshot) => void): () => void { this.listeners.add(listener); listener(this.snapshot); return () => this.listeners.delete(listener); }
  navigate(next: ScreenState): void {
    if (next !== this.screen && next !== 'MAIN_MENU' && !transitions[this.screen].includes(next)) throw new Error(`Invalid transition: ${this.screen} → ${next}`);
    if(next==='MAIN_MENU')this.developmentAccess=false;
    this.guard(next);
    this.screen = next; this.overlays = []; this.emit();
  }
  open(overlay: OverlayState): void { if (this.overlays.includes(overlay)) return; this.overlays.push(overlay); this.emit(); }
  close(): void { this.overlays.pop(); this.emit(); }
  private emit(): void { for (const listener of this.listeners) listener(this.snapshot); }
}
