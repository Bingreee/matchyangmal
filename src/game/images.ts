/**
 * 물건 그림: Microsoft Fluent Emoji 3D (MIT). 160px webp로 줄여 넣었습니다.
 * 미리보기 화면의 보안 설정 때문에 fetch 대신 <img>로 불러옵니다.
 */
import { Sprite, Texture } from 'pixi.js';
import bear from '../assets/img/bear.webp';
import books from '../assets/img/books.webp';
import box from '../assets/img/box.webp';
import choco from '../assets/img/choco.webp';
import coffee from '../assets/img/coffee.webp';
import gamepad from '../assets/img/gamepad.webp';
import gift from '../assets/img/gift.webp';
import headphones from '../assets/img/headphones.webp';
import jeans from '../assets/img/jeans.webp';
import laptop from '../assets/img/laptop.webp';
import orange from '../assets/img/orange.webp';
import plant from '../assets/img/plant.webp';
import shoe from '../assets/img/shoe.webp';
import socks from '../assets/img/socks.webp';
import truck from '../assets/img/truck.webp';

const URLS = { bear, books, box, choco, coffee, gamepad, gift, headphones, jeans, laptop, orange, plant, shoe, socks, truck };
export type ImgName = keyof typeof URLS;

const tex = new Map<ImgName, Texture>();

export async function loadImages(): Promise<void> {
  await Promise.all(
    (Object.entries(URLS) as [ImgName, string][]).map(
      ([name, url]) =>
        new Promise<void>((resolve) => {
          const im = new Image();
          im.onload = () => {
            tex.set(name, Texture.from(im));
            resolve();
          };
          im.onerror = () => resolve();
          im.src = url;
        }),
    ),
  );
}

export function imgTex(name: ImgName): Texture {
  return tex.get(name) ?? Texture.WHITE;
}

/** 가로 폭이 size인 그림 */
export function img(name: ImgName, size: number): Sprite {
  const s = new Sprite(imgTex(name));
  s.anchor.set(0.5);
  s.width = size;
  s.height = size;
  return s;
}
