/**
 * 효과음: Kenney의 CC0 실제 녹음 소리(책 놓는 소리, 천 마찰음, 유리 '팅' 등)를
 * 상황에 맞게 골라 높낮이를 조금씩 흔들어 재생합니다. 같은 소리가 기계적으로 반복되지 않게 하려는 것입니다.
 */
import bellUrl from '../assets/sfx/bell.mp3';
import clickUrl from '../assets/sfx/click.mp3';
import coinsUrl from '../assets/sfx/coins.mp3';
import lidUrl from '../assets/sfx/lid.mp3';
import pickUrl from '../assets/sfx/pick.mp3';
import place1Url from '../assets/sfx/place1.mp3';
import place2Url from '../assets/sfx/place2.mp3';
import place3Url from '../assets/sfx/place3.mp3';
import tapeUrl from '../assets/sfx/tape.mp3';
import thudUrl from '../assets/sfx/thud.mp3';
import tinkUrl from '../assets/sfx/tink.mp3';
import whooshUrl from '../assets/sfx/whoosh.mp3';

const URLS = {
  bell: bellUrl,
  click: clickUrl,
  coins: coinsUrl,
  lid: lidUrl,
  pick: pickUrl,
  place1: place1Url,
  place2: place2Url,
  place3: place3Url,
  tape: tapeUrl,
  thud: thudUrl,
  tink: tinkUrl,
  whoosh: whooshUrl,
};
type Name = keyof typeof URLS;

/**
 * 한 파일로 묶은 빌드에서는 소리가 data: 주소로 들어 있습니다.
 * 미리보기 화면은 보안 설정상 fetch(data:)를 막으므로 직접 풀어 씁니다.
 */
async function loadBytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const b64 = url.slice(url.indexOf(',') + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const r = await fetch(url);
  return r.arrayBuffer();
}

/** 자동 테스트용: 불러온 소리 개수 */
export function loadedSoundCount(): number {
  return buffers.size;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<Name, AudioBuffer>();
let loading = false;
let muted = (() => {
  try {
    return localStorage.getItem('kk.muted') === '1';
  } catch {
    return false;
  }
})();

function ac(): AudioContext | null {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  if (!loading) {
    loading = true;
    const c = ctx;
    for (const [name, url] of Object.entries(URLS) as [Name, string][]) {
      loadBytes(url)
        .then((b) => c.decodeAudioData(b))
        .then((buf) => buffers.set(name, buf))
        .catch(() => {});
    }
  }
  return ctx;
}

/** 첫 터치 때 불러서 소리를 미리 준비합니다 (iOS는 사용자 동작 뒤에만 소리가 납니다). */
export function unlockAudio(): void {
  ac();
}

export function isMuted(): boolean {
  return muted;
}
export function setMuted(v: boolean): void {
  muted = v;
  try {
    localStorage.setItem('kk.muted', v ? '1' : '0');
  } catch {
    /* 무시 */
  }
}

function play(name: Name, opts: { rate?: number; vol?: number; delay?: number; jitter?: number } = {}): void {
  if (muted) return;
  const a = ac();
  const buf = buffers.get(name);
  if (!a || !buf || !master) return;
  const src = a.createBufferSource();
  src.buffer = buf;
  const j = opts.jitter ?? 0.05;
  src.playbackRate.value = (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * j);
  const g = a.createGain();
  g.gain.value = opts.vol ?? 1;
  src.connect(g).connect(master);
  src.start(a.currentTime + (opts.delay ?? 0));
}

const semitone = (n: number) => 2 ** (n / 12);
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];

export const sfx = {
  tap: () => play('click', { vol: 0.6 }),
  pick: () => play('pick', { vol: 0.35, rate: 1.1 }),
  place: () => play((['place1', 'place2', 'place3'] as const)[Math.floor(Math.random() * 3)], { vol: 0.9, rate: 1.05 }),
  invalid: () => play('thud', { vol: 0.5, rate: 1.4 }),
  /** 뚜껑 닫힘 */
  lid: (delay = 0) => play('lid', { vol: 0.8, delay }),
  /** 테이프 찌익 */
  tape: (delay = 0) => play('tape', { vol: 0.9, delay, rate: 1.1 }),
  /** 상자가 날아감 */
  whoosh: (delay = 0) => play('whoosh', { vol: 0.45, delay, rate: 1.2 }),
  /** 진행 칸에 도착: 그날 몇 번째 상자인지에 따라 음이 올라갑니다 */
  arrive: (n: number) => play('tink', { vol: 0.7, rate: semitone(MAJOR[Math.min(n, MAJOR.length - 1)]), jitter: 0 }),
  combo: (n: number) => {
    play('coins', { vol: 0.7 });
    for (let i = 0; i < Math.min(4, n); i++) play('tink', { vol: 0.45, rate: semitone(MAJOR[i + 2]), delay: 0.08 * i, jitter: 0 });
  },
  newDay: () => play('bell', { vol: 0.5, rate: 1.5, jitter: 0 }),
  over: () => {
    play('thud', { vol: 0.9, rate: 0.8 });
    play('bell', { vol: 0.35, rate: 0.75, delay: 0.15, jitter: 0 });
  },
};

export function buzz(ms: number | number[]): void {
  if (muted) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* 지원 안 함 */
  }
}
