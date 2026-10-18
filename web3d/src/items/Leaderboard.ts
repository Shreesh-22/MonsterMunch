import { rng } from './TrainingSelection';

/**
 * "This Device's Leaderboard": results from this browser only. Stored under its own key, separate from the
 * session/identity store and the research journal. Since Oct 2026 entries show the player's entered name (this device
 * only — the global leaderboard keeps its own "First L." rule); sessions without a name fall back to a generated
 * pseudonym. Nothing here is ever sent anywhere.
 */
export const LEADERBOARD_KEY = 'mmc.leaderboard.v1';
export const LEADERBOARD_SHOWN = 10;
const MAX_STORED = 200;

export interface LeaderboardEntry {
  /** Unique per finished challenge (session + round), so a refresh can never add it twice. */
  entryId: string;
  /** The name shown on this device's board: the entered first + last name, or a generated pseudonym. */
  pseudonym: string;
  score: number;
  correct: number;
  completed: number;
  finishedAt: string;
  /** Insertion counter: stable final tie-break (earlier result ranks first). */
  seq: number;
}
interface LeaderboardFile { version: 1; nextSeq: number; entries: LeaderboardEntry[]; pseudonyms: Record<string, string> }

const ADJECTIVES = ['Brave', 'Clever', 'Cosmic', 'Curious', 'Daring', 'Electric', 'Friendly', 'Golden', 'Happy', 'Jolly', 'Lucky', 'Mighty', 'Nimble', 'Quick', 'Rocket', 'Sunny', 'Swift', 'Turbo', 'Witty', 'Zippy'];
const ANIMALS = ['Axolotl', 'Badger', 'Beaver', 'Comet', 'Dolphin', 'Falcon', 'Fox', 'Gecko', 'Koala', 'Lemur', 'Lynx', 'Narwhal', 'Otter', 'Owl', 'Panda', 'Penguin', 'Puffin', 'Raccoon', 'Tiger', 'Yak'];
/** Deterministic, name-free pseudonym from the random session id, e.g. "Swift Otter 42". */
export function pseudonymFor(sessionId: string): string {
  const r = rng(`pseudonym:${sessionId}`);
  return `${ADJECTIVES[Math.floor(r() * ADJECTIVES.length)]} ${ANIMALS[Math.floor(r() * ANIMALS.length)]} ${10 + Math.floor(r() * 90)}`;
}
/** The entered name as typed (NFC, outer spaces trimmed, inner runs of spaces collapsed); null when empty. */
export function cleanDisplayName(name: string | null | undefined): string | null {
  const n = (name ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').slice(0, 64); return n || null;
}
export const entryIdFor = (sessionId: string, round: number) => `${sessionId}#${round}`;

/** Highest score, then most correct, then most completed, then earliest result (stable and deterministic). */
export function compareEntries(a: LeaderboardEntry, b: LeaderboardEntry): number {
  return b.score - a.score || b.correct - a.correct || b.completed - a.completed || a.seq - b.seq || (a.entryId < b.entryId ? -1 : a.entryId > b.entryId ? 1 : 0);
}

export class LocalLeaderboard {
  /** Set when storage could not be read or written; the game keeps working and shows a notice. */
  lastError: string | null = null;
  private memory: LeaderboardFile | null = null;
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = (() => { try { return localStorage; } catch { return null; } })()) {}

  private read(): LeaderboardFile {
    const empty: LeaderboardFile = { version: 1, nextSeq: 0, entries: [], pseudonyms: {} };
    try {
      const raw = this.storage?.getItem(LEADERBOARD_KEY);
      if (!raw) return this.memory ?? empty;
      const d = JSON.parse(raw) as LeaderboardFile;
      if (d?.version === 1 && Array.isArray(d.entries)) return { ...empty, ...d, pseudonyms: d.pseudonyms ?? {}, entries: d.entries.filter(valid) };
      this.lastError = 'The saved leaderboard could not be read.'; return this.memory ?? empty;
    } catch { this.lastError = 'The saved leaderboard could not be read.'; return this.memory ?? empty; }
  }
  private write(f: LeaderboardFile): boolean {
    this.memory = f;
    try { if (!this.storage) throw new Error('no storage'); this.storage.setItem(LEADERBOARD_KEY, JSON.stringify(f)); this.lastError = null; return true; }
    catch { this.lastError = 'Results could not be saved on this device (storage is full or blocked).'; return false; }
  }

  pseudonym(sessionId: string, displayName?: string | null): string { const n = cleanDisplayName(displayName); return n ?? this.read().pseudonyms[sessionId] ?? pseudonymFor(sessionId); }

  /** Add a finished challenge once. Calling again with the same entryId returns the existing entry unchanged. */
  submit(sessionId: string, round: number, result: { score: number; correct: number; completed: number; finishedAt?: string }, displayName?: string | null): LeaderboardEntry {
    const f = this.read(); const entryId = entryIdFor(sessionId, round);
    const existing = f.entries.find((e) => e.entryId === entryId); if (existing) return existing;
    // the entered name when there is one (exact spelling/capitals, whitespace tidied); else the session's pseudonym
    const pseudonym = cleanDisplayName(displayName) ?? f.pseudonyms[sessionId] ?? pseudonymFor(sessionId);
    const entry: LeaderboardEntry = { entryId, pseudonym, score: Math.trunc(result.score), correct: Math.trunc(result.correct), completed: Math.trunc(result.completed), finishedAt: result.finishedAt ?? new Date().toISOString(), seq: f.nextSeq };
    f.pseudonyms[sessionId] = pseudonym; f.nextSeq++; f.entries.push(entry);
    if (f.entries.length > MAX_STORED) f.entries = [...f.entries].sort(compareEntries).slice(0, MAX_STORED);
    this.write(f); return entry;
  }
  has(sessionId: string, round: number): boolean { return this.read().entries.some((e) => e.entryId === entryIdFor(sessionId, round)); }
  ranked(): (LeaderboardEntry & { rank: number })[] { return [...this.read().entries].sort(compareEntries).map((e, i) => ({ ...e, rank: i + 1 })); }
  /** Top entries plus (if it fell outside) the current player's entry. */
  view(highlightId?: string, top = LEADERBOARD_SHOWN): { rows: (LeaderboardEntry & { rank: number; you: boolean })[]; total: number } {
    const all = this.ranked().map((e) => ({ ...e, you: e.entryId === highlightId }));
    const rows = all.slice(0, top); const mine = all.find((e) => e.you);
    if (mine && mine.rank > top) rows.push(mine);
    return { rows, total: all.length };
  }
}
function valid(e: LeaderboardEntry): boolean {
  return !!e && typeof e.entryId === 'string' && typeof e.pseudonym === 'string' && Number.isFinite(e.score) && Number.isFinite(e.correct) && Number.isFinite(e.completed) && Number.isFinite(e.seq);
}
