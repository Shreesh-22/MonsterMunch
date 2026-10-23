export type { LocalSession as SessionContext } from './SessionRepository';
export type ClassificationChoice = 'food' | 'non-food';
export interface TrainingFeature { key: string; label: string; icon?: string; value: string }
export interface TrainingItem { id: string; displayName: string; imageUrl?: string; features?: readonly TrainingFeature[]; /** Real KNN size input, e.g. "8 × 9 × 8 cm" (width × height × depth). */ size?: string }
export interface TrainingProgress { completed: number; total: number; food: number; nonFood: number; /** Timed training: whole seconds left (null/undefined = untimed). */ timeLeft?: number | null }
export interface TrainingView { item: TrainingItem | null; progress: TrainingProgress | null; instruction?: string; loading?: boolean }
export interface ClassificationEvent { itemId: string; choice: ClassificationChoice }
export interface FeedbackEvent { correct: boolean; message: string }
export interface TrainingCompletion { exampleCount: number; completed: boolean }
export interface LeaderboardRow { rank: number; pseudonym: string; score: number; correct: number; completed: number; you: boolean }
export interface ResultsData { score: number; accuracy: number; correctPredictions: number; incorrectPredictions: number; stars: 0 | 1 | 2 | 3; completed: boolean;
  /** Why the challenge ended (undefined for older saves). */ endReason?: 'time' | 'all-items'; completedEncounters?: number; /** MM:SS left when every item was finished early. */ remainingTime?: string;
  leaderboard?: LeaderboardRow[]; pseudonym?: string; storageWarning?: string;
  /** Global leaderboard state when results are first shown (updated later through setGlobalBoard). */ global?: GlobalBoardView;
  /** Compact learning summary from the real prediction records (no invented explanations). */
  learning?: LearningSummaryData }
/** Global (cross-device) leaderboard as shown to the student. `mine` describes this round's upload. */
export interface GlobalBoardView {
  status: 'disabled' | 'loading' | 'ready' | 'error';
  rows: { rank: number; displayName: string; score: number; correct: number; items: number; you: boolean }[];
  mine?: { state: 'pending' | 'submitted' | 'rejected' | 'no-name'; score: number; displayName?: string; rank?:number };
  total?:number;hasMore?:boolean;onLoadMore?:()=>void;
}
export interface LearningSummaryData { k: number; tricky: { name: string; predicted: 'food' | 'non-food'; actual: 'food' | 'non-food'; neighbors: { name: string; label: 'food' | 'non-food'; distance: number }[] } | null }
export interface HudData { objective?: string; instruction?: string; remainingSeconds?: number; score?: number }
export interface DialogueData { speaker: string; text: string; onContinue?: () => void }
/** Main-game item encounter prompt (null hides it). Actions are buttons with a keyboard shortcut label. */
export interface EncounterPromptView { itemName: string; text: string; /** 'practice' = the tutorial's practice panel (placed bottom-left). */ variant?: 'practice'; /** Keep the actions (keyboard) but do not show the bottom panel: the thought bubble or the clue panel shows the same controls. */ hidden?: boolean; actions: readonly { id: string; label: string; key?: string; tone?: 'primary' | 'secondary'; /** Shown but not usable yet (e.g. the clue explanation's countdown). */ disabled?: boolean }[] }
