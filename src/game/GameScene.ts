import { Container, Graphics, Sprite, Text, type FederatedPointerEvent, type Texture } from 'pixi.js';
import { Game, SHIPS_PER_DAY, type MoveResult, type ShippedBox } from '../core/game';
import { SIZE } from '../core/layouts';
import { ITEMS, JUNK, type Piece } from '../core/pieces';
import { hashSeed } from '../core/rng';
import { buzz, sfx } from './audio';
import { buildShareText, shareText } from './share';
import { persist, save, todayKey } from './storage';
import { heartIcon, homeIcon } from './textures';
import { img } from './images';
import { BOARD_X, BOARD_Y, C, CELL, DRAG_LIFT, H, TRAY_SCALE, TRAY_Y, W } from './theme';
import { Intro } from './intro';
import { ease, type Tweens } from './tween';
import { backdrop, button, label } from './ui';

export type Mode = 'endless' | 'daily';

export interface SceneHost {
  tweens: Tweens;
  itemTextures: Texture[];
  /** 루트 좌표계(720×1280)로 바꾼 포인터 위치 */
  toRoot(e: FederatedPointerEvent): { x: number; y: number };
  goTitle(): void;
  startGame(mode: Mode): void;
  stage: Container;
}

interface Drag {
  idx: number;
  view: Container;
  piece: Piece;
  r: number;
  c: number;
  valid: boolean;
}

const TRAY_X = [130, 360, 590];

export class GameScene extends Container {
  readonly game: Game;
  private board = new Container();
  private cellsG = new Graphics();
  private itemLayer = new Container();
  private ghostG = new Graphics();
  private borderG = new Graphics();
  private glowG = new Graphics();
  private fxLayer = new Container();
  private trayLayer = new Container();
  private dragLayer = new Container();
  private uiLayer = new Container();
  private sprites = new Map<number, Sprite>();
  private trayViews: (Container | null)[] = [null, null, null];
  private drag: Drag | null = null;
  private scoreText!: Text;
  private bestText!: Text;
  private dayText!: Text;
  private movesText!: Text;
  private movesBadge!: Container;
  private pips: Container[] = [];
  private shownScore = 0;
  private tutorial: Text | null = null;
  private pendingAnims = 0;
  private overShown = false;
  private readonly date = todayKey();
  private glowT = 0;
  private world = new Container();
  private flapLayer!: Container;
  private lidLayer = new Container();
  private intro!: Intro;
  private ready = false;
  /** 앱을 켜고 처음 시작할 때만 긴 연출을 보여 줍니다 */
  static firstIntro = true;
  /** 위쪽 진행 칸이 보여 주는 날 */
  private shownDay = 1;
  private parcels = 0;

  constructor(
    private host: SceneHost,
    readonly mode: Mode,
  ) {
    super();
    const seed = mode === 'daily' ? hashSeed('daily-' + this.date) : (Math.random() * 2 ** 32) >>> 0;
    this.game = new Game({ seed });
    this.build();
  }

  private get tw(): Tweens {
    return this.host.tweens;
  }

  // ───────────────────────── 화면 구성 ─────────────────────────

  private build(): void {
    this.addChild(backdrop(W, H));

    // 상단 HUD
    const home = button('', 84, 76, () => this.host.goTitle(), { color: 0xffffff, dark: 0xe5cfae, icon: homeIcon(40, C.ink) });
    home.position.set(70, 70);
    this.scoreText = label('0', 84, C.ink);
    this.scoreText.position.set(W / 2, 78);
    const bestLabel = this.mode === 'daily' ? `오늘의 배송 · ${this.date.slice(5).replace('-', '/')}` : '최고 ';
    this.bestText = label(this.mode === 'daily' ? bestLabel : `최고 ${save.best.toLocaleString('ko-KR')}`, 26, C.inkSoft);
    this.bestText.position.set(W / 2, 142);

    // 하루 진행: 트럭 8대
    const dayBar = new Container();
    dayBar.position.set(0, 214);
    this.dayText = label('', 28, C.ink, { fontWeight: '700' });
    this.dayText.anchor.set(0, 0.5);
    this.dayText.position.set(BOARD_X + 6, 0);
    dayBar.addChild(this.dayText);
    for (let i = 0; i < SHIPS_PER_DAY; i++) {
      const pip = new Container();
      const bg = new Graphics().roundRect(-19, -19, 38, 38, 10).fill({ color: C.shelf, alpha: 0.12 });
      // 그림 크기는 안쪽에서 맞추고, 바깥 컨테이너의 scale은 1이 기준이 되게 합니다
      const box = new Container();
      box.addChild(img('box', 36));
      box.alpha = 0;
      box.label = 'box';
      pip.addChild(bg, box);
      pip.position.set(W - BOARD_X - 22 - (SHIPS_PER_DAY - 1 - i) * 42, 0);
      dayBar.addChild(pip);
      this.pips.push(pip);
    }

    // 남은 수 (마감)
    this.movesBadge = new Container();
    const mbg = new Graphics().roundRect(-62, -46, 124, 92, 26).fill(0xffffff).roundRect(-62, -46, 124, 92, 26).stroke({ width: 4, color: 0xe5cfae });
    const mcap = label('남은 수', 20, C.inkSoft, { fontWeight: '700' });
    mcap.y = -22;
    this.movesText = label('0', 44, C.ink);
    this.movesText.y = 12;
    this.movesBadge.addChild(mbg, mcap, this.movesText);
    this.movesBadge.position.set(W - 82, 78);

    this.uiLayer.addChild(home, this.scoreText, this.bestText, dayBar, this.movesBadge);

    // 판
    this.board.position.set(BOARD_X, BOARD_Y);
    // 위에서 내려다본 커다란 택배 상자: 바깥 벽 + 안쪽 그림자. 날개는 시작 연출(Intro)이 붙입니다.
    const B = SIZE * CELL;
    const T = 16;
    const carton = new Graphics()
      .roundRect(-T, -T + 10, B + T * 2, B + T * 2, 12)
      .fill({ color: 0x3a2410, alpha: 0.2 })
      .roundRect(-T, -T, B + T * 2, B + T * 2, 10)
      .fill(C.carton)
      .rect(-T, -T, B + T * 2, 4)
      .fill({ color: 0xffffff, alpha: 0.25 })
      .rect(-2, -2, B + 4, B + 4)
      .fill(C.cartonDark);
    const innerShade = new Graphics();
    for (let k = 0; k < 10; k++) {
      innerShade.rect(0, k * 1.6, B, 1.6).fill({ color: 0x3a2410, alpha: 0.2 * (1 - k / 10) });
      innerShade.rect(k * 1.2, 0, 1.2, B).fill({ color: 0x3a2410, alpha: 0.12 * (1 - k / 10) });
    }
    this.flapLayer = new Container();
    this.board.addChild(this.flapLayer, carton, this.cellsG, innerShade, this.itemLayer, this.ghostG, this.borderG, this.glowG, this.fxLayer, this.lidLayer);

    // 받침대 (물건 3개)
    const tray = new Graphics().roundRect(24, TRAY_Y - 130, W - 48, 260, 40).fill({ color: C.shelf, alpha: 0.1 });
    this.trayLayer.addChild(tray);

    this.world.addChild(this.board);
    this.addChild(this.world, this.uiLayer, this.trayLayer, this.dragLayer);

    this.drawLayout();
    this.updateDay(false);
    this.refreshTray(false);

    if (!save.tutorialDone) {
      this.tutorial = label('물건을 끌어다 놓아 칸 하나를 꽉 채우면 배송!', 26, C.ink, { fontWeight: '700' });
      this.tutorial.position.set(W / 2, H - 36);
      this.addChild(this.tutorial);
    }

    // 입력
    this.eventMode = 'static';
    this.hitArea = { contains: () => true };
    this.on('pointerdown', () => {
      if (!this.ready) this.intro.skip();
    });
    this.on('globalpointermove', (e) => this.onMove(e));
    this.on('pointerup', (e) => this.onUp(e));
    this.on('pointerupoutside', (e) => this.onUp(e));

    this.intro = new Intro(this.host.tweens, {
      world: this.world,
      board: this.board,
      flapLayer: this.flapLayer,
      lidLayer: this.lidLayer,
      fadeIn: [this.uiLayer, this.trayLayer, ...(this.tutorial ? [this.tutorial] : [])],
      itemTextures: this.host.itemTextures,
      full: GameScene.firstIntro,
      onDone: () => {
        this.ready = true;
        this.newDayTransition(null);
      },
    });
    GameScene.firstIntro = false;
  }

  /** 상자 배치(색, 테두리)를 그립니다. */
  private drawLayout(): void {
    const { layout } = this.game;
    // 이웃 상자끼리 다른 색이 되도록 칠하기
    const n = layout.boxes.length;
    const tone = new Array<number>(n).fill(-1);
    const adj: Set<number>[] = Array.from({ length: n }, () => new Set());
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        const a = layout.boxOf[r * SIZE + c];
        if (c + 1 < SIZE) {
          const b = layout.boxOf[r * SIZE + c + 1];
          if (a !== b) (adj[a].add(b), adj[b].add(a));
        }
        if (r + 1 < SIZE) {
          const b = layout.boxOf[(r + 1) * SIZE + c];
          if (a !== b) (adj[a].add(b), adj[b].add(a));
        }
      }
    for (let b = 0; b < n; b++) {
      const used = new Set([...adj[b]].map((x) => tone[x]));
      let t = 0;
      while (used.has(t)) t++;
      tone[b] = t % C.boxTones.length;
    }

    const g = this.cellsG.clear();
    for (let i = 0; i < SIZE * SIZE; i++) {
      const r = Math.floor(i / SIZE);
      const c = i % SIZE;
      const col = C.boxTones[tone[layout.boxOf[i]]];
      g.rect(c * CELL, r * CELL, CELL, CELL).fill(col);
      // 바닥 결 (아주 옅게)
      g.rect(c * CELL, r * CELL + CELL - 1, CELL, 1).fill({ color: 0x000000, alpha: 0.05 });
      g.rect(c * CELL + CELL - 1, r * CELL, 1, CELL).fill({ color: 0x000000, alpha: 0.05 });
    }
    // 큰 상자(특별 상자) 표시
    layout.boxes.forEach((cells) => {
      if (cells.length >= 11) {
        for (const i of cells) {
          const r = Math.floor(i / SIZE);
          const c = i % SIZE;
          g.circle(c * CELL + CELL / 2, r * CELL + CELL / 2, 5).fill({ color: 0xff6b8a, alpha: 0.4 });
        }
      }
    });

    // 칸막이: 진한 골판지 벽 + 윗면 밝은 선
    const b = this.borderG.clear();
    this.traceBoxEdges(b, null, 9, C.boxLine, 1);
    this.traceBoxEdges(b, null, 3, 0xf2d3a4, 0.9, -2);
  }

  /** 상자 경계선을 그립니다. onlyBox가 있으면 그 상자의 바깥선만. */
  private traceBoxEdges(g: Graphics, onlyBox: number | null, width: number, color: number, alpha: number, dy = 0): void {
    const { boxOf } = this.game.layout;
    const at = (r: number, c: number) => (r < 0 || c < 0 || r >= SIZE || c >= SIZE ? -1 : boxOf[r * SIZE + c]);
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        const me = at(r, c);
        if (onlyBox !== null && me !== onlyBox) continue;
        const x = c * CELL;
        const y = r * CELL + dy;
        if (at(r - 1, c) !== me) g.moveTo(x, y).lineTo(x + CELL, y);
        if (at(r + 1, c) !== me) g.moveTo(x, y + CELL).lineTo(x + CELL, y + CELL);
        if (at(r, c - 1) !== me) g.moveTo(x, y).lineTo(x, y + CELL);
        if (at(r, c + 1) !== me) g.moveTo(x + CELL, y).lineTo(x + CELL, y + CELL);
      }
    g.stroke({ width, color, alpha, cap: 'round' });
  }

  private makePieceView(p: Piece): Container {
    const v = new Container();
    const tex = this.host.itemTextures[p.item];
    for (const [r, c] of p.cells) {
      const s = new Sprite(tex);
      s.anchor.set(0.5);
      s.position.set((c - p.w / 2 + 0.5) * CELL, (r - p.h / 2 + 0.5) * CELL);
      v.addChild(s);
    }
    return v;
  }

  /** 긴 물건도 받침대 칸(약 210px) 안에 들어오게 줄입니다 */
  private trayScale(p: Piece): number {
    return Math.min(TRAY_SCALE, 210 / (Math.max(p.w, p.h) * CELL));
  }

  private refreshTray(animate: boolean): void {
    this.game.hand.forEach((p, i) => {
      if (this.trayViews[i] || !p) return;
      const v = this.makePieceView(p);
      v.position.set(TRAY_X[i], TRAY_Y);
      v.scale.set(this.trayScale(p));
      v.eventMode = 'static';
      v.cursor = 'grab';
      // 작은 물건도 잡기 쉽도록 넉넉한 터치 영역
      v.hitArea = { contains: (x: number, y: number) => Math.abs(x) < 220 / this.trayScale(p) / 2 && Math.abs(y) < 240 / this.trayScale(p) / 2 };
      v.on('pointerdown', (e) => this.onDown(i, e));
      this.trayLayer.addChild(v);
      this.trayViews[i] = v;
      if (animate) {
        const tx = TRAY_X[i];
        v.x = tx + 400;
        v.alpha = 0;
        void this.tw.run(
          320,
          (k) => {
            v.x = tx + 400 * (1 - k);
            v.alpha = k;
          },
          { ease: ease.outBack, delay: i * 70 },
        );
      }
    });
    this.updateTrayDim();
  }

  /** 놓을 자리가 없는 물건은 흐리게 */
  private updateTrayDim(): void {
    this.game.hand.forEach((p, i) => {
      const v = this.trayViews[i];
      if (v && p && v.parent === this.trayLayer) v.alpha = this.game.fitsAnywhere(p) ? 1 : 0.35;
    });
  }

  // ───────────────────────── 입력 ─────────────────────────

  private onDown(idx: number, e: FederatedPointerEvent): void {
    if (!this.ready) {
      this.intro.skip();
      return;
    }
    if (this.drag || this.game.over) return;
    const p = this.game.hand[idx];
    const v = this.trayViews[idx];
    if (!p || !v) return;
    sfx.pick();
    buzz(8);
    this.tutorial && (this.tutorial.alpha = 0.5);
    this.dragLayer.addChild(v);
    v.alpha = 1;
    this.drag = { idx, view: v, piece: p, r: -1, c: -1, valid: false };
    const from = v.scale.x;
    void this.tw.run(120, (k) => v.scale.set(from + (1 - from) * k));
    this.onMove(e);
  }

  private onMove(e: FederatedPointerEvent): void {
    const d = this.drag;
    if (!d) return;
    const pt = this.host.toRoot(e);
    d.view.position.set(pt.x, pt.y - DRAG_LIFT);
    const x = pt.x - BOARD_X - (d.piece.w * CELL) / 2;
    const y = pt.y - DRAG_LIFT - BOARD_Y - (d.piece.h * CELL) / 2;
    const r = Math.round(y / CELL);
    const c = Math.round(x / CELL);
    if (r === d.r && c === d.c) return;
    d.r = r;
    d.c = c;
    d.valid = this.game.canPlace(d.piece, r, c);
    this.drawGhost();
  }

  private drawGhost(): void {
    const d = this.drag;
    const g = this.ghostG.clear();
    const glow = this.glowG.clear();
    if (!d || !d.valid) return;
    const col = ITEMS[d.piece.item].color;
    for (const [dr, dc] of d.piece.cells) {
      g.roundRect((d.c + dc) * CELL + 4, (d.r + dr) * CELL + 4, CELL - 8, CELL - 8, 14).fill({ color: col, alpha: 0.45 });
    }
    // 이 자리에 놓으면 꽉 차는 상자는 금색으로 반짝
    for (const b of this.game.previewShips(d.piece, d.r, d.c)) this.traceBoxEdges(glow, b, 10, C.glow, 1);
  }

  private onUp(_e: FederatedPointerEvent): void {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.ghostG.clear();
    this.glowG.clear();
    if (d.valid) {
      const res = this.game.place(d.idx, d.r, d.c);
      if (res) {
        d.view.destroy();
        this.trayViews[d.idx] = null;
        this.applyMove(res);
        return;
      }
    }
    // 제자리로
    sfx.invalid();
    const v = d.view;
    const sx = v.x;
    const sy = v.y;
    const ss = v.scale.x;
    this.trayLayer.addChild(v);
    void this.tw.run(
      220,
      (k) => {
        v.position.set(sx + (TRAY_X[d.idx] - sx) * k, sy + (TRAY_Y - sy) * k);
        v.scale.set(ss + (this.trayScale(d.piece) - ss) * k);
      },
      { done: () => this.updateTrayDim() },
    );
  }

  // ───────────────────────── 진행 / 연출 ─────────────────────────

  private applyMove(res: MoveResult): void {
    sfx.place();
    buzz(12);
    // 놓은 물건
    for (const i of res.placed) {
      const s = new Sprite(this.host.itemTextures[this.itemAtPlaceTime(res, i)]);
      s.anchor.set(0.5);
      s.position.set((i % SIZE) * CELL + CELL / 2, Math.floor(i / SIZE) * CELL + CELL / 2);
      this.itemLayer.addChild(s);
      this.sprites.get(i)?.destroy();
      this.sprites.set(i, s);
      void this.tw.run(180, (k) => s.scale.set(1.18 - 0.18 * k), { ease: ease.outBack });
    }

    // 배송
    res.shipped.forEach((box, n) => {
      let pipIdx = res.shippedTodayBefore + n;
      let shipDay = res.newDay ? this.game.day - 1 : this.game.day;
      if (pipIdx >= SHIPS_PER_DAY) {
        pipIdx -= SHIPS_PER_DAY;
        shipDay++;
      }
      this.shipBox(box, n * 140, pipIdx, shipDay);
    });
    if (res.multi > 0) {
      if (res.multi >= 2 || res.streak >= 2) sfx.combo(res.multi + res.streak);
      buzz(res.multi >= 2 ? [20, 40, 30] : 25);
      if (this.tutorial) {
        this.tutorial.destroy();
        this.tutorial = null;
        save.tutorialDone = true;
        persist();
      }
      this.showCombo(res);
    }
    this.popPoints(res);
    this.countScore();

    if (res.newDay) {
      this.pendingAnims++;
      // 날아가던 상자가 모두 도착한 뒤 새 날로 넘어갑니다
      const go = async () => {
        let waited = 0;
        while (this.parcels > 0 && waited < 2500) {
          await this.tw.wait(80);
          waited += 80;
        }
        await this.tw.wait(150);
        this.pendingAnims--;
        this.newDayTransition(res);
      };
      void go();
    }
    if (!res.newDay && res.junk.length) this.dropJunk(res.junk);
    if (!res.newDay) this.syncSprites();
    this.updateMoves();
    if (res.handRefilled) this.refreshTray(true);
    else this.updateTrayDim();

    if (res.gameOver) void this.handleGameOver();
  }

  /** 놓을 때의 물건 종류 (배송되어 이미 비워졌을 수도 있으니 결과에서 찾습니다) */
  private itemAtPlaceTime(res: MoveResult, i: number): number {
    for (const s of res.shipped) {
      const k = s.cells.indexOf(i);
      if (k >= 0) return s.items[k];
    }
    return this.game.board[i];
  }

  private shipBox(box: ShippedBox, delay: number, pipIdx: number, shipDay: number): void {
    this.pendingAnims++;
    const parcel = new Container();
    let cx = 0;
    let cy = 0;
    for (const i of box.cells) {
      cx += (i % SIZE) * CELL + CELL / 2;
      cy += Math.floor(i / SIZE) * CELL + CELL / 2;
    }
    cx /= box.cells.length;
    cy /= box.cells.length;
    parcel.pivot.set(cx, cy);
    parcel.position.set(cx, cy);

    // 내용물을 소포 안으로 옮깁니다
    for (const i of box.cells) {
      const s = this.sprites.get(i);
      if (s) {
        this.sprites.delete(i);
        parcel.addChild(s);
      }
    }
    // 뚜껑 + 테이프
    const lidShape = (g: Graphics, color: number, inset = 0) => {
      for (const i of box.cells) g.rect((i % SIZE) * CELL + inset, Math.floor(i / SIZE) * CELL + inset, CELL - inset * 2, CELL - inset * 2);
      return g.fill(color);
    };
    const lid = lidShape(new Graphics(), C.lid);
    lid.alpha = 0;
    const lidLines = new Graphics();
    // 뚜껑 접힌 선: 상자 가운데 세로선
    const minC = Math.min(...box.cells.map((i) => i % SIZE));
    const maxC = Math.max(...box.cells.map((i) => i % SIZE));
    const left = minC * CELL;
    const right = (maxC + 1) * CELL;
    lidLines.moveTo(left, cy).lineTo(right, cy).stroke({ width: 3, color: C.lidDark, alpha: 0.6 });
    const tape = new Graphics().rect(0, -17, right - left, 34).fill(C.tape);
    tape.rect(0, -17, right - left, 5).fill({ color: 0xffffff, alpha: 0.45 });
    tape.position.set(left, cy);
    tape.scale.x = 0;
    const mask = lidShape(new Graphics(), 0xffffff);
    const tapeWrap = new Container();
    tapeWrap.addChild(lidLines, tape);
    tapeWrap.mask = mask;
    tapeWrap.alpha = 0;
    const outline = new Graphics();
    for (const i of box.cells) {
      const r = Math.floor(i / SIZE);
      const c = i % SIZE;
      const inBox = (rr: number, cc: number) => box.cells.includes(rr * SIZE + cc) && rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE;
      const x = c * CELL;
      const y = r * CELL;
      if (!inBox(r - 1, c)) outline.moveTo(x, y).lineTo(x + CELL, y);
      if (!inBox(r + 1, c)) outline.moveTo(x, y + CELL).lineTo(x + CELL, y + CELL);
      if (!inBox(r, c - 1)) outline.moveTo(x, y).lineTo(x, y + CELL);
      if (!inBox(r, c + 1)) outline.moveTo(x + CELL, y).lineTo(x + CELL, y + CELL);
    }
    outline.stroke({ width: 6, color: C.lidDark, cap: 'round' });
    outline.alpha = 0;
    if (box.special) {
      const heart = heartIcon(48);
      heart.position.set(cx, cy - 4);
      heart.alpha = 0;
      tapeWrap.addChild(heart);
    }
    parcel.addChild(lid, mask, tapeWrap, outline);
    this.fxLayer.addChild(parcel);

    this.parcels++;
    const pip = this.pips[pipIdx];
    const target = { x: pip.x - BOARD_X, y: pip.parent!.y - BOARD_Y };

    const seq = async () => {
      await this.tw.wait(delay);
      // 1) 뚜껑 닫힘
      sfx.lid();
      await this.tw.run(130, (k) => {
        lid.alpha = k;
        outline.alpha = k;
        tapeWrap.alpha = k;
      });
      // 2) 테이프 찌익
      sfx.tape();
      await this.tw.run(230, (k) => (tape.scale.x = k), { ease: ease.inOutCubic });
      // 3) 통통
      await this.tw.run(180, (k) => parcel.scale.set(1 + 0.1 * Math.sin(k * Math.PI)));
      // 4) 트럭(위쪽 진행 칸)으로 날아감
      sfx.whoosh();
      const sx = parcel.x;
      const sy = parcel.y;
      await this.tw.run(
        420,
        (k) => {
          parcel.position.set(sx + (target.x - sx) * k, sy + (target.y - sy) * k - Math.sin(k * Math.PI) * 120);
          parcel.scale.set(1 - 0.85 * k);
          parcel.rotation = k * 0.4;
        },
        { ease: ease.inCubic },
      );
      parcel.destroy({ children: true });
      sfx.arrive(pipIdx);
      if (shipDay === this.shownDay) this.fillPip(pipIdx);
      this.parcels--;
      this.pendingAnims--;
    };
    void seq();
  }

  /**
   * 화면의 물건과 실제 판 상태를 맞춥니다. 연출 타이밍이 어긋나도
   * '보이는 것과 실제가 다른' 칸이 남지 않게 하는 안전장치입니다.
   */
  private syncSprites(): void {
    const board = this.game.board;
    for (let i = 0; i < SIZE * SIZE; i++) {
      const sp = this.sprites.get(i);
      if (board[i] === -1) {
        if (sp) {
          sp.destroy();
          this.sprites.delete(i);
        }
      } else if (!sp) {
        const s = new Sprite(this.host.itemTextures[board[i]]);
        s.anchor.set(0.5);
        s.position.set((i % SIZE) * CELL + CELL / 2, Math.floor(i / SIZE) * CELL + CELL / 2);
        this.itemLayer.addChild(s);
        this.sprites.set(i, s);
      }
    }
    // 어디에도 연결되지 않은 물건 그림 정리
    const live = new Set(this.sprites.values());
    for (const ch of [...this.itemLayer.children]) if (!live.has(ch as Sprite)) ch.destroy();
  }

  private updateMoves(): void {
    const n = this.game.movesLeft;
    this.movesText.text = String(n);
    const danger = n <= 5;
    this.movesText.style.fill = danger ? C.accentDark : C.ink;
    if (danger) {
      const b = this.movesBadge;
      void this.tw.run(300, (k) => b.scale.set(1 + 0.15 * Math.sin(k * Math.PI)));
    }
  }

  /** 반품이 위에서 툭 떨어집니다 */
  private dropJunk(cells: number[]): void {
    cells.forEach((i, n) => {
      if (this.sprites.has(i) || this.game.board[i] !== JUNK) return;
      const s = new Sprite(this.host.itemTextures[JUNK]);
      s.anchor.set(0.5);
      const x = (i % SIZE) * CELL + CELL / 2;
      const y = Math.floor(i / SIZE) * CELL + CELL / 2;
      s.position.set(x, y - 300);
      s.alpha = 0;
      this.itemLayer.addChild(s);
      this.sprites.set(i, s);
      void this.tw.run(
        380,
        (k) => {
          s.y = y - 300 * (1 - k);
          s.alpha = Math.min(1, k * 3);
        },
        { ease: ease.inCubic, delay: n * 110, done: () => sfx.invalid() },
      );
    });
  }

  private fillPip(i: number): void {
    const box = this.pips[i].getChildByLabel('box');
    if (!box) return;
    box.alpha = 1;
    void this.tw.run(260, (k) => box.scale.set(0.4 + 0.6 * k), { ease: ease.outBack });
  }

  private updateDay(animate: boolean): void {
    this.shownDay = this.game.day;
    this.dayText.text = `${this.game.day}일차 · ${this.game.rule.title}`;
    this.updateMoves();
    const filled = this.game.shippedToday;
    this.pips.forEach((p, i) => {
      const b = p.getChildByLabel('box');
      if (b) {
        b.alpha = i < filled ? 1 : 0;
        b.scale.set(1);
      }
    });
    if (animate) {
      const t = this.dayText;
      void this.tw.run(400, (k) => t.scale.set(1 + 0.25 * Math.sin(k * Math.PI)));
    }
  }

  private newDayTransition(res: MoveResult | null): void {
    sfx.newDay();
    const r = this.game.rule;
    const banner = new Container();
    const bg = new Graphics().roundRect(-300, -150, 600, 300, 36).fill({ color: C.ink, alpha: 0.94 });
    const t0 = label(res ? `마감 성공! 남은 수 보너스 +${res.movesBonus}` : '오늘의 할 일', 26, C.glow, { fontWeight: '700' });
    t0.y = -100;
    const t1 = label(`${this.game.day}일차 · ${r.title}`, 50, C.white);
    t1.y = -40;
    const t2 = label(r.desc, 28, 0xffe9c7, { fontWeight: '700', wordWrap: true, wordWrapWidth: 540 });
    t2.y = 30;
    const t3 = label(`${r.moves}수 안에 상자 ${SHIPS_PER_DAY}개 배송`, 30, C.glow);
    t3.y = 95;
    banner.addChild(bg, t0, t1, t2, t3);
    banner.position.set(W / 2, BOARD_Y + 4 * CELL);
    banner.scale.set(0);
    this.addChild(banner);
    if (res) {
      // 새 창고 배치에서 이미 꽉 찬 상자는 바로 배송, 반품은 바로 떨어짐
      const overflow = Math.max(0, res.shippedTodayBefore + res.multi - SHIPS_PER_DAY);
      res.autoShipped.forEach((box, k) => this.shipBox(box, 500 + k * 160, overflow + k, this.game.day));
      if (res.junk.length) this.dropJunk(res.junk);
    }
    // 상자 배치가 바뀌는 모습
    const old = this.cellsG;
    const oldB = this.borderG;
    if (res) void this.tw.run(250, (k) => {
      old.alpha = 1 - k * 0.6;
      oldB.alpha = 1 - k;
    }).then(() => {
      this.drawLayout();
      void this.tw.run(250, (k) => {
        old.alpha = 0.4 + 0.6 * k;
        oldB.alpha = k;
      });
    });
    this.updateDay(true);
    void this.tw
      .run(300, (k) => banner.scale.set(k), { ease: ease.outBack })
      .then(() => this.tw.wait(1700))
      .then(() => this.tw.run(250, (k) => (banner.alpha = 1 - k)))
      .then(() => banner.destroy({ children: true }));
  }

  private showCombo(res: MoveResult): void {
    const lines: string[] = [];
    if (res.multi === 2) lines.push('더블 배송!');
    else if (res.multi === 3) lines.push('트리플 배송!');
    else if (res.multi >= 4) lines.push('대량 배송!!');
    if (res.streak >= 2) lines.push(`연속 배송 ×${res.streak}`);
    if (res.clearBonus) lines.push('상자 싹 비움! +' + res.clearBonus);
    if (res.shipped.some((s) => s.special)) lines.push('하트 상자 배송! ×2');
    if (!lines.length) return;
    const t = label(lines.join('\n'), 54, C.accent, { stroke: { color: 0xffffff, width: 10 }, lineHeight: 64 });
    t.position.set(W / 2, BOARD_Y + 3 * CELL);
    t.scale.set(0);
    this.addChild(t);
    void this.tw
      .run(280, (k) => t.scale.set(k), { ease: ease.outBack })
      .then(() => this.tw.run(700, (k) => {
        t.y = BOARD_Y + 3 * CELL - 40 * k;
        t.alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      }, { ease: ease.linear }))
      .then(() => t.destroy());
  }

  private popPoints(res: MoveResult): void {
    let x = 0;
    let y = 0;
    for (const i of res.placed) {
      x += (i % SIZE) * CELL + CELL / 2;
      y += Math.floor(i / SIZE) * CELL + CELL / 2;
    }
    x = BOARD_X + x / res.placed.length;
    y = BOARD_Y + y / res.placed.length;
    const t = label('+' + res.total, res.multi ? 44 : 30, res.multi ? C.accentDark : C.inkSoft, { stroke: { color: 0xffffff, width: 6 } });
    t.position.set(x, y);
    this.addChild(t);
    void this.tw.run(700, (k) => {
      t.y = y - 70 * k;
      t.alpha = 1 - k * k;
    }).then(() => t.destroy());
  }

  private countScore(): void {
    const from = this.shownScore;
    const to = this.game.score;
    this.shownScore = to;
    void this.tw.run(400, (k) => {
      this.scoreText.text = Math.round(from + (to - from) * k).toLocaleString('ko-KR');
    });
    if (to - from >= 50) void this.tw.run(300, (k) => this.scoreText.scale.set(1 + 0.15 * Math.sin(k * Math.PI)));
  }

  update(dt: number): void {
    // 놓을 자리 금색 테두리가 숨 쉬듯 반짝
    this.glowT += dt;
    this.glowG.alpha = 0.65 + 0.35 * Math.sin(this.glowT / 110);
  }

  // ───────────────────────── 게임 오버 ─────────────────────────

  private async handleGameOver(): Promise<void> {
    if (this.overShown) return;
    this.overShown = true;
    await this.tw.wait(500);
    while (this.pendingAnims > 0) await this.tw.wait(100);
    sfx.over();
    buzz([40, 60, 40]);
    // 남은 물건 흔들기
    this.trayViews.forEach((v) => {
      if (!v) return;
      const x0 = v.x;
      void this.tw.run(400, (k) => (v.x = x0 + Math.sin(k * Math.PI * 6) * 10 * (1 - k)), { ease: ease.linear });
    });
    await this.tw.wait(500);

    const g = this.game;
    const newBest = this.mode === 'endless' && g.score > save.best;
    save.games++;
    if (this.mode === 'endless' && newBest) save.best = g.score;
    if (this.mode === 'daily') {
      const rec = save.daily[this.date];
      if (rec) {
        rec.plays++;
        rec.best = Math.max(rec.best, g.score);
      } else save.daily[this.date] = { score: g.score, ships: g.shippedCount, best: g.score, plays: 1 };
    }
    persist();
    this.showResult(newBest);
  }

  private showResult(newBest: boolean): void {
    const g = this.game;
    const layer = new Container();
    const dim = new Graphics().rect(-W, -H, W * 3, H * 3).fill({ color: 0x2b1a0b, alpha: 0.55 });
    dim.eventMode = 'static';
    const panel = new Container();
    panel.position.set(W / 2, H / 2);
    const ph = this.mode === 'daily' ? 760 : 620;
    const bg = new Graphics()
      .roundRect(-300, -ph / 2 + 10, 600, ph, 44)
      .fill(0xd8b78f)
      .roundRect(-300, -ph / 2, 600, ph, 44)
      .fill(C.bg);
    const title = label(g.overReason === 'deadline' ? '배송 마감을 놓쳤어요!' : '더 넣을 자리가 없어요!', 46, C.ink);
    title.y = -ph / 2 + 70;
    const emo = img('truck', 150);
    emo.y = -ph / 2 + 160;
    const score = label(g.score.toLocaleString('ko-KR') + '점', 76, C.accentDark);
    score.y = -ph / 2 + 260;
    const sub = label(`${g.day}일차 · 상자 ${g.shippedCount}개 배송`, 28, C.inkSoft, { fontWeight: '700' });
    sub.y = -ph / 2 + 330;
    panel.addChild(bg, title, emo, score, sub);
    if (newBest) {
      const nb = label('최고 기록 달성!', 32, C.green);
      nb.y = -ph / 2 + 378;
      panel.addChild(nb);
    } else if (this.mode === 'endless') {
      const nb = label(`최고 ${save.best.toLocaleString('ko-KR')}점`, 28, C.inkSoft, { fontWeight: '700' });
      nb.y = -ph / 2 + 378;
      panel.addChild(nb);
    }

    let y = -ph / 2 + 460;
    if (this.mode === 'daily') {
      y += 10;
      const rec = save.daily[this.date];
      const note = label(rec && rec.plays > 1 ? `공식 기록은 첫 판: ${rec.score.toLocaleString('ko-KR')}점` : '오늘의 공식 기록이에요', 24, C.inkSoft, { fontWeight: '700' });
      note.y = y - 65;
      const share = button('결과 공유하기', 420, 92, () => void this.share(), { color: C.green, dark: 0x2f9563 });
      share.y = y;
      panel.addChild(note, share);
      y += 112;
    }
    const again = button(this.mode === 'daily' ? '다시 연습하기' : '다시 하기', 420, 92, () => this.host.startGame(this.mode));
    again.y = y;
    const home = button('처음으로', 420, 80, () => this.host.goTitle(), { color: 0xffffff, dark: 0xe5cfae, textColor: C.ink, size: 30 });
    home.y = y + 106;
    panel.addChild(again, home);
    layer.addChild(dim, panel);
    this.addChild(layer);
    panel.scale.set(0.6);
    panel.alpha = 0;
    dim.alpha = 0;
    void this.tw.run(320, (k) => {
      panel.scale.set(0.6 + 0.4 * k);
      panel.alpha = Math.min(1, k * 2);
      dim.alpha = k;
    }, { ease: ease.outBack });
  }

  private async share(): Promise<void> {
    const rec = save.daily[this.date];
    const text = buildShareText({
      date: this.date,
      score: rec?.score ?? this.game.score,
      ships: rec?.ships ?? this.game.shippedCount,
      history: this.game.history,
      url: location.href.split('#')[0],
    });
    const r = await shareText(text);
    this.toast(r === 'copied' ? '결과를 복사했어요! 친구에게 붙여넣어 보세요' : r === 'shared' ? '공유했어요!' : '공유하지 못했어요');
  }

  private toast(msg: string): void {
    const t = label(msg, 28, C.white);
    const bg = new Graphics().roundRect(-t.width / 2 - 30, -34, t.width + 60, 68, 34).fill({ color: C.ink, alpha: 0.92 });
    const c = new Container();
    c.addChild(bg, t);
    c.position.set(W / 2, H - 90);
    this.addChild(c);
    void this.tw.run(250, (k) => (c.alpha = k))
      .then(() => this.tw.wait(1800))
      .then(() => this.tw.run(250, (k) => (c.alpha = 1 - k)))
      .then(() => c.destroy({ children: true }));
  }
}
