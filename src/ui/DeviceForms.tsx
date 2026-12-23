// Вид прибора карточками (23.12.2026): лесенка, змеевик, М и П; секционный, панельный, вертикальный; шкафы и щиты разных размеров.
import { formPatch } from '../commands/pipeActions';
import { deviceFront, formOf, formsOf, outletsOf, type DeviceForm } from '../geometry/eng/deviceForms';
import { devicePorts } from '../geometry/eng/devicePorts';
import { RETURN_RING, SYSTEM_COLORS } from '../model/engCatalog';
import { pointBox } from '../model/pointSize';
import type { EngPoint } from '../model/types';

type Shaped = Pick<EngPoint, 'type'> & Partial<EngPoint>;
const INK = '#5b6470';

function FormThumb({ type, form }: { type: string; form: DeviceForm }) {
  const p = { type, height: 1000, ...formPatch(type, form.id) };
  const { w, lo, hi } = pointBox(p);
  const h = hi - lo;
  const ports = devicePorts(p);
  const [px, pz] = [Math.max(w / 2, ...ports.map((q) => Math.abs(q.x))) + 20, [Math.min(lo, ...ports.map((q) => q.z)) - 20, Math.max(hi, ...ports.map((q) => q.z)) + 20]];
  const k = Math.min(52 / (2 * px), 44 / (pz[1] - pz[0]));
  const X = (x: number) => 27 + x * k;
  const Y = (z: number) => 1 + (pz[1] - z) * k;
  const front = deviceFront(p, w, h);
  return (
    <svg viewBox="0 0 54 46" width="54" height="46" aria-hidden="true">
      {ports.map((q) => (
        <polyline key={q.key} points={`${X(q.fx)},${Y(q.fz)} ${X(q.x)},${Y(q.fz)} ${X(q.x)},${Y(q.z)}`} fill="none" stroke={SYSTEM_COLORS[q.system]} strokeWidth="1.5" />
      ))}
      {front.length ? (
        front.map((r, i) => <rect key={i} x={X(r.x0)} y={Y(lo + r.z1)} width={(r.x1 - r.x0) * k} height={(r.z1 - r.z0) * k} fill="#fff" stroke={INK} strokeWidth="0.7" />)
      ) : (
        <rect x={X(-w / 2)} y={Y(hi)} width={w * k} height={h * k} rx={type === 'boiler' && form.id !== 'flat' ? 5 : 1} fill="#fff" stroke={INK} />
      )}
      {/manifold/i.test(type) && Array.from({ length: outletsOf(p) }, (_, i) => <circle key={i} cx={X(((i + 0.5) / outletsOf(p) - 0.5) * w)} cy={Y((lo + hi) / 2)} r="1.8" fill="none" stroke={INK} />)}
      {ports.map((q) => (
        <circle key={q.key} cx={X(q.x)} cy={Y(q.z)} r="1.8" fill={SYSTEM_COLORS[q.system]} stroke={q.key === 'return' ? RETURN_RING : 'none'} />
      ))}
    </svg>
  );
}

export function DeviceForms({ p, onPick }: { p: Shaped; onPick: (id: string) => void }) {
  const list = formsOf(p.type);
  if (!list.length) return null;
  const now = formOf(p)?.id;
  return (
    <div className="field">
      <span className="field-label">Вид</span>
      <div className="glazing-presets form-presets" role="group" aria-label="Вид прибора">
        {list.map((f) => (
          <button key={f.id} className={f.id === now ? 'active' : ''} aria-pressed={f.id === now} title={`${f.name}: ${f.size.width}×${f.size.height} мм`} onClick={() => onPick(f.id)}>
            <FormThumb type={p.type} form={f} />
            {f.name}
          </button>
        ))}
      </div>
    </div>
  );
}
