// Рисунки материалов для 3D: рисуются кодом на canvas (без файлов-картинок), кэшируются по id материала.
import * as THREE from 'three';
import { materialDef, type MaterialDef } from '../model/materials';

const cache = new Map<string, THREE.CanvasTexture>();

/** Детерминированный «шум», чтобы рисунок был одинаковым при каждом открытии. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
}

function draw(m: MaterialDef): HTMLCanvasElement {
  const N = 256;
  const cv = document.createElement('canvas');
  cv.width = N;
  cv.height = N;
  const g = cv.getContext('2d')!;
  g.fillStyle = m.color;
  g.fillRect(0, 0, N, N);
  const r = rng(m.id.length * 7919 + m.color.charCodeAt(1));
  if (m.texture === 'wood') {
    // волокна: волнистые продольные линии разной яркости
    for (let i = 0; i < 70; i++) {
      const y0 = r() * N;
      g.strokeStyle = shade(m.color, 0.78 + r() * 0.3);
      g.globalAlpha = 0.25 + r() * 0.35;
      g.lineWidth = 0.6 + r() * 2.2;
      g.beginPath();
      for (let x = 0; x <= N; x += 8) g.lineTo(x, y0 + Math.sin((x / N) * Math.PI * 2 * (1 + r() * 0.2) + i) * 3);
      g.stroke();
    }
    // сучки
    for (let i = 0; i < 2; i++) {
      g.globalAlpha = 0.35;
      g.fillStyle = shade(m.color, 0.6);
      g.beginPath();
      g.ellipse(r() * N, r() * N, 6 + r() * 6, 2 + r() * 2, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else if (m.texture === 'stone') {
    // прожилки мрамора/камня
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = shade(m.color, r() > 0.5 ? 0.7 : 1.15);
      g.globalAlpha = 0.25 + r() * 0.35;
      g.lineWidth = 0.5 + r() * 1.6;
      g.beginPath();
      let x = r() * N;
      let y = r() * N;
      g.moveTo(x, y);
      for (let k = 0; k < 12; k++) {
        x += (r() - 0.3) * 40;
        y += (r() - 0.5) * 30;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    for (let i = 0; i < 900; i++) {
      g.globalAlpha = 0.12;
      g.fillStyle = shade(m.color, 0.75 + r() * 0.5);
      g.fillRect(r() * N, r() * N, 2, 2);
    }
  } else if (m.texture === 'concrete') {
    // крапинки и пятна бетона
    for (let i = 0; i < 40; i++) {
      g.globalAlpha = 0.08;
      g.fillStyle = shade(m.color, 0.85 + r() * 0.3);
      g.beginPath();
      g.arc(r() * N, r() * N, 10 + r() * 40, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 2500; i++) {
      g.globalAlpha = 0.2;
      g.fillStyle = shade(m.color, 0.65 + r() * 0.7);
      g.fillRect(r() * N, r() * N, 1, 1);
    }
  }
  g.globalAlpha = 1;
  return cv;
}

/** Текстура материала (повтор — 1 раз на 0,6 м). null — однотонный (рисунок не нужен). */
export function materialTexture(id: string | undefined): THREE.CanvasTexture | null {
  const m = materialDef(id);
  if (!m || m.texture === 'none') return null;
  let t = cache.get(m.id);
  if (!t) {
    t = new THREE.CanvasTexture(draw(m));
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / 0.6, 1 / 0.6);
    t.colorSpace = THREE.SRGBColorSpace;
    cache.set(m.id, t);
  }
  return t;
}

/** Шероховатость: глянец блестит, мат — нет. */
export function materialRoughness(id: string | undefined): number {
  const m = materialDef(id);
  return m?.finish === 'gloss' ? 0.18 : 0.85;
}

/** Миниатюра материала для списка (data URL). */
export function materialSwatch(id: string): string {
  const m = materialDef(id);
  if (!m) return '';
  const cv = draw(m);
  return cv.toDataURL('image/png');
}
