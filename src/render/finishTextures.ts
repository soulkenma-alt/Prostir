// Рисунки материалов отделки (11.12.2026): доски, плитка со швами, ковролин, обои, рейки, камень — кодом на canvas,
// в настоящем масштабе (размер элемента из материала). Одни и те же рисунки — образцы в панели и текстуры в 3D.
import * as THREE from 'three';
import type { FinishMaterial } from '../model/finish';

type Kind = 'planks' | 'herringbone' | 'tiles' | 'carpet' | 'speckle' | 'plaster' | 'wallpaper' | 'slats' | 'stone' | 'flat';

function kindOf(m: FinishMaterial): Kind {
  switch (m.category) {
    case 'laminate':
    case 'parquetBoard':
    case 'engineered':
    case 'vinyl':
      return m.pattern === 'herringbone' ? 'herringbone' : 'planks';
    case 'parquet':
      return 'herringbone';
    case 'porcelain':
    case 'ceramic':
      return 'tiles';
    case 'carpet':
      return 'carpet';
    case 'linoleum':
    case 'selfLevel':
      return 'speckle';
    case 'decorPlaster':
      return 'plaster';
    case 'wallpaper':
    case 'photoWallpaper':
      return 'wallpaper';
    case 'wallPanels':
    case 'slats':
    case 'rackCeiling':
      return 'slats';
    case 'stone':
      return 'stone';
    default:
      return 'flat';
  }
}

/** Рисунок однотонный (краска, натяжной, гипсокартон) — текстура не нужна, хватает цвета. */
export const isPlainFinish = (m: FinishMaterial | undefined) => !m || kindOf(m) === 'flat';

function rng(seed: number) {
  let s = seed >>> 0 || 1;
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

const seedOf = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Волокна дерева в прямоугольнике (x, y, w, h), вдоль длинной стороны. */
function grain(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: string, r: () => number, flat = false) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  // flat — без перепада тона между досками (швы рисуются отдельно, по раскладке)
  g.fillStyle = flat ? base : shade(base, 0.9 + r() * 0.2);
  g.fillRect(x, y, w, h);
  const along = w >= h;
  const n = Math.max(3, Math.round((along ? h : w) / 3));
  for (let i = 0; i < n; i++) {
    g.strokeStyle = shade(base, 0.72 + r() * 0.35);
    g.globalAlpha = 0.18 + r() * 0.3;
    g.lineWidth = 0.4 + r() * 1.2;
    g.beginPath();
    if (along) {
      const y0 = y + r() * h;
      for (let k = 0; k <= 12; k++) g.lineTo(x + (k / 12) * w, y0 + Math.sin(k * 0.7 + i) * 0.8);
    } else {
      const x0 = x + r() * w;
      for (let k = 0; k <= 12; k++) g.lineTo(x0 + Math.sin(k * 0.7 + i) * 0.8, y + (k / 12) * h);
    }
    g.stroke();
  }
  g.restore();
  g.globalAlpha = 1;
}

/** Повторяющийся участок рисунка, мм (по X и по Y). */
function period(m: FinishMaterial, k: Kind): [number, number] {
  const L = m.length ?? 1200;
  const W = m.width ?? 200;
  switch (k) {
    case 'planks':
      return [L, W * 4];
    case 'herringbone':
      return [L * Math.SQRT2, W * Math.SQRT2];
    case 'tiles':
      return [L, W];
    case 'slats':
      return [(m.width ?? 100) * 4, 1000];
    case 'stone':
      return [(m.length ?? 240) * 2, (m.width ?? 70) * 4];
    case 'wallpaper':
      return [m.width && m.width < 2000 ? m.width : 530, 530];
    default:
      return [600, 600];
  }
}

/** Нарисовать рисунок: участок px×py пикселей = период рисунка. */
function draw(m: FinishMaterial, color: string, px: number, joints = true): { cv: HTMLCanvasElement; span: [number, number] } {
  const k = kindOf(m);
  const [Px, Py] = period(m, k);
  const s = px / Px; // пикселей на мм
  const cv = document.createElement('canvas');
  cv.width = Math.max(8, Math.round(Px * s));
  cv.height = Math.max(8, Math.round(Py * s));
  const g = cv.getContext('2d')!;
  const r = rng(seedOf(m.id + color));
  g.fillStyle = color;
  g.fillRect(0, 0, cv.width, cv.height);
  const line = shade(color, 0.62);
  if (k === 'planks') {
    const L = (m.length ?? 1200) * s;
    const W = (m.width ?? 200) * s;
    const shifts = [0, 0.5, 0.25, 0.75];
    for (let row = 0; row < 4; row++) {
      const y = row * W;
      const off = shifts[row] * L;
      for (let x = -L + off; x < cv.width; x += L) {
        grain(g, x, y, L, W, color, r, !joints);
        if (!joints) continue;
        g.strokeStyle = line;
        g.globalAlpha = 0.7;
        g.lineWidth = 1;
        g.strokeRect(x + 0.5, y + 0.5, L - 1, W - 1);
        g.globalAlpha = 1;
      }
    }
  } else if (k === 'herringbone') {
    // паркет под 45° (шеврон): столбцы дощечек, наклон чередуется; период ровно стыкуется при повторе
    const c = (m.length ?? 420) * Math.SQRT1_2 * s;
    const v = (m.width ?? 70) * Math.SQRT2 * s;
    for (let col = 0; col < 2; col++) {
      const x0 = col * c;
      const dir = col ? -1 : 1;
      for (let y = -c - v; y < cv.height + c + v; y += v) {
        const p = [
          [x0, y],
          [x0 + c, y + dir * c],
          [x0 + c, y + dir * c + v],
          [x0, y + v],
        ];
        g.beginPath();
        p.forEach(([x, yy], i) => (i ? g.lineTo(x, yy) : g.moveTo(x, yy)));
        g.closePath();
        g.fillStyle = shade(color, 0.85 + r() * 0.25);
        g.fill();
        g.save();
        g.clip();
        for (let i = 0; i < 4; i++) {
          const t = r() * v;
          g.strokeStyle = shade(color, 0.7 + r() * 0.3);
          g.globalAlpha = 0.3;
          g.beginPath();
          g.moveTo(x0, y + t);
          g.lineTo(x0 + c, y + t + dir * c);
          g.stroke();
        }
        g.restore();
        g.globalAlpha = joints ? 0.7 : 0;
        g.strokeStyle = line;
        g.stroke();
        g.globalAlpha = 1;
      }
    }
  } else if (k === 'tiles') {
    const j = Math.max(1, (m.joint ?? 2) * s);
    for (let i = 0; i < 40; i++) {
      g.globalAlpha = 0.06;
      g.fillStyle = shade(color, 0.85 + r() * 0.3);
      g.beginPath();
      g.arc(r() * cv.width, r() * cv.height, (5 + r() * 25) * (px / 256), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    if (joints) {
      g.fillStyle = shade(color, 0.78);
      g.fillRect(0, 0, cv.width, j);
      g.fillRect(0, 0, j, cv.height);
    }
  } else if (k === 'carpet' || k === 'speckle' || k === 'plaster') {
    const n = k === 'carpet' ? 9000 : k === 'plaster' ? 60 : 1500;
    if (k === 'plaster')
      for (let i = 0; i < n; i++) {
        g.globalAlpha = 0.08;
        g.fillStyle = shade(color, 0.85 + r() * 0.3);
        g.beginPath();
        g.arc(r() * cv.width, r() * cv.height, 6 + r() * 30, 0, Math.PI * 2);
        g.fill();
      }
    else
      for (let i = 0; i < n; i++) {
        g.globalAlpha = k === 'carpet' ? 0.35 : 0.12;
        g.fillStyle = shade(color, 0.7 + r() * 0.6);
        g.fillRect(r() * cv.width, r() * cv.height, 1, 1);
      }
  } else if (k === 'wallpaper') {
    // мелкий повторяющийся рисунок и стык полотна слева
    g.globalAlpha = 0.18;
    g.fillStyle = shade(color, 0.7);
    const step = cv.width / 6;
    for (let y = step / 2; y < cv.height; y += step)
      for (let x = (Math.round(y / step) % 2) * (step / 2) + step / 4; x < cv.width; x += step) {
        g.beginPath();
        g.arc(x, y, step * 0.12, 0, Math.PI * 2);
        g.fill();
      }
    g.globalAlpha = 0.35;
    g.fillRect(0, 0, 1, cv.height);
  } else if (k === 'slats') {
    const W = (m.width ?? 100) * s;
    for (let x = 0; x < cv.width; x += W) {
      grain(g, x, 0, W * 0.8, cv.height, color, r);
      g.globalAlpha = 0.8;
      g.fillStyle = shade(color, 0.45);
      g.fillRect(x + W * 0.8, 0, W * 0.2, cv.height);
      g.globalAlpha = 1;
    }
  } else if (k === 'stone') {
    const L = (m.length ?? 240) * s;
    const W = (m.width ?? 70) * s;
    for (let row = 0; row < 4; row++)
      for (let x = row % 2 ? -L / 2 : 0; x < cv.width; x += L) {
        g.fillStyle = shade(color, 0.8 + r() * 0.35);
        g.fillRect(x + 1, row * W + 1, L - 2, W - 2);
      }
  }
  g.globalAlpha = 1;
  return { cv, span: [Px, Py] };
}

const texCache = new Map<string, THREE.CanvasTexture>();
const swatchCache = new Map<string, string>();
const keyOf = (m: FinishMaterial, color: string, joints = true) => `${m.id}|${color}|${m.category}|${m.length}|${m.width}|${m.joint}|${m.pattern}|${joints ? 1 : 0}`;

/** Текстура для 3D (повтор — по настоящему размеру рисунка). null — однотонный материал. joints = false — без швов (пол с раскладкой: швы рисуются настоящие). */
export function finishTexture(m: FinishMaterial | undefined, color?: string, joints = true): THREE.CanvasTexture | null {
  if (!m || isPlainFinish(m)) return null;
  const c = color ?? m.color ?? '#dddddd';
  const key = keyOf(m, c, joints);
  let t = texCache.get(key);
  if (!t) {
    const { cv, span } = draw(m, c, 512, joints);
    t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    // UV граней в метрах: один рисунок на span мм
    t.repeat.set(1000 / span[0], 1000 / span[1]);
    t.colorSpace = THREE.SRGBColorSpace;
    texCache.set(key, t);
  }
  return t;
}

/** Образец для списка (data URL): участок примерно 0,6 × 0,6 м (крупные доски — одна длина). */
export function finishSwatch(m: FinishMaterial | undefined, color?: string): string {
  if (!m) return '';
  const c = color ?? m.color ?? '#dddddd';
  const key = keyOf(m, c);
  const hit = swatchCache.get(key);
  if (hit !== undefined) return hit;
  let url = '';
  if (!isPlainFinish(m)) {
    const { cv, span } = draw(m, c, 96);
    // повторить рисунок на квадрат 600 мм (не меньше одного периода)
    const side = Math.max(600, Math.min(span[0], 1500));
    const out = document.createElement('canvas');
    out.width = 96;
    out.height = 96;
    const g = out.getContext('2d')!;
    const k = 96 / side;
    const pat = g.createPattern(cv, 'repeat');
    if (pat) {
      pat.setTransform(new DOMMatrix().scale((span[0] * k) / cv.width, (span[1] * k) / cv.height));
      g.fillStyle = pat;
      g.fillRect(0, 0, 96, 96);
      url = out.toDataURL('image/png');
    }
  }
  swatchCache.set(key, url);
  return url;
}
