/** Shared data contracts. The game owns this data; UI components only render it. */

export type Label = 'food' | 'notFood';

export type ClueKey = 'smell' | 'texture' | 'firmness' | 'color' | 'shape';

/** Human-readable feature values for the current item, e.g. { smell: 'Sweet', firmness: 'Soft' }. */
export type ClueValues = Record<ClueKey, string>;

export interface LeaderboardEntry {
  /** Stable id from your local leaderboard store (used to highlight the current player). */
  id: string;
  pseudonym: string;
  score: number;
  correct: number;
  items: number;
  /** Rank computed by the game's leaderboard (used as-is when present). */
  rank?: number;
}

export interface KnnNeighbor {
  label: string;      // item name of the training example
  class: Label;       // its training label
  distance: number;   // distance reported by your KNN
}
