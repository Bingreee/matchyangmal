/** 기기에 저장하는 기록 (서버 없이) */
const KEY = 'kk.save.v1';

export interface DailyRecord {
  score: number;
  ships: number;
  best: number;
  plays: number;
}

export interface SaveData {
  best: number;
  games: number;
  tutorialDone: boolean;
  daily: Record<string, DailyRecord>;
}

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { best: 0, games: 0, tutorialDone: false, daily: {}, ...JSON.parse(raw) };
  } catch {
    /* 무시 */
  }
  return { best: 0, games: 0, tutorialDone: false, daily: {} };
}

export const save: SaveData = load();

export function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* 저장 공간 없음 */
  }
}

/** 오늘 날짜 (기기 시간대 기준) YYYY-MM-DD */
export function todayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 오늘까지 연속으로 '오늘의 배송'을 한 날 수 */
export function dailyStreak(): number {
  let n = 0;
  const d = new Date();
  for (;;) {
    if (!save.daily[todayKey(d)]) break;
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
