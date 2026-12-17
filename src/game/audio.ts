/**
 * 효과음을 파일 없이 Web Audio로 합성합니다. (프로토타입용, 나중에 녹음 소리로 교체)
 */
let ctx: AudioContext | null = null;
let muted = localStorage.getItem('kk.muted') === '1';

function ac(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function isMuted(): boolean {
  return muted;
}
export function setMuted(v: boolean): void {
  muted = v;
  localStorage.setItem('kk.muted', v ? '1' : '0');
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; delay?: number; slide?: number } = {}) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + (opts.delay ?? 0);
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t0);
  if (opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.2, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur: number, opts: { from: number; to: number; vol?: number; delay?: number; q?: number }) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + (opts.delay ?? 0);
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 90));
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = opts.q ?? 2;
  f.frequency.setValueAtTime(opts.from, t0);
  f.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.4, t0 + 0.02);
  g.gain.setValueAtTime(opts.vol ?? 0.4, t0 + dur * 0.8);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t0);
}

export const sfx = {
  pick: () => tone(520, 0.06, { type: 'triangle', vol: 0.12 }),
  place: () => {
    tone(160, 0.12, { type: 'sine', vol: 0.35, slide: 90 });
    noise(0.05, { from: 900, to: 400, vol: 0.15 });
  },
  invalid: () => tone(200, 0.12, { type: 'square', vol: 0.06, slide: 150 }),
  /** 테이프 '찌익' */
  tape: (delay = 0) => noise(0.32, { from: 1800, to: 5200, vol: 0.32, delay, q: 1.2 }),
  truck: (delay = 0) => {
    tone(330, 0.12, { type: 'square', vol: 0.07, delay });
    tone(330, 0.16, { type: 'square', vol: 0.07, delay: delay + 0.16 });
  },
  combo: (n: number) => {
    const base = [523, 659, 784, 1046, 1318];
    for (let i = 0; i < Math.min(5, n + 2); i++) tone(base[i], 0.14, { type: 'triangle', vol: 0.15, delay: i * 0.07 });
  },
  newDay: () => [392, 523, 659, 784].forEach((f, i) => tone(f, 0.2, { type: 'triangle', vol: 0.15, delay: i * 0.1 })),
  over: () => [392, 330, 262].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.15, delay: i * 0.18 })),
  tap: () => tone(700, 0.05, { type: 'triangle', vol: 0.1 }),
};

export function buzz(ms: number | number[]): void {
  if (muted) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* 지원 안 함 */
  }
}
