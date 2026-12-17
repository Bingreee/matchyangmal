import { dailyStreak } from './storage';

/** 공유 문구: 결과를 이모지로 보여 줘서 스포일러 없이 자랑할 수 있게 */
export function buildShareText(opts: { date: string; score: number; ships: number; history: number[]; url: string }): string {
  const [, m, d] = opts.date.split('-').map(Number);
  // 10수마다 한 칸: 그 구간에 보낸 상자 수로 색을 정합니다
  const marks: string[] = [];
  for (let i = 0; i < opts.history.length; i += 10) {
    const n = opts.history.slice(i, i + 10).reduce((a, b) => a + b, 0);
    marks.push(n === 0 ? '⬜' : n <= 2 ? '🟨' : n <= 4 ? '🟧' : '🟥');
  }
  const lines = [
    `꽉꽉 택배 📦 오늘의 배송 ${m}/${d}`,
    `🚚 ${opts.ships}상자 · ${opts.score.toLocaleString('ko-KR')}점`,
    marks.slice(0, 20).join('') + (marks.length > 20 ? '…' : ''),
  ];
  const streak = dailyStreak();
  if (streak >= 2) lines.push(`🔥 ${streak}일 연속 배송`);
  lines.push(opts.url);
  return lines.join('\n');
}

export async function shareText(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (navigator.share) {
      await navigator.share({ text });
      return 'shared';
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'failed';
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
