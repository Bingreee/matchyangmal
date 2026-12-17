/**
 * 자동 플레이 봇으로 난이도를 측정합니다.
 *   npm run sim -- [판 수]
 * random: 아무 데나 놓는 봇 (초보 하한선), greedy: 한 수 앞을 보는 봇 (숙련자 근사)
 */
import { Game } from '../src/core/game';
import { CELLS, SIZE } from '../src/core/layouts';

const ASSIST = Number(process.argv[3] ?? 0.35);

type Bot = (g: Game) => [number, number, number] | null;

function allMoves(g: Game): [number, number, number][] {
  const out: [number, number, number][] = [];
  g.hand.forEach((p, h) => {
    if (!p) return;
    for (let r = 0; r + p.h <= SIZE; r++) for (let c = 0; c + p.w <= SIZE; c++) if (g.canPlace(p, r, c)) out.push([h, r, c]);
  });
  return out;
}

const randomBot: Bot = (g) => {
  const m = allMoves(g);
  return m.length ? m[g.rng.int(m.length)] : null;
};

function evalBoard(g: Game): number {
  // 상자별로 '거의 찬 상자'를 좋게, 고립된 빈 칸을 나쁘게 평가
  let s = 0;
  g.layout.boxes.forEach((cells, b) => {
    const f = g.boxFillCount(b);
    s += (f / cells.length) ** 2 * 4;
  });
  for (let i = 0; i < CELLS; i++) {
    if (g.board[i] !== -1) continue;
    const r = Math.floor(i / SIZE), c = i % SIZE;
    let openN = 0;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE && g.board[rr * SIZE + cc] === -1) openN++;
    }
    if (openN === 0) s -= 3;
    else if (openN === 1) s -= 0.6;
  }
  return s;
}

function clone(g: Game): Game {
  const n = Object.create(Game.prototype) as Game;
  Object.assign(n, g);
  n.board = g.board.slice();
  n.hand = g.hand.slice();
  n.history = [];
  (n as unknown as { rng: unknown }).rng = Object.assign(Object.create(Object.getPrototypeOf(g.rng)), g.rng);
  return n;
}

const greedyBot: Bot = (g) => {
  let best: [number, number, number] | null = null;
  let bestV = -Infinity;
  for (const m of allMoves(g)) {
    const n = clone(g);
    const res = n.place(m[0], m[1], m[2])!;
    let v = res.total * 0.05 + evalBoard(n);
    if (res.gameOver) v -= 1000;
    if (v > bestV) {
      bestV = v;
      best = m;
    }
  }
  return best;
};

function run(bot: Bot, seed: number, cap = 1500, assist = ASSIST) {
  const g = new Game({ seed, assist });
  while (!g.over && g.moves < cap) {
    const m = bot(g);
    if (!m) break;
    g.place(m[0], m[1], m[2]);
  }
  return { moves: g.moves, score: g.score, ships: g.shippedCount, days: g.day, capped: g.moves >= cap, reason: g.overReason };
}

function stats(name: string, rs: ReturnType<typeof run>[]) {
  const med = (k: 'moves' | 'score' | 'ships' | 'days') => {
    const a = rs.map((r) => r[k]).sort((x, y) => x - y);
    return `${k} p10=${a[Math.floor(a.length * 0.1)]} med=${a[Math.floor(a.length / 2)]} p90=${a[Math.floor(a.length * 0.9)]}`;
  };
  const dl = rs.filter((r) => r.reason === 'deadline').length;
  const hist: Record<number, number> = {};
  for (const r of rs) hist[r.days] = (hist[r.days] ?? 0) + 1;
  console.log(`${name.padEnd(7)} ${med('days')} | ${med('moves')} | 마감실패 ${dl}/${rs.length} | 도달일 ${JSON.stringify(hist)}`);
}

const N = Number(process.argv[2] ?? 60);
console.log(`assist=${ASSIST}`);
stats('random', Array.from({ length: N }, (_, i) => run(randomBot, 1000 + i)));
stats('greedy', Array.from({ length: Math.ceil(N / 3) }, (_, i) => run(greedyBot, 1000 + i)));
