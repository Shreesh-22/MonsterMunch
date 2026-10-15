export interface LocalSessionDraft { displayName: string; sessionCode: string }
/** In-memory prototype only; a future session adapter must verify codes on the server. */
export interface SessionContext extends LocalSessionDraft { mode: 'local-preview'; verified: false }
export type ClassificationChoice = 'food' | 'non-food';
export interface TrainingItem { id: string; displayName: string; imageUrl?: string }
export interface TrainingProgress { completed: number; total: number; food: number; nonFood: number }
export interface TrainingView { item: TrainingItem | null; progress: TrainingProgress | null; instruction?: string }
export interface ClassificationEvent { itemId: string; choice: ClassificationChoice }
export interface FeedbackEvent { correct: boolean; message: string }
export interface TrainingCompletion { exampleCount: number; completed: boolean }
export interface ResultsData { score: number; accuracy: number; correctPredictions: number; incorrectPredictions: number; stars: 0 | 1 | 2 | 3; completed: boolean }
export interface HudData { objective?: string; instruction?: string; remainingSeconds?: number; score?: number }
export interface DialogueData { speaker: string; text: string; onContinue?: () => void }
