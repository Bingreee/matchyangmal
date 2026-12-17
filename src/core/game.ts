import { CELLS, SIZE, SPECIAL_BOX_MIN, buildLayout, randomLayout, LAYOUTS, type Layout } from './layouts';
import { JUNK, randomPiece, type Piece } from './pieces';
import { dayRule, type DayRule } from './days';
import { Rng } from './rng';

export const HAND_SIZE = 3;
/** 상자를 이만큼 보내면 하루가 끝나고 새 창고(상자 배치)로 바뀝니다 */
export const SHIPS_PER_DAY = 8;

export interface ShippedBox {
  box: number;
  cells: number[];
  /** 상자에 담겨 있던 물건 종류 (칸 순서대로) */
  items: number[];
  points: number;
  special: boolean;
}

export interface MoveResult {
  placed: number[];
  placePoints: number;
  shipped: ShippedBox[];
  /** 한 번에 보낸 상자 수 */
  multi: number;
  /** 연속으로 상자를 보낸 횟수 (1부터) */
  streak: number;
  clearBonus: number;
  total: number;
  /** 새 창고로 바뀌었는지 */
  newDay: boolean;
  handRefilled: boolean;
  gameOver: boolean;
  /** 끝난 이유 */
  overReason: 'full' | 'deadline' | null;
  /** 이번 수 전 오늘 보낸 상자 수 (진행 칸 표시용) */
  shippedTodayBefore: number;
  /** 하루를 끝냈을 때 남은 수 보너스 */
  movesBonus: number;
  /** 새로 떨어진 반품 칸 */
  junk: number[];
  /** 새 날 시작 때 남은 물건만으로 꽉 차서 바로 배송된 상자 (새 날의 첫 상자들) */
  autoShipped: ShippedBox[];
}

export interface GameOptions {
  seed: number;
  /** 첫 창고 배치 고정 (테스트용) */
  layoutIndex?: number;
  assist?: number;
}

export class Game {
  readonly rng: Rng;
  /** 칸마다 물건 종류 (-1이면 빈 칸) */
  board = new Int8Array(CELLS).fill(-1);
  layout: Layout;
  hand: (Piece | null)[] = [];
  score = 0;
  shippedCount = 0;
  moves = 0;
  streak = 0;
  day = 1;
  over = false;
  /** 공유용 기록: 판마다 그 수에 보낸 상자 수 */
  history: number[] = [];
  /** 도움 강도 0~1 (밸런스 조정용) */
  assist = 0.35;
  rule: DayRule = dayRule(1);
  movesLeft = this.rule.moves;
  shippedToday = 0;
  movesToday = 0;
  overReason: 'full' | 'deadline' | null = null;

  constructor(opts: GameOptions) {
    this.rng = new Rng(opts.seed);
    if (opts.assist !== undefined) this.assist = opts.assist;
    this.layout =
      opts.layoutIndex !== undefined ? buildLayout(LAYOUTS[opts.layoutIndex], 0) : randomLayout(this.rng);
    this.refillHand();
  }

  static cellIndex(r: number, c: number): number {
    return r * SIZE + c;
  }

  canPlace(p: Piece, r: number, c: number): boolean {
    if (r < 0 || c < 0 || r + p.h > SIZE || c + p.w > SIZE) return false;
    for (const [dr, dc] of p.cells) {
      if (this.board[(r + dr) * SIZE + (c + dc)] !== -1) return false;
    }
    return true;
  }

  fitsAnywhere(p: Piece): boolean {
    for (let r = 0; r + p.h <= SIZE; r++) for (let c = 0; c + p.w <= SIZE; c++) if (this.canPlace(p, r, c)) return true;
    return false;
  }

  anyMove(): boolean {
    return this.hand.some((p) => p && this.fitsAnywhere(p));
  }

  /** 이 조각으로 상자를 바로 채울 수 있는 자리가 있는지 */
  canShipWith(p: Piece): boolean {
    for (let r = 0; r + p.h <= SIZE; r++)
      for (let c = 0; c + p.w <= SIZE; c++) if (this.previewShips(p, r, c).length > 0) return true;
    return false;
  }

  /**
   * 새 물건 3개를 뽑습니다.
   * - 각 물건은 지금 판에 놓을 수 있는 것으로 (억울한 게임오버 방지)
   * - 판이 찰수록 '상자를 바로 채울 수 있는 물건'을 줄 확률을 올립니다 (도와주는 손길)
   */
  private refillHand(): void {
    const fill = this.fillRatio();
    // 첫날은 넉넉히 도와주고, 이후로는 실력 싸움
    const dayHelp = this.day === 1 ? 2 : this.day === 2 ? 1.4 : 1;
    const helpChance = Math.min(0.9, this.assist * dayHelp * Math.min(0.85, 0.2 + fill * 1.0));
    const hand: Piece[] = [];
    for (let slot = 0; slot < HAND_SIZE; slot++) {
      let chosen: Piece | null = null;
      let fallback: Piece | null = null;
      const wantHelp = this.rng.next() < helpChance;
      for (let attempt = 0; attempt < 24; attempt++) {
        const p = randomPiece(this.rng, this.rule.bigItems);
        if (!this.fitsAnywhere(p)) continue;
        if (!fallback) fallback = p;
        if (!wantHelp || this.canShipWith(p)) {
          chosen = p;
          break;
        }
      }
      hand.push(chosen ?? fallback ?? randomPiece(this.rng, this.rule.bigItems));
    }
    this.hand = hand;
  }

  fillRatio(): number {
    let n = 0;
    for (let i = 0; i < CELLS; i++) if (this.board[i] !== -1) n++;
    return n / CELLS;
  }

  boxFillCount(box: number): number {
    return this.layout.boxes[box].reduce((a, i) => a + (this.board[i] !== -1 ? 1 : 0), 0);
  }

  /** 조각을 놓았을 때 꽉 차게 될 상자 목록 (미리보기용) */
  previewShips(p: Piece, r: number, c: number): number[] {
    if (!this.canPlace(p, r, c)) return [];
    const placed = new Set(p.cells.map(([dr, dc]) => (r + dr) * SIZE + (c + dc)));
    const out: number[] = [];
    this.layout.boxes.forEach((cells, b) => {
      if (cells.every((i) => this.board[i] !== -1 || placed.has(i))) out.push(b);
    });
    return out;
  }

  place(handIdx: number, r: number, c: number): MoveResult | null {
    const p = this.hand[handIdx];
    if (this.over || !p || !this.canPlace(p, r, c)) return null;
    const placed: number[] = [];
    for (const [dr, dc] of p.cells) {
      const i = (r + dr) * SIZE + (c + dc);
      this.board[i] = p.item;
      placed.push(i);
    }
    this.hand[handIdx] = null;
    this.moves++;
    const placePoints = p.cells.length;

    const shipped = this.shipFullBoxes();

    const multi = shipped.length;
    if (multi > 0) this.streak++;
    else this.streak = 0;
    let shipPoints = 0;
    for (const s of shipped) shipPoints += s.points;
    // 한 번에 여러 상자: 상자 수만큼 곱, 연속 배송: 회당 +20%
    shipPoints = Math.round(shipPoints * multi * (1 + 0.2 * Math.max(0, this.streak - 1)));
    for (const s of shipped) s.points = Math.round((s.points * shipPoints) / Math.max(1, shipped.reduce((a, x) => a + x.points, 0)));

    let clearBonus = 0;
    if (multi > 0 && this.board.every((v) => v === -1)) clearBonus = 300;

    const total = placePoints + shipPoints + clearBonus;
    this.score += total;
    this.history.push(multi);

    const shippedTodayBefore = this.shippedToday;
    this.shippedCount += multi;
    this.shippedToday += multi;
    this.movesToday++;
    this.movesLeft--;

    let newDay = false;
    let movesBonus = 0;
    let autoShipped: ShippedBox[] = [];
    const junk: number[] = [];
    if (this.shippedToday >= SHIPS_PER_DAY) {
      // 하루 마감 성공: 남은 수만큼 보너스, 새 창고와 새 규칙
      movesBonus = Math.max(0, this.movesLeft) * 15;
      this.score += movesBonus;
      this.day++;
      this.shippedToday -= SHIPS_PER_DAY;
      this.rule = dayRule(this.day);
      this.movesLeft = this.rule.moves;
      this.movesToday = 0;
      this.layout = randomLayout(this.rng, this.layout.name);
      newDay = true;
      // 새 창고 배치에서 남은 물건만으로 이미 꽉 찬 상자는 바로 배송합니다
      autoShipped = this.shipFullBoxes();
      for (const a of autoShipped) this.score += a.points;
      this.shippedCount += autoShipped.length;
      this.shippedToday += autoShipped.length;
      junk.push(...this.dropJunk(this.rule.junkAtStart));
    } else if (this.rule.junkEvery > 0 && this.movesToday % this.rule.junkEvery === 0) {
      junk.push(...this.dropJunk(1));
    }

    let handRefilled = false;
    if (this.hand.every((h) => h === null)) {
      this.refillHand();
      handRefilled = true;
    }
    if (this.movesLeft <= 0 && !newDay) this.overReason = 'deadline';
    else if (!this.anyMove()) this.overReason = 'full';
    this.over = this.overReason !== null;
    return {
      placed,
      placePoints,
      shipped,
      multi,
      streak: this.streak,
      clearBonus,
      total: total + movesBonus,
      newDay,
      handRefilled,
      gameOver: this.over,
      overReason: this.overReason,
      shippedTodayBefore,
      movesBonus,
      junk,
      autoShipped,
    };
  }

  /** 꽉 찬 상자를 모두 찾아 비우고 목록을 돌려줍니다 */
  private shipFullBoxes(): ShippedBox[] {
    const shipped: ShippedBox[] = [];
    this.layout.boxes.forEach((cells, b) => {
      if (cells.every((i) => this.board[i] !== -1)) {
        const special = cells.length >= SPECIAL_BOX_MIN;
        shipped.push({
          box: b,
          cells,
          items: cells.map((i) => this.board[i]),
          points: cells.length * 10 * (special ? 2 : 1),
          special,
        });
      }
    });
    for (const s of shipped) for (const i of s.cells) this.board[i] = -1;
    return shipped;
  }

  /** 반품을 빈 칸에 떨어뜨립니다. 상자를 저절로 꽉 채우는 자리는 피합니다. */
  private dropJunk(n: number): number[] {
    const out: number[] = [];
    for (let k = 0; k < n; k++) {
      const empty: number[] = [];
      for (let i = 0; i < CELLS; i++) {
        if (this.board[i] !== -1) continue;
        const box = this.layout.boxes[this.layout.boxOf[i]];
        const filled = box.filter((j) => this.board[j] !== -1).length;
        if (filled + 1 < box.length) empty.push(i);
      }
      if (!empty.length) break;
      const i = empty[this.rng.int(empty.length)];
      this.board[i] = JUNK;
      out.push(i);
    }
    return out;
  }
}
