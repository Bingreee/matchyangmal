import { Application, Container, type FederatedPointerEvent } from 'pixi.js';
import { GameScene, type Mode } from './game/GameScene';
import { TitleScene } from './game/TitleScene';
import { makeItemTextures } from './game/textures';
import { C, H, W } from './game/theme';
import { Tweens } from './game/tween';
import { loadedSoundCount, unlockAudio } from './game/audio';
import { loadImages } from './game/images';

async function main() {
  const app = new Application();
  await app.init({
    background: C.bg,
    resizeTo: window,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 3),
  });
  document.getElementById('app')!.appendChild(app.canvas);

  // 720×1280 기준 화면을 기기에 맞게 키우고 가운데 정렬
  const root = new Container();
  app.stage.addChild(root);
  const fit = () => {
    const s = Math.min(app.screen.width / W, app.screen.height / H);
    root.scale.set(s);
    root.position.set((app.screen.width - W * s) / 2, (app.screen.height - H * s) / 2);
  };
  fit();
  app.renderer.on('resize', fit);

  await loadImages();
  const tweens = new Tweens();
  const itemTextures = makeItemTextures(app.renderer);
  let scene: (Container & { update?(dt: number): void }) | null = null;

  // 이전 화면의 연출을 먼저 정리한 뒤 새 화면을 만듭니다
  const show = (make: () => Container & { update?(dt: number): void }) => {
    tweens.clear();
    if (scene) scene.destroy({ children: true });
    scene = make();
    root.addChild(scene);
    return scene;
  };

  const host = {
    tweens,
    itemTextures,
    stage: app.stage,
    toRoot: (e: FederatedPointerEvent) => root.toLocal(e.global),
    goTitle: () => void show(() => new TitleScene(tweens, (m) => host.startGame(m))),
    startGame: (m: Mode) => {
      const g = show(() => new GameScene(host, m)) as GameScene;
      (window as unknown as { __game?: GameScene }).__game = g; // 자동 테스트용
    },
  };

  window.addEventListener('pointerdown', unlockAudio, { once: true });
  (window as unknown as { __sfx?: () => number }).__sfx = loadedSoundCount;

  app.ticker.add((t) => {
    tweens.update(t.deltaMS);
    scene?.update?.(t.deltaMS);
  });

  host.goTitle();
}

void main();
