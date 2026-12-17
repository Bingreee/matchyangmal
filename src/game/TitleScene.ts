import { Container, Graphics, Text } from 'pixi.js';
import { isMuted, setMuted } from './audio';
import type { Mode } from './GameScene';
import { dailyStreak, save, todayKey } from './storage';
import { C, EMOJI_FONT, H, W } from './theme';
import { ease, type Tweens } from './tween';
import { backdrop, button, label } from './ui';

export class TitleScene extends Container {
  private t = 0;
  private boxEmoji: Text;

  constructor(tweens: Tweens, start: (m: Mode) => void) {
    super();
    this.addChild(backdrop(W, H));

    this.boxEmoji = new Text({ text: '📦', style: { fontFamily: EMOJI_FONT, fontSize: 180 } });
    this.boxEmoji.anchor.set(0.5);
    this.boxEmoji.position.set(W / 2, 300);
    const title = label('꽉꽉 택배', 108, C.ink, { stroke: { color: 0xffffff, width: 14 } });
    title.position.set(W / 2, 500);
    const tag = label('상자를 꽉 채워서 배송하세요!', 32, C.inkSoft, { fontWeight: '700' });
    tag.position.set(W / 2, 584);
    this.addChild(this.boxEmoji, title, tag);

    const endless = button('무한 배송', 460, 112, () => start('endless'), { size: 44 });
    endless.position.set(W / 2, 760);
    const best = label(save.best ? `최고 기록 ${save.best.toLocaleString('ko-KR')}점` : '끝없이 상자를 채워 보내요', 26, C.inkSoft, { fontWeight: '700' });
    best.position.set(W / 2, 845);

    const date = todayKey();
    const rec = save.daily[date];
    const [, m, d] = date.split('-').map(Number);
    const daily = button(rec ? `오늘의 배송 ✓` : `오늘의 배송 ${m}/${d}`, 460, 112, () => start('daily'), { color: C.green, dark: 0x2f9563, size: 40 });
    daily.position.set(W / 2, 960);
    const streak = dailyStreak();
    const dsub = label(
      rec ? `오늘 기록 ${rec.score.toLocaleString('ko-KR')}점${streak >= 2 ? ` · 🔥${streak}일 연속` : ''}` : '모두가 같은 판으로 겨뤄요 · 하루 한 번 공식 기록',
      26,
      C.inkSoft,
      { fontWeight: '700' },
    );
    dsub.position.set(W / 2, 1045);
    this.addChild(endless, best, daily, dsub);

    const mute = button(isMuted() ? '🔇' : '🔊', 84, 76, () => {
      setMuted(!isMuted());
      mute.setText(isMuted() ? '🔇' : '🔊');
    }, { color: 0xffffff, dark: 0xe5cfae, textColor: C.ink, size: 36 });
    mute.position.set(W - 70, 70);
    this.addChild(mute);

    const ver = label('프로토타입 v0.1', 22, C.inkSoft, { fontWeight: '600' });
    ver.alpha = 0.6;
    ver.position.set(W / 2, H - 50);
    this.addChild(ver);

    // 등장 연출
    [this.boxEmoji, title, tag, endless, best, daily, dsub].forEach((o, i) => {
      const y0 = o.y;
      o.alpha = 0;
      void tweens.run(420, (k) => {
        o.alpha = k;
        o.y = y0 + 40 * (1 - k);
      }, { ease: ease.outBack, delay: i * 60 });
    });
    const deco = new Graphics();
    this.addChildAt(deco, 1);
  }

  update(dt: number): void {
    this.t += dt;
    // 상자가 통통 튀는 대기 동작
    const k = (this.t % 1400) / 1400;
    const hop = Math.max(0, Math.sin(k * Math.PI * 2));
    this.boxEmoji.y = 300 - hop * 26;
    this.boxEmoji.scale.set(1 + (1 - hop) * 0.04, 1 - (1 - hop) * 0.04);
  }
}
