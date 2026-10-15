export const APP_STATES = ['MAIN_MENU', 'SESSION_SETUP', 'TUTORIAL', 'EXPLORATION', 'TRAINING', 'TRAINING_COMPLETE', 'MAIN_GAME', 'PAUSED', 'RESULTS', 'ASSESSMENT', 'STUDENT_DASHBOARD', 'SETTINGS'] as const;
export type AppState = typeof APP_STATES[number];
export type ScreenState = Exclude<AppState, 'PAUSED' | 'SETTINGS'>;
export type OverlayState = 'PAUSED' | 'SETTINGS' | 'TUTORIAL' | 'DIALOGUE';
export interface StateSnapshot { screen: ScreenState; overlays: readonly OverlayState[]; current: AppState | 'DIALOGUE'; gameplayEnabled: boolean }
const transitions: Record<ScreenState, readonly ScreenState[]> = {
  MAIN_MENU: ['SESSION_SETUP','TUTORIAL','STUDENT_DASHBOARD'], SESSION_SETUP: ['MAIN_MENU','TUTORIAL'],
  TUTORIAL: ['MAIN_MENU','SESSION_SETUP','EXPLORATION'], EXPLORATION: ['MAIN_MENU','TRAINING'],
  TRAINING: ['MAIN_MENU','EXPLORATION','TRAINING_COMPLETE'], TRAINING_COMPLETE: ['MAIN_MENU','EXPLORATION','MAIN_GAME'],
  MAIN_GAME: ['MAIN_MENU','RESULTS'], RESULTS: ['MAIN_MENU','MAIN_GAME','ASSESSMENT'],
  ASSESSMENT: ['MAIN_MENU','RESULTS','STUDENT_DASHBOARD'], STUDENT_DASHBOARD: ['MAIN_MENU','ASSESSMENT'],
};
export class StateManager {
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
    this.screen = next; this.overlays = []; this.emit();
  }
  open(overlay: OverlayState): void { if (this.overlays.includes(overlay)) return; this.overlays.push(overlay); this.emit(); }
  close(): void { this.overlays.pop(); this.emit(); }
  private emit(): void { for (const listener of this.listeners) listener(this.snapshot); }
}
