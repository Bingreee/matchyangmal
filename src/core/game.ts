import { CELLS, SIZE, SPECIAL_BOX_MIN, buildLayout, randomLayout, LAYOUTS, type Layout } from './layouts';
import { randomPiece, type Piece } from './pieces';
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
  assist = 0.85;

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
    // 날이 지날수록 도움을 줄여 점점 어려워집니다
    const dayFactor = Math.max(0.35, 1 - 0.1 * (this.day - 1));
    const helpChance = this.assist * dayFactor * Math.min(0.85, 0.2 + fill * 1.0);
    const hand: Piece[] = [];
    for (let slot = 0; slot < HAND_SIZE; slot++) {
      let chosen: Piece | null = null;
      let fallback: Piece | null = null;
      const wantHelp = this.rng.next() < helpChance;
      for (let attempt = 0; attempt < 24; attempt++) {
        const p = randomPiece(this.rng);
        if (!this.fitsAnywhere(p)) continue;
        if (!fallback) fallback = p;
        if (!wantHelp || this.canShipWith(p)) {
          chosen = p;
          break;
        }
      }
      hand.push(chosen ?? fallback ?? randomPiece(this.rng));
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

    let newDay = false;
    const before = Math.floor(this.shippedCount / SHIPS_PER_DAY);
    this.shippedCount += multi;
    if (Math.floor(this.shippedCount / SHIPS_PER_DAY) > before) {
      this.day++;
      this.layout = randomLayout(this.rng, this.layout.name);
      newDay = true;
    }

    let handRefilled = false;
    if (this.hand.every((h) => h === null)) {
      this.refillHand();
      handRefilled = true;
    }
    this.over = !this.anyMove();
    return { placed, placePoints, shipped, multi, streak: this.streak, clearBonus, total, newDay, handRefilled, gameOver: this.over };
  }
}
