import { Container, Graphics, Text, type Renderer, type Texture } from 'pixi.js';
import { ITEMS } from '../core/pieces';
import { CELL, EMOJI_FONT } from './theme';

function shade(color: number, f: number): number {
  const r = Math.min(255, Math.max(0, ((color >> 16) & 255) * f));
  const g = Math.min(255, Math.max(0, ((color >> 8) & 255) * f));
  const b = Math.min(255, Math.max(0, (color & 255) * f));
  return (r << 16) | (g << 8) | b;
}

/** 물건 칸 그림: 둥근 블록 + 그림문자. 한 번만 만들어 재사용합니다. */
export function makeItemTextures(renderer: Renderer): Texture[] {
  return ITEMS.map((it) => {
    const c = new Container();
    const s = CELL - 12;
    const g = new Graphics()
      .roundRect(-s / 2, -s / 2 + 4, s, s, 16)
      .fill(shade(it.color, 0.72))
      .roundRect(-s / 2, -s / 2, s, s - 2, 16)
      .fill(it.color)
      .roundRect(-s / 2 + 7, -s / 2 + 5, s - 14, 14, 7)
      .fill({ color: 0xffffff, alpha: 0.35 });
    const e = new Text({ text: it.emoji, style: { fontFamily: EMOJI_FONT, fontSize: 40 } });
    e.anchor.set(0.5);
    e.y = 1;
    c.addChild(g, e);
    return renderer.generateTexture({ target: c, resolution: 2, antialias: true });
  });
}
