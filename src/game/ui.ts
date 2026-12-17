import { Container, Graphics, Text, type TextStyleOptions } from 'pixi.js';
import { C, FONT } from './theme';
import { sfx } from './audio';

export function label(text: string, size: number, color: number = C.ink, extra: TextStyleOptions = {}): Text {
  const t = new Text({ text, style: { fontFamily: FONT, fontSize: size, fill: color, fontWeight: '800', align: 'center', ...extra } });
  t.anchor.set(0.5);
  return t;
}

export interface Button extends Container {
  setText(s: string): void;
  setIcon(icon: Container): void;
}

export function button(
  text: string,
  w: number,
  h: number,
  onTap: () => void,
  opts: { color?: number; dark?: number; textColor?: number; size?: number; icon?: Container } = {},
): Button {
  const b = new Container() as Button;
  const color = opts.color ?? C.accent;
  const dark = opts.dark ?? C.accentDark;
  const shadow = new Graphics().roundRect(-w / 2, -h / 2 + 8, w, h, h / 2.6).fill(dark);
  const face = new Graphics().roundRect(-w / 2, -h / 2, w, h, h / 2.6).fill(color);
  face.roundRect(-w / 2 + 10, -h / 2 + 6, w - 20, h * 0.32, h / 5).fill({ color: 0xffffff, alpha: 0.18 });
  const t = label(text, opts.size ?? 34, opts.textColor ?? C.white);
  const inner = new Container();
  inner.addChild(face, opts.icon ?? t);
  b.addChild(shadow, inner);
  b.eventMode = 'static';
  b.cursor = 'pointer';
  b.on('pointerdown', () => {
    inner.y = 6;
  });
  const up = () => {
    inner.y = 0;
  };
  b.on('pointerupoutside', up);
  b.on('pointerup', () => {
    up();
    sfx.tap();
    onTap();
  });
  b.setText = (s) => {
    t.text = s;
  };
  b.setIcon = (icon) => {
    inner.removeChildAt(1).destroy();
    inner.addChild(icon);
  };
  return b;
}

/** 배경: 크라프트 종이 느낌의 점무늬 */
export function backdrop(w: number, h: number): Graphics {
  // 화면 비율이 달라 남는 여백까지 덮도록 넉넉히 그립니다
  const g = new Graphics().rect(-w, -h, w * 3, h * 3).fill(C.bg);
  for (let y = 20 - 44 * 12; y < h + 44 * 12; y += 44)
    for (let x = (Math.abs(y / 44) % 2 ? 22 : 0) - 44 * 6; x < w + 44 * 6; x += 44) g.circle(x, y, 3).fill(C.bgDot);
  return g;
}
