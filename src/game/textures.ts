import { Container, FillGradient, Graphics, type Renderer, type Texture } from 'pixi.js';
import { img } from './images';
import { ITEMS } from '../core/pieces';
import { C, CELL } from './theme';

export function shade(color: number, f: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((color >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((color >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((color & 255) * f)));
  return (r << 16) | (g << 8) | b;
}

export function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * 물건 한 칸: 연한 완충 받침 위에 놓인 3D 물건.
 * 받침은 물건 색을 아주 옅게 깔아 같은 조각끼리 묶여 보이게만 하고, 주인공은 물건 그림입니다.
 */
function drawTile(color: number): Graphics {
  const s = CELL - 6;
  const h = s / 2;
  const r = 14;
  const g = new Graphics();
  g.roundRect(-h + 1, -h + 5, s - 2, s, r).fill({ color: 0x3a2410, alpha: 0.16 });
  g.roundRect(-h, -h + 4, s, s - 4, r).fill(mix(color, 0x6b4a2a, 0.35));
  const grad = new FillGradient({
    type: 'linear',
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: mix(color, 0xffffff, 0.78) },
      { offset: 1, color: mix(color, 0xffffff, 0.55) },
    ],
    textureSpace: 'local',
  });
  g.roundRect(-h, -h, s, s - 5, r).fill(grad);
  g.roundRect(-h + 1.5, -h + 1.5, s - 3, s - 8, r - 1).stroke({ width: 2, color: 0xffffff, alpha: 0.6 });
  return g;
}

export function makeItemTextures(renderer: Renderer): Texture[] {
  return ITEMS.map((it) => {
    const c = new Container();
    c.addChild(drawTile(it.color));
    const shadow = new Graphics().ellipse(0, CELL * 0.27, CELL * 0.3, CELL * 0.07).fill({ color: 0x3a2410, alpha: 0.18 });
    const pic = img(it.img, CELL * 0.8);
    pic.y = -3;
    c.addChild(shadow, pic);
    return renderer.generateTexture({ target: c, resolution: 2, antialias: true });
  });
}

// ───────────── 아이콘 (이모지 대신 직접 그린 그림) ─────────────

/** 택배 상자 아이콘. size = 가로 폭 */
export function boxIcon(size: number): Graphics {
  const s = size;
  const g = new Graphics();
  const w = s;
  const hBody = s * 0.66;
  const top = -s * 0.42;
  // 그림자
  g.ellipse(0, top + s * 0.22 + hBody + s * 0.05, w * 0.48, s * 0.06).fill({ color: 0x3a2410, alpha: 0.15 });
  // 몸통
  g.roundRect(-w / 2, top + s * 0.22, w, hBody, s * 0.08).fill(C.lid);
  g.roundRect(-w / 2, top + s * 0.22 + hBody - s * 0.1, w, s * 0.1, s * 0.05).fill(C.lidDark);
  // 뚜껑
  g.roundRect(-w / 2 - s * 0.04, top + s * 0.08, w + s * 0.08, s * 0.2, s * 0.06).fill(shade(C.lid, 1.1));
  // 테이프
  g.rect(-s * 0.09, top + s * 0.08, s * 0.18, s * 0.5).fill(C.tape);
  g.rect(-s * 0.09, top + s * 0.08, s * 0.05, s * 0.5).fill({ color: 0xffffff, alpha: 0.4 });
  // 라벨
  g.roundRect(w * 0.14, top + s * 0.52, w * 0.26, s * 0.18, s * 0.03).fill(0xfff8ec);
  g.rect(w * 0.18, top + s * 0.57, w * 0.17, s * 0.025).fill({ color: C.ink, alpha: 0.35 });
  g.rect(w * 0.18, top + s * 0.63, w * 0.12, s * 0.025).fill({ color: C.ink, alpha: 0.35 });
  return g;
}

/** 배송 트럭 아이콘. size = 가로 폭 */
export function truckIcon(size: number): Graphics {
  const s = size;
  const g = new Graphics();
  // 짐칸
  g.roundRect(-s * 0.5, -s * 0.3, s * 0.62, s * 0.42, s * 0.05).fill(C.accent);
  g.roundRect(-s * 0.5, -s * 0.3, s * 0.62, s * 0.08, s * 0.04).fill({ color: 0xffffff, alpha: 0.25 });
  // 짐칸에 상자 그림
  g.roundRect(-s * 0.3, -s * 0.2, s * 0.22, s * 0.2, s * 0.03).fill(C.lid);
  g.rect(-s * 0.21, -s * 0.2, s * 0.04, s * 0.2).fill(C.tape);
  // 운전석
  g.roundRect(s * 0.13, -s * 0.16, s * 0.35, s * 0.28, s * 0.06).fill(C.accentDark);
  g.roundRect(s * 0.22, -s * 0.12, s * 0.18, s * 0.11, s * 0.03).fill(0xcfeeff);
  // 바퀴
  for (const x of [-s * 0.32, s * 0.3]) {
    g.circle(x, s * 0.14, s * 0.1).fill(0x3b2a1e);
    g.circle(x, s * 0.14, s * 0.045).fill(0xd9c7b0);
  }
  return g;
}

export function heartIcon(size: number, color = 0xff6b8a): Graphics {
  const s = size / 2;
  const g = new Graphics();
  g.moveTo(0, s * 0.9)
    .bezierCurveTo(-s * 1.2, s * 0.1, -s * 0.9, -s * 0.95, 0, -s * 0.4)
    .bezierCurveTo(s * 0.9, -s * 0.95, s * 1.2, s * 0.1, 0, s * 0.9)
    .fill(color);
  g.ellipse(-s * 0.45, -s * 0.35, s * 0.18, s * 0.12).fill({ color: 0xffffff, alpha: 0.5 });
  return g;
}

export function homeIcon(size: number, color: number): Graphics {
  const s = size / 2;
  const g = new Graphics();
  g.moveTo(-s, -s * 0.05).lineTo(0, -s * 0.9).lineTo(s, -s * 0.05).stroke({ width: s * 0.26, color, cap: 'round', join: 'round' });
  g.roundRect(-s * 0.68, -s * 0.2, s * 1.36, s * 1.0, s * 0.18).fill(color);
  g.roundRect(-s * 0.18, s * 0.25, s * 0.36, s * 0.55, s * 0.1).fill(0xffffff);
  return g;
}

export function speakerIcon(size: number, color: number, on: boolean): Graphics {
  const s = size / 2;
  const g = new Graphics();
  g.moveTo(-s * 0.9, -s * 0.3)
    .lineTo(-s * 0.45, -s * 0.3)
    .lineTo(s * 0.05, -s * 0.75)
    .lineTo(s * 0.05, s * 0.75)
    .lineTo(-s * 0.45, s * 0.3)
    .lineTo(-s * 0.9, s * 0.3)
    .closePath()
    .fill(color);
  if (on) {
    g.arc(s * 0.1, 0, s * 0.42, -0.8, 0.8).stroke({ width: s * 0.16, color, cap: 'round' });
    g.arc(s * 0.1, 0, s * 0.78, -0.8, 0.8).stroke({ width: s * 0.16, color, cap: 'round' });
  } else {
    g.moveTo(s * 0.35, -s * 0.35).lineTo(s * 0.95, s * 0.35).stroke({ width: s * 0.18, color, cap: 'round' });
    g.moveTo(s * 0.95, -s * 0.35).lineTo(s * 0.35, s * 0.35).stroke({ width: s * 0.18, color, cap: 'round' });
  }
  return g;
}
