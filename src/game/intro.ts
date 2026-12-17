import { Container, Graphics, type Texture } from 'pixi.js';
import { SIZE } from '../core/layouts';
import { sfx } from './audio';
import { mix, shade } from './textures';
import { img, type ImgName } from './images';
import { C, CELL, H, W } from './theme';
import { ease, type Tweens } from './tween';

const B = SIZE * CELL;
const T = 16;
/** 열린 날개가 바깥으로 보이는 길이 */
const OPEN_TB = 44;
const OPEN_LR = 34;

interface Flap {
  g: Container;
  outer: Graphics;
  inner: Graphics;
  axis: 'x' | 'y';
  openScale: number;
}

export interface IntroParts {
  world: Container;
  board: Container;
  flapLayer: Container;
  lidLayer: Container;
  fadeIn: Container[];
  itemTextures: Texture[];
  /** 처음 켰을 때만 긴 연출 (물건 더미 → 카메라 이동) */
  full: boolean;
  onDone: () => void;
}

/**
 * 시작 연출: 물류센터 물건 더미 → 카메라가 내려와 큰 상자 → 테이프를 뜯고 날개 4개가 열리며 게임판이 됩니다.
 * 열린 날개는 그대로 게임판 둘레 장식으로 남습니다. 화면을 탭하면 건너뜁니다.
 */
export class Intro {
  private flaps: Flap[] = [];
  private tape = new Container();
  private scenery = new Container();
  private skipped = false;
  private finished = false;

  constructor(
    private tw: Tweens,
    private p: IntroParts,
  ) {
    this.buildFlaps();
    if (p.full) this.buildScenery();
    for (const o of p.fadeIn) o.alpha = 0;
    void this.run();
  }

  // ───────────── 날개 ─────────────

  private makeFlap(len: number, span: number, axis: 'x' | 'y', dir: 1 | -1, openLen: number): Flap {
    // 경첩에서 dir 방향으로 len 만큼 뻗은 날개. 끝으로 갈수록 살짝 좁아집니다(원근감).
    const taper = span * 0.04;
    const draw = (color: number, seam: boolean) => {
      const g = new Graphics();
      const pts =
        axis === 'y'
          ? [-span / 2, 0, span / 2, 0, span / 2 - taper, len * dir, -span / 2 + taper, len * dir]
          : [0, -span / 2, 0, span / 2, len * dir, span / 2 - taper, len * dir, -span / 2 + taper];
      g.poly(pts).fill(color);
      // 접힌 자국 (경첩 근처)
      if (axis === 'y') g.rect(-span / 2, dir > 0 ? 0 : -6, span, 6).fill({ color: 0x000000, alpha: 0.08 });
      else g.rect(dir > 0 ? 0 : -6, -span / 2, 6, span).fill({ color: 0x000000, alpha: 0.08 });
      if (seam) {
        // 골판지 결
        for (let k = 1; k < 6; k++) {
          const t = (k / 6) * len * dir;
          if (axis === 'y') g.rect(-span / 2 + taper, t, span - taper * 2, 1.5).fill({ color: 0x000000, alpha: 0.035 });
          else g.rect(t, -span / 2 + taper, 1.5, span - taper * 2).fill({ color: 0x000000, alpha: 0.035 });
        }
      }
      return g;
    };
    const outer = draw(C.carton, true);
    const inner = draw(mix(C.carton, 0xffffff, 0.18), false);
    inner.visible = false;
    const g = new Container();
    g.addChild(outer, inner);
    return { g, outer, inner, axis, openScale: -openLen / len };
  }

  private buildFlaps(): void {
    const half = B / 2 + T;
    const top = this.makeFlap(half, B + T * 2, 'y', 1, OPEN_TB);
    top.g.position.set(B / 2, -T);
    const bottom = this.makeFlap(half, B + T * 2, 'y', -1, OPEN_TB);
    bottom.g.position.set(B / 2, B + T);
    const left = this.makeFlap(half - 6, B + T * 2 - 24, 'x', 1, OPEN_LR);
    left.g.position.set(-T, B / 2);
    const right = this.makeFlap(half - 6, B + T * 2 - 24, 'x', -1, OPEN_LR);
    right.g.position.set(B + T, B / 2);
    // 닫힌 상태: 옆 날개가 아래, 위·아래 날개가 위
    this.p.lidLayer.addChild(left.g, right.g, top.g, bottom.g);
    this.flaps = [top, bottom, left, right];

    // 가운데 이음새 테이프
    const tapeG = new Graphics()
      .rect(-B / 2 - T, -20, B + T * 2, 40)
      .fill({ color: C.tape, alpha: 0.95 })
      .rect(-B / 2 - T, -20, B + T * 2, 6)
      .fill({ color: 0xffffff, alpha: 0.45 });
    this.tape.addChild(tapeG);
    this.tape.position.set(B / 2, B / 2);
    // 상자 위 송장 라벨
    const label = new Graphics()
      .roundRect(-80, -50, 160, 100, 8)
      .fill(0xfff8ec)
      .rect(-62, -30, 90, 8)
      .fill({ color: C.ink, alpha: 0.5 })
      .rect(-62, -12, 124, 6)
      .fill({ color: C.ink, alpha: 0.25 })
      .rect(-62, 2, 100, 6)
      .fill({ color: C.ink, alpha: 0.25 });
    for (let i = 0; i < 14; i++) label.rect(-62 + i * 9, 20, i % 3 ? 4 : 6, 20).fill({ color: C.ink, alpha: 0.7 });
    label.position.set(B * 0.72, B * 0.25);
    label.rotation = -0.05;
    label.label = 'waybill';
    top.outer.addChild(Object.assign(label, { x: B * 0.22, y: B * 0.25 }));
    this.p.lidLayer.addChild(this.tape);
  }

  private setFlap(f: Flap, k: number): void {
    // k: 0 닫힘 → 1 열림. 중간에 수직으로 서는 순간 안쪽 면으로 바뀝니다.
    const s = 1 + (f.openScale - 1) * k;
    if (f.axis === 'y') f.g.scale.y = s;
    else f.g.scale.x = s;
    const open = s < 0;
    f.outer.visible = !open;
    f.inner.visible = open;
    // 열리는 날개는 상자 벽 아래로
    const want = open ? this.p.flapLayer : this.p.lidLayer;
    if (f.g.parent !== want) want.addChild(f.g);
    // 세워질수록 그늘
    const shadeK = 1 - Math.abs(s) * 0.0;
    f.outer.tint = shade(0xffffff, 0.85 + 0.15 * Math.min(1, Math.abs(s) * 3) * shadeK);
    f.inner.tint = shade(0xffffff, 0.85 + 0.15 * Math.min(1, Math.abs(s) * 6));
  }

  // ───────────── 물류센터 풍경 ─────────────

  private buildScenery(): void {
    const s = this.scenery;
    const top = -1700;
    // 창고 벽: 위는 어둡고 아래로 밝아지는 골강판
    const wall = new Graphics();
    const bands = 40;
    for (let k = 0; k < bands; k++) {
      const y = top + (k * 1700) / bands;
      wall.rect(-300, y, W + 600, 1700 / bands + 1).fill(mix(0x8d8478, C.wall, k / bands));
    }
    for (let x = -300; x < W + 300; x += 30) wall.rect(x, top, 10, 1700).fill({ color: 0xffffff, alpha: 0.07 });
    // 높은 창에서 들어오는 빛
    for (const x of [140, 470]) {
      wall.rect(x, top + 80, 120, 70).fill({ color: 0xfff6d8, alpha: 0.85 });
      wall.poly([x, top + 150, x + 120, top + 150, x + 260, top + 1300, x + 40, top + 1300]).fill({ color: 0xfff3c4, alpha: 0.12 });
    }
    s.addChild(wall);

    // 철제 선반 + 3D 상자
    const rack = new Graphics();
    for (const x of [-10, W - 20]) rack.rect(x, top + 220, 30, 1250).fill(0x2f5fa8).rect(x + 4, top + 220, 6, 1250).fill({ color: 0xffffff, alpha: 0.2 });
    s.addChild(rack);
    const names: ImgName[] = ['bear', 'plant', 'shoe', 'gift', 'laptop', 'socks', 'jeans', 'coffee', 'choco', 'headphones', 'books', 'gamepad', 'orange'];
    const pick = () => names[Math.floor(Math.random() * names.length)];
    for (const y of [top + 560, top + 900]) {
      let x = 50;
      while (x < W - 30) {
        const size = 90 + Math.random() * 40;
        const b = img('box', size);
        b.anchor.set(0.5, 0.92);
        b.position.set(x + size / 2, y);
        b.tint = 0xdedede;
        s.addChild(b);
        x += size * 0.82;
      }
      rack.rect(-20, y - 4, W + 40, 22).fill(0xe8743b).rect(-20, y + 18, W + 40, 6).fill(0xa94e25);
    }
    s.addChild(rack);

    // 바닥 + 안전선
    const floor = new Graphics()
      .rect(-300, -420, W + 600, 520)
      .fill(0xcfc2ae)
      .rect(-300, -420, W + 600, 8)
      .fill({ color: 0x000000, alpha: 0.12 })
      .rect(-300, -120, W + 600, 14)
      .fill(0xf2c230);
    for (let x = -300; x < W + 300; x += 60) floor.poly([x, -120, x + 26, -120, x + 12, -106, x - 14, -106]).fill(0x2b2b2b);
    // 아래로 게임 배경색에 녹아들기
    for (let k = 0; k < 16; k++) floor.rect(-300, -100 + k * 12, W + 600, 12).fill({ color: C.bg, alpha: k / 16 });
    s.addChild(floor);

    // 산처럼 쌓인 택배 더미: 뒤(작고 어둡게) → 앞(크고 밝게)
    const pile = new Container();
    const base = -300;
    const rows = 7;
    for (let ri = rows - 1; ri >= 0; ri--) {
      // ri: 0이 맨 아래 앞줄
      const n = 7 - ri;
      const size = 190 - ri * 12;
      const y = base - ri * size * 0.55;
      const depthTint = mix(0xffffff, 0x9a9083, Math.min(1, ri * 0.09));
      for (let i = 0; i < n; i++) {
        const x = W / 2 + (i - (n - 1) / 2) * size * 0.78 + (Math.random() - 0.5) * 24;
        const sp = img('box', size * (0.85 + Math.random() * 0.25));
        sp.anchor.set(0.5, 0.9);
        sp.position.set(x, y);
        sp.rotation = (Math.random() - 0.5) * 0.25;
        sp.scale.x *= Math.random() < 0.5 ? -1 : 1;
        sp.tint = depthTint;
        pile.addChild(sp);
        // 상자 틈 사이로 삐져나온 물건들
        if (Math.random() < 0.45) {
          const it = img(pick(), size * 0.45);
          it.position.set(x + (Math.random() - 0.5) * size * 0.5, y - size * 0.75);
          it.rotation = (Math.random() - 0.5) * 0.8;
          it.tint = depthTint;
          pile.addChild(it);
        }
      }
    }
    // 바닥에 흩어진 물건
    for (let i = 0; i < 6; i++) {
      const it = img(pick(), 80 + Math.random() * 30);
      it.position.set(60 + i * 120 + (Math.random() - 0.5) * 40, base + 40 + Math.random() * 30);
      it.rotation = (Math.random() - 0.5) * 0.6;
      pile.addChild(it);
    }
    s.addChild(pile);
    this.p.world.addChildAt(s, 0);
  }

  // ───────────── 진행 ─────────────

  private async run(): Promise<void> {
    const { world } = this.p;
    world.pivot.set(W / 2, H / 2);
    world.position.set(W / 2, H / 2);
    const stop = () => this.skipped;

    if (this.p.full) {
      const startY = H / 2 + 1250;
      world.position.y = startY;
      world.scale.set(1.15);
      await this.tw.wait(350);
      if (stop()) return;
      sfx.whoosh();
      await this.tw.run(
        1150,
        (k) => {
          if (stop()) return;
          world.position.y = startY + (H / 2 - startY) * k;
          world.scale.set(1.15 - 0.15 * k);
        },
        { ease: ease.inOutCubic },
      );
      if (stop()) return;
      await this.tw.wait(120);
    } else await this.tw.wait(80);
    if (stop()) return;

    // 테이프 찌익
    sfx.tape();
    await this.tw.run(
      260,
      (k) => {
        if (stop()) return;
        this.tape.scale.x = 1 - k;
        this.tape.alpha = 1 - k * 0.5;
      },
      { ease: ease.inCubic },
    );
    if (stop()) return;
    this.tape.visible = false;

    // 위·아래 날개 → 옆 날개
    const [top, bottom, left, right] = this.flaps;
    sfx.whoosh();
    void this.tw.run(420, (k) => {
      if (stop()) return;
      this.setFlap(top, k);
      this.setFlap(bottom, k);
    }, { ease: ease.inOutCubic });
    await this.tw.wait(220);
    if (stop()) return;
    await this.tw.run(380, (k) => {
      if (stop()) return;
      this.setFlap(left, k);
      this.setFlap(right, k);
    }, { ease: ease.outBack });
    if (stop()) return;
    sfx.lid();

    await this.tw.run(280, (k) => {
      if (stop()) return;
      for (const o of this.p.fadeIn) o.alpha = k;
      this.scenery.alpha = 1 - k;
    });
    if (stop()) return;
    this.finish();
  }

  /** 연출 건너뛰기: 바로 마지막 모습으로 */
  skip(): void {
    if (this.finished) return;
    this.skipped = true;
    this.finish();
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    const { world } = this.p;
    world.position.y = H / 2;
    world.scale.set(1);
    this.tape.visible = false;
    for (const f of this.flaps) this.setFlap(f, 1);
    for (const o of this.p.fadeIn) o.alpha = 1;
    this.scenery.destroy({ children: true });
    this.p.onDone();
  }

  get done(): boolean {
    return this.finished;
  }
}
