/** 아주 작은 트윈 도구. 게임 루프의 ticker에서 update(ms)를 불러 줍니다. */
export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inCubic: (t: number) => t ** 3,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
  outElastic: (t: number) =>
    t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
};

interface Tween {
  t: number;
  dur: number;
  delay: number;
  ease: Ease;
  step: (k: number) => void;
  done?: () => void;
  resolve: () => void;
}

export class Tweens {
  private list: Tween[] = [];

  /** k(0→1)를 받아 원하는 값을 바꾸는 함수를 dur(ms) 동안 호출합니다. */
  run(dur: number, step: (k: number) => void, opts: { ease?: Ease; delay?: number; done?: () => void } = {}): Promise<void> {
    return new Promise((resolve) => {
      this.list.push({ t: 0, dur, delay: opts.delay ?? 0, ease: opts.ease ?? ease.outCubic, step, done: opts.done, resolve });
    });
  }

  wait(ms: number): Promise<void> {
    return this.run(ms, () => {});
  }

  update(dt: number): void {
    const current = this.list;
    this.list = []; // 콜백 안에서 새로 추가되는 트윈은 여기에 쌓입니다
    const keep: Tween[] = [];
    for (const tw of current) {
      if (tw.delay > 0) {
        tw.delay -= dt;
        keep.push(tw);
        continue;
      }
      tw.t = Math.min(tw.dur, tw.t + dt);
      const k = tw.dur === 0 ? 1 : tw.t / tw.dur;
      tw.step(tw.ease(k));
      if (k >= 1) {
        tw.done?.();
        tw.resolve();
      } else keep.push(tw);
    }
    this.list = keep.concat(this.list);
  }

  clear(): void {
    this.list = [];
  }
}
