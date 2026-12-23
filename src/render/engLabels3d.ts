// Подписи инженерии в 3D (22.12.2026): «Горячая», «Слив Ø50», «Радиатор» — табличкой над прибором, постоянного размера на экране.
// Соседние выводы — одной табличкой. За стеной и издалека табличек нет.
import * as THREE from 'three';
import { pointInPolygon } from '../geometry/polygon';
import { pointPos, pointSystem } from '../model/eng';
import { SYSTEM_COLORS } from '../model/engCatalog';
import { nicheOf, pointPlace } from '../model/pointNiche';
import { portsText } from '../geometry/eng/devicePorts';
import { pointBody, pointShort } from '../model/pointLook';
import type { EngPoint, Point, Variant } from '../model/types';

export interface EngLabel {
  /** Место, мм: план x, y и высота. */
  x: number;
  y: number;
  z: number;
  lines: { text: string; color: string }[];
}

/** Ближе этого приборы подписываются одной табличкой, мм. */
const NEAR = 220;
/** …если и по высоте рядом: табличка полотенцесушителя не забирает слив под ним. */
const NEAR_Z = 200;

/** Таблички для видимых точек; room — только этой комнаты. */
export function engLabels(v: Variant, points: EngPoint[], room?: Point[] | null): EngLabel[] {
  // слева направо, если смотреть на стену, — в том же порядке строки таблички
  const along = (p: EngPoint) => {
    const q = pointPos(v, p);
    const a = (q.rotation * Math.PI) / 180;
    return q.x * Math.cos(a) + q.y * Math.sin(a);
  };
  const out: (EngLabel & { n: number; rot: number })[] = [];
  for (const p of [...points].sort((a, b) => along(a) - along(b))) {
    const text = pointShort(p);
    if (!text) continue;
    const pos = pointPlace(v, p);
    const a = (pos.rotation * Math.PI) / 180;
    const front = 120 + (nicheOf(v, p)?.deep ?? 0);
    // чуть от стены в комнату: там и комната определяется, и табличка не прячется в стене
    const at = p.host ? { x: pos.x - Math.sin(a) * front, y: pos.y + Math.cos(a) * front } : { x: pos.x, y: pos.y };
    if (room && !pointInPolygon(at, room)) continue;
    const b = pointBody(p);
    const z = p.height + (b ? b.z0 + b.h : 40) + 60;
    const ports = portsText(p, String);
    const line = { text: ports ? `${text}, ${ports}` : text, color: SYSTEM_COLORS[pointSystem(p)] };
    const g = out.find((o) => o.rot === Math.round(pos.rotation) && Math.hypot(o.x - at.x, o.y - at.y) < NEAR && Math.abs(o.z - z) < NEAR_Z);
    if (!g) {
      out.push({ ...at, z, lines: [line], n: 1, rot: Math.round(pos.rotation) });
      continue;
    }
    g.x = (g.x * g.n + at.x) / (g.n + 1);
    g.y = (g.y * g.n + at.y) / (g.n + 1);
    g.z = Math.max(g.z, z);
    g.n++;
    if (!g.lines.some((l) => l.text === line.text)) g.lines.push(line);
  }
  return out.map(({ x, y, z, lines }) => ({ x, y, z, lines }));
}

const M = 0.001;
const FS = 12;
const LINE = 16;
/** Мельче этого (пикселей на метр) таблички не показываются. */
const MIN_PX = 55;

function sprite(l: EngLabel): THREE.Sprite {
  const k = 2;
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = `600 ${FS * k}px system-ui, "Segoe UI", sans-serif`;
  g.font = font;
  const w = Math.ceil(Math.max(...l.lines.map((x) => g.measureText(x.text).width)) / k) + 14;
  const h = l.lines.length * LINE + 6;
  c.width = w * k;
  c.height = h * k;
  g.font = font;
  g.fillStyle = 'rgba(255,255,255,0.93)';
  g.strokeStyle = 'rgba(60,68,80,0.35)';
  g.lineWidth = k;
  g.beginPath();
  g.roundRect(k / 2, k / 2, w * k - k, h * k - k, 5 * k);
  g.fill();
  g.stroke();
  g.textBaseline = 'middle';
  l.lines.forEach((x, i) => {
    g.fillStyle = x.color;
    g.fillText(x.text, 7 * k, (3 + LINE * (i + 0.5)) * k);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.center.set(0.5, 0);
  s.position.set(l.x * M, l.z * M, l.y * M);
  s.renderOrder = 20;
  s.raycast = () => {};
  s.userData.px = { w, h };
  return s;
}

/** Таблички на сцене: заменить набор и перед кадром подогнать размер и видимость. */
export function labelLayer(scene: THREE.Scene) {
  const group = new THREE.Group();
  scene.add(group);
  const clear = () => {
    for (const o of group.children) {
      const m = (o as THREE.Sprite).material;
      m.map?.dispose();
      m.dispose();
    }
    group.clear();
  };
  const ray = new THREE.Raycaster();
  return {
    set(labels: EngLabel[]) {
      clear();
      for (const l of labels) group.add(sprite(l));
    },
    /** walls — то, что закрывает табличку (стены, короба). */
    update(camera: THREE.Camera, height: number, walls: () => THREE.Object3D[]) {
      if (!group.children.length) return;
      const solid = walls();
      const dir = camera.getWorldDirection(new THREE.Vector3());
      for (const o of group.children) {
        const to = o.position.clone().sub(camera.position);
        const depth = to.dot(dir);
        let px = 0;
        if (camera instanceof THREE.PerspectiveCamera) {
          px = depth > 0.05 ? height / (2 * Math.tan((camera.fov * Math.PI) / 360) * depth) : 0;
          ray.set(camera.position, to.clone().normalize());
          ray.far = to.length() - 0.02;
        } else if (camera instanceof THREE.OrthographicCamera) {
          px = (height * camera.zoom) / (camera.top - camera.bottom);
          ray.set(o.position.clone().addScaledVector(dir, -60), dir);
          ray.far = 59.98;
        }
        ray.near = 0;
        o.visible = px >= MIN_PX && !ray.intersectObjects(solid, false).length;
        const { w, h } = o.userData.px as { w: number; h: number };
        if (px) o.scale.set(w / px, h / px, 1);
      }
    },
    dispose() {
      clear();
      scene.remove(group);
    },
  };
}
