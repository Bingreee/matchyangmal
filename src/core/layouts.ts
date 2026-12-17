import type { Rng } from './rng';

export const SIZE = 8;
export const CELLS = SIZE * SIZE;

/** 판(창고 바닥)을 여러 개의 택배 상자로 나눈 모양. 글자가 같으면 같은 상자입니다. */
export interface LayoutDef {
  name: string;
  rows: string[];
}

export const LAYOUTS: LayoutDef[] = [
  {
    name: '반듯한 상자',
    rows: ['AAAABBBB', 'AAAABBBB', 'CCDDDEEE', 'CCDDDEEE', 'CCDDDEEE', 'FFFGGGHH', 'FFFGGGHH', 'FFFGGGHH'],
  },
  {
    name: 'ㄱ자 상자',
    rows: ['AAAACCCC', 'BBBACDDD', 'BBBACDDD', 'BBBACDDD', 'EEEFGHHH', 'EEEFGHHH', 'EEEFGHHH', 'FFFFGGGG'],
  },
  {
    name: '계단 상자',
    rows: ['AAAABBCC', 'AAABBCCD', 'AAEBCCDD', 'AEEFCDDG', 'EEFFHDGG', 'EFFHHGGI', 'FFHHGGII', 'FHHGGIII'],
  },
  {
    name: '하트 상자',
    rows: ['AAABBCCC', 'AAABBCCC', 'DDHBHEEE', 'DHHHHHEE', 'DDHHHFEE', 'GGGHFFFF', 'GGGIIJJJ', 'GGGIIJJJ'],
  },
  {
    name: '선물 세트',
    rows: ['AABBBBCC', 'AABBBBCC', 'AADDEECC', 'FFDDEEGG', 'FFHHIIGG', 'FFHHIIGG', 'JJJKKLLL', 'JJJKKLLL'],
  },
];

/** 하트 상자처럼 특별한 상자 (보너스 점수) */
export const SPECIAL_BOX_MIN = 11;

export interface Layout {
  name: string;
  /** 칸 → 상자 번호 */
  boxOf: Int8Array;
  /** 상자 번호 → 칸 목록 */
  boxes: number[][];
}

function transform(rows: string[], t: number): string[] {
  // t: 0..7 (회전 4 × 좌우반전 2)
  const n = rows.length;
  const get = (r: number, c: number) => rows[r][c];
  const out: string[] = [];
  for (let r = 0; r < n; r++) {
    let line = '';
    for (let c = 0; c < n; c++) {
      let rr = r;
      let cc = c;
      if (t & 4) cc = n - 1 - cc;
      for (let k = 0; k < (t & 3); k++) {
        const tmp = rr;
        rr = n - 1 - cc;
        cc = tmp;
      }
      line += get(rr, cc);
    }
    out.push(line);
  }
  return out;
}

export function buildLayout(def: LayoutDef, t = 0): Layout {
  const rows = transform(def.rows, t);
  const ids = new Map<string, number>();
  const boxOf = new Int8Array(CELLS);
  const boxes: number[][] = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const ch = rows[r][c];
      let id = ids.get(ch);
      if (id === undefined) {
        id = boxes.length;
        ids.set(ch, id);
        boxes.push([]);
      }
      boxOf[r * SIZE + c] = id;
      boxes[id].push(r * SIZE + c);
    }
  }
  return { name: def.name, boxOf, boxes };
}

export function randomLayout(rng: Rng, exclude?: string): Layout {
  const pool = LAYOUTS.filter((l) => l.name !== exclude);
  return buildLayout(rng.pick(pool), rng.int(8));
}
