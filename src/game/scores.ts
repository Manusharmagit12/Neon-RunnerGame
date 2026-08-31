export type ScoreEntry = {
  name: string;
  score: number;
  coins: number;
  dist: number;
  date: number;
};

const KEY = "neonrush.scores.v1";
const NAME_KEY = "neonrush.name";
const MUTE_KEY = "neonrush.muted";
export const MAX_ENTRIES = 8;

function safeParse(raw: string | null): ScoreEntry[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter((d) => d && typeof d.score === "number")
      .map((d) => ({
        name: String(d.name ?? "YOU").slice(0, 10),
        score: Math.max(0, Math.floor(d.score)),
        coins: Math.max(0, Math.floor(d.coins ?? 0)),
        dist: Math.max(0, Math.floor(d.dist ?? 0)),
        date: Number(d.date ?? Date.now()),
      }));
  } catch {
    return [];
  }
}

export function loadScores(): ScoreEntry[] {
  try {
    return safeParse(localStorage.getItem(KEY)).sort((a, b) => b.score - a.score);
  } catch {
    return [];
  }
}

export function saveScore(entry: ScoreEntry): ScoreEntry[] {
  const list = loadScores();
  list.push(entry);
  list.sort((a, b) => b.score - a.score || b.dist - a.dist);
  const trimmed = list.slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    /* storage disabled */
  }
  return trimmed;
}

/** Rename a stored entry in place (used by the game-over name field). */
export function renameEntry(list: ScoreEntry[], date: number, name: string): ScoreEntry[] {
  const next = list.map((e) => (e.date === date ? { ...e, name: name.slice(0, 10) || "YOU" } : e));
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* noop */
  }
  return next;
}

export function clearScores(): ScoreEntry[] {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* noop */
  }
  return [];
}

export function isHighScore(score: number): boolean {
  if (score <= 0) return false;
  const list = loadScores();
  return list.length < MAX_ENTRIES || score > list[list.length - 1].score;
}

export function bestScore(): number {
  const list = loadScores();
  return list.length ? list[0].score : 0;
}

export function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveName(n: string) {
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {
    /* noop */
  }
}

export function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveMuted(m: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    /* noop */
  }
}
