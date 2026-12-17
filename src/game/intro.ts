import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { SIZE } from '../core/layouts';
import { sfx } from './audio';
import { boxIcon, mix, shade } from './textures';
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
    const top = -1500;
    // 벽 (골강판)
    const wall = new Graphics().rect(-200, top, W + 400, 1500 + 200).fill(C.wall);
    for (let x = -200; x < W + 200; x += 36) wall.rect(x, top, 14, 1700).fill({ color: 0xffffff, alpha: 0.18 });
    // 아래로 갈수록 바닥색으로
    for (let k = 0; k < 20; k++) wall.rect(-200, -200 + k * 10, W + 400, 10).fill({ color: C.bg, alpha: k / 20 });
    s.addChild(wall);
    // 선반
    const rack = new Graphics();
    for (const y of [-1180, -820]) rack.rect(-40, y, W + 80, 22).fill(0xe8743b).rect(-40, y + 22, W + 80, 6).fill(0xb8552a);
    for (const x of [20, W - 44]) rack.rect(x, -1400, 24, 1100).fill(0x3e6db5);
    s.addChild(rack);
    // 선반 위 상자들
    const shelfBoxes = (y: number) => {
      for (let x = 60; x < W - 40; x += 92 + Math.random() * 20) {
        const b = boxIcon(70 + Math.random() * 20);
        b.position.set(x, y - 30);
        s.addChild(b);
      }
    };
    shelfBoxes(-1190);
    shelfBoxes(-830);
    // 산처럼 쌓인 물건 더미
    const pile = new Container();
    const rows = [7, 6, 5, 4, 3, 2];
    let y = -220;
    rows.forEach((n, ri) => {
      const size = 118 - ri * 6;
      for (let i = 0; i < n; i++) {
        const x = W / 2 + (i - (n - 1) / 2) * (size * 0.92) + (Math.random() - 0.5) * 14;
        if (Math.random() < 0.28 && ri < 4) {
          // 상자 사이사이 물건 블록
          const t = new Sprite(this.p.itemTextures[Math.floor(Math.random() * this.p.itemTextures.length)]);
          t.anchor.set(0.5);
          t.scale.set(0.9);
          t.rotation = (Math.random() - 0.5) * 0.5;
          t.position.set(x, y + 10);
          pile.addChild(t);
        } else {
          const b = boxIcon(size);
          b.position.set(x, y);
          b.rotation = (Math.random() - 0.5) * 0.12;
          pile.addChild(b);
        }
      }
      y -= size * 0.7;
    });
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
      const startY = H / 2 + 1150;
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
