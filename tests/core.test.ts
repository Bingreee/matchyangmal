import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import { CELLS, LAYOUTS, SIZE, buildLayout } from '../src/core/layouts';
import { PIECES } from '../src/core/pieces';

function connected(cells: number[]): boolean {
  const set = new Set(cells);
  const seen = new Set([cells[0]]);
  const stack = [cells[0]];
  while (stack.length) {
    const i = stack.pop()!;
    const r = Math.floor(i / SIZE), c = i % SIZE;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr, cc = c + dc;
      const j = rr * SIZE + cc;
      if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE && set.has(j) && !seen.has(j)) {
        seen.add(j);
        stack.push(j);
      }
    }
  }
  return seen.size === cells.length;
}

describe('창고 배치', () => {
  for (const def of LAYOUTS) {
    for (let t = 0; t < 8; t++) {
      it(`${def.name} #${t}: 모든 칸을 덮고 상자는 이어져 있다`, () => {
        const l = buildLayout(def, t);
        expect(l.boxes.flat().length).toBe(CELLS);
        for (const b of l.boxes) {
          expect(b.length).toBeGreaterThanOrEqual(4);
          expect(b.length).toBeLessThanOrEqual(11);
          expect(connected(b)).toBe(true);
        }
      });
    }
  }
});

describe('물건', () => {
  it('회전 형태가 중복 없이 정규화되어 있다', () => {
    const sigs = PIECES.map((p) => JSON.stringify(p.piece.cells));
    expect(new Set(sigs).size).toBe(sigs.length);
    for (const { piece } of PIECES) {
      expect(Math.min(...piece.cells.map((c) => c[0]))).toBe(0);
      expect(Math.min(...piece.cells.map((c) => c[1]))).toBe(0);
    }
  });
});

describe('게임 진행', () => {
  it('같은 시드면 같은 손패가 나온다', () => {
    const a = new Game({ seed: 42 });
    const b = new Game({ seed: 42 });
    expect(a.hand.map((p) => p?.key)).toEqual(b.hand.map((p) => p?.key));
    expect(a.layout.name).toBe(b.layout.name);
  });

  it('상자가 꽉 차면 배송되어 비워지고 점수가 오른다', () => {
    const g = new Game({ seed: 1, layoutIndex: 0 }); // 반듯한 상자: A = 왼쪽 위 2x4
    const box = g.layout.boxOf[0];
    const cells = g.layout.boxes[box];
    // 한 칸만 남기고 직접 채운다
    for (const i of cells.slice(1)) g.board[i] = 0;
    const dot = PIECES.find((p) => p.piece.key === 'dot')!.piece;
    g.hand[0] = dot;
    const res = g.place(0, 0, 0)!;
    expect(res.multi).toBe(1);
    expect(res.shipped[0].cells.length).toBe(8);
    for (const i of cells) expect(g.board[i]).toBe(-1);
    expect(g.score).toBe(1 + 80 + 300); // 배치 1 + 상자 8칸×10 + 판 비움 보너스
  });

  it('놓을 수 없는 자리는 거부한다', () => {
    const g = new Game({ seed: 3 });
    const p = g.hand[0]!;
    expect(g.place(0, SIZE, SIZE)).toBeNull();
    expect(g.place(0, 0, 0)).not.toBeNull();
    expect(g.hand[0]).toBeNull();
    expect(g.canPlace(p, 0, 0)).toBe(false);
  });

  it('손패를 다 쓰면 새 물건 3개를 받는다', () => {
    const g = new Game({ seed: 5 });
    let refilled = false;
    for (let k = 0; k < 3 && !g.over; k++) {
      const h = g.hand.findIndex((p) => p && g.fitsAnywhere(p));
      const p = g.hand[h]!;
      outer: for (let r = 0; r < SIZE; r++)
        for (let c = 0; c < SIZE; c++)
          if (g.canPlace(p, r, c)) {
            refilled = g.place(h, r, c)!.handRefilled || refilled;
            break outer;
          }
    }
    expect(refilled).toBe(true);
    expect(g.hand.filter(Boolean).length).toBe(3);
  });
});

describe('하루 마감', () => {
  it('남은 수를 다 쓰고 상자 8개를 못 보내면 마감 실패로 끝난다', () => {
    const g = new Game({ seed: 9 });
    g.movesLeft = 1;
    const h = g.hand.findIndex((p) => p && g.fitsAnywhere(p));
    const p = g.hand[h]!;
    let res = null;
    for (let r = 0; r < SIZE && !res; r++) for (let c = 0; c < SIZE && !res; c++) if (g.canPlace(p, r, c)) res = g.place(h, r, c);
    expect(res!.gameOver).toBe(true);
    expect(res!.overReason).toBe('deadline');
  });

  it('하루를 끝내면 남은 수 보너스를 받고 다음 날 규칙(반품)이 적용된다', () => {
    const g = new Game({ seed: 1, layoutIndex: 0 });
    g.shippedToday = 7;
    g.movesLeft = 10;
    const cells = g.layout.boxes[g.layout.boxOf[0]];
    for (const i of cells.slice(1)) g.board[i] = 0;
    g.hand[0] = PIECES.find((p) => p.piece.key === 'dot')!.piece;
    const res = g.place(0, 0, 0)!;
    expect(res.newDay).toBe(true);
    expect(g.day).toBe(2);
    expect(res.movesBonus).toBe(9 * 15);
    expect(g.movesLeft).toBe(g.rule.moves);
    expect(res.junk.length).toBe(g.rule.junkAtStart);
    // 반품이 상자를 저절로 채우지는 않는다
    for (const b of g.layout.boxes) expect(b.every((i) => g.board[i] !== -1)).toBe(false);
  });
});

describe('새 날 창고 바뀜', () => {
  it('새 배치에서 남은 물건만으로 꽉 찬 상자는 바로 배송된다', () => {
    let checked = 0;
    for (let seed = 0; seed < 200 && checked < 20; seed++) {
      const g = new Game({ seed });
      while (!g.over && g.moves < 300) {
        const h = g.hand.findIndex((p) => p && g.fitsAnywhere(p));
        if (h < 0) break;
        const p = g.hand[h]!;
        let res = null;
        for (let r = 0; r < SIZE && !res; r++) for (let c = 0; c < SIZE && !res; c++) if (g.canPlace(p, r, c)) res = g.place(h, r, c);
        if (res?.newDay) {
          checked++;
          for (const b of g.layout.boxes) expect(b.every((i) => g.board[i] !== -1)).toBe(false);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
