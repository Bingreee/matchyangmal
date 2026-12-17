import type { Rng } from './rng';

/** 물건(블록) 하나. cells는 [행, 열] 좌표 */
export interface Piece {
  key: string;
  cells: [number, number][];
  w: number;
  h: number;
  /** 물건 종류 (그림/색) */
  item: number;
}

export interface ItemKind {
  emoji: string;
  name: string;
  color: number;
}

/** 크기별로 다른 물건을 담습니다. 색은 따뜻한 파스텔 계열. */
export const ITEMS: ItemKind[] = [
  { emoji: '🍬', name: '사탕', color: 0xff8fab },
  { emoji: '📚', name: '책', color: 0x6fa8ff },
  { emoji: '🧸', name: '곰인형', color: 0xd4a373 },
  { emoji: '🪴', name: '화분', color: 0x7bc67e },
  { emoji: '👟', name: '운동화', color: 0xff9f43 },
  { emoji: '🎮', name: '게임기', color: 0xa78bfa },
  { emoji: '🍊', name: '귤', color: 0xffc857 },
  { emoji: '💻', name: '노트북', color: 0x5fd3d0 },
];

interface ShapeDef {
  key: string;
  rows: string[];
  weight: number;
  rotate: boolean;
}

const SHAPES: ShapeDef[] = [
  { key: 'dot', rows: ['X'], weight: 2, rotate: false },
  { key: 'i2', rows: ['XX'], weight: 4, rotate: true },
  { key: 'i3', rows: ['XXX'], weight: 4, rotate: true },
  { key: 'i4', rows: ['XXXX'], weight: 3, rotate: true },
  { key: 'i5', rows: ['XXXXX'], weight: 1, rotate: true },
  { key: 'o2', rows: ['XX', 'XX'], weight: 4, rotate: false },
  { key: 'o3', rows: ['XXX', 'XXX', 'XXX'], weight: 1, rotate: false },
  { key: 'r23', rows: ['XXX', 'XXX'], weight: 2, rotate: true },
  { key: 'v3', rows: ['XX', 'X.'], weight: 4, rotate: true },
  { key: 'l4', rows: ['X.', 'X.', 'XX'], weight: 3, rotate: true },
  { key: 'j4', rows: ['.X', '.X', 'XX'], weight: 3, rotate: true },
  { key: 't4', rows: ['XXX', '.X.'], weight: 3, rotate: true },
  { key: 's4', rows: ['.XX', 'XX.'], weight: 2, rotate: true },
  { key: 'z4', rows: ['XX.', '.XX'], weight: 2, rotate: true },
  { key: 'v5', rows: ['X..', 'X..', 'XXX'], weight: 1, rotate: true },
];

function parse(rows: string[]): [number, number][] {
  const out: [number, number][] = [];
  rows.forEach((line, r) => [...line].forEach((ch, c) => ch === 'X' && out.push([r, c])));
  return out;
}

function normalize(cells: [number, number][]): [number, number][] {
  const minR = Math.min(...cells.map((c) => c[0]));
  const minC = Math.min(...cells.map((c) => c[1]));
  return cells
    .map(([r, c]) => [r - minR, c - minC] as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function rotate(cells: [number, number][]): [number, number][] {
  return normalize(cells.map(([r, c]) => [c, -r] as [number, number]));
}

function itemFor(n: number, key: string): number {
  if (n === 1) return 0;
  if (n === 2) return 1;
  if (n === 3) return key === 'i3' ? 6 : 2;
  if (n === 4) return key.startsWith('i') ? 7 : key === 'o2' ? 3 : key.startsWith('t') ? 5 : 4;
  return n >= 9 ? 2 : 5;
}

/** 모든 회전 형태를 펼친 목록 + 가중치 */
export const PIECES: { piece: Piece; weight: number }[] = (() => {
  const out: { piece: Piece; weight: number }[] = [];
  for (const s of SHAPES) {
    const seen = new Set<string>();
    let cells = normalize(parse(s.rows));
    const variants: [number, number][][] = [];
    for (let k = 0; k < (s.rotate ? 4 : 1); k++) {
      const sig = JSON.stringify(cells);
      if (!seen.has(sig)) {
        seen.add(sig);
        variants.push(cells);
      }
      cells = rotate(cells);
    }
    for (const v of variants) {
      const piece: Piece = {
        key: s.key,
        cells: v,
        h: Math.max(...v.map((c) => c[0])) + 1,
        w: Math.max(...v.map((c) => c[1])) + 1,
        item: itemFor(v.length, s.key),
      };
      out.push({ piece, weight: s.weight / variants.length });
    }
  }
  return out;
})();

const TOTAL_WEIGHT = PIECES.reduce((a, p) => a + p.weight, 0);

export function randomPiece(rng: Rng): Piece {
  let x = rng.next() * TOTAL_WEIGHT;
  for (const p of PIECES) {
    x -= p.weight;
    if (x <= 0) return p.piece;
  }
  return PIECES[PIECES.length - 1].piece;
}
