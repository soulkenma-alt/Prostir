// Пипетка и валик в правой панели «Отделки» (ТЗ 29.11.2026, п. 47–48): включить, что сейчас в кисти, шаблоны валика
// (свои, в браузере; в файл / из файла). Логика — commands/brushActions.ts.
import { useState } from 'react';
import { Icon } from './icons';
import { deleteRollerTemplate, exportRoller, importRoller, saveLookTemplate, startPipette, startRoller, stopBrush } from '../commands/brushActions';
import { materialDef } from '../model/materials';
import { materialSwatch } from '../render/textures';
import { useEditor } from '../store/editor';
import type { RollerTemplate } from '../io/rollerTemplates';

function Swatch({ color, material }: { color?: string; material?: string }) {
  const sw = material ? materialSwatch(material) : undefined;
  return <span className="mat-swatch mini" style={{ backgroundColor: color ?? materialDef(material)?.color ?? '#ccc', backgroundImage: sw ? `url(${sw})` : undefined }} aria-hidden />;
}

const tplLook = (t: RollerTemplate) => (t.kind === 'look' ? t.look : { material: t.cabinet.facadeMaterial, color: t.cabinet.facadeColor });

export function BrushBar() {
  const brush = useEditor((s) => s.brush);
  const list = useEditor((s) => s.rollerTemplates);
  const [open, setOpen] = useState(false);
  return (
    <div className="brush-bar">
      <div className="brush-row">
        <button
          aria-pressed={brush?.kind === 'pipette'}
          className={brush?.kind === 'pipette' ? 'active' : ''}
          onClick={() => (brush?.kind === 'pipette' ? stopBrush() : startPipette())}
          title="Взять цвет у объекта и класть его кликами подряд (Esc / правая кнопка мыши — закончить)"
        >
          💧 Пипетка
        </button>
        <button className={brush?.kind === 'roller' || open ? 'active' : ''} onClick={() => setOpen((x) => !x)} aria-expanded={open} title="Шаблоны отделки: кликами подряд на объекты">
          🖌 Валик ({list.length}) ▾
        </button>
      </div>
      {brush && (
        <div className="brush-now small">
          {brush.kind === 'pipette' ? (
            brush.look ? (
              <>
                <Swatch color={brush.look.color} material={brush.look.material} /> Кладу: <b>{brush.label}</b>
                <button className="small-btn" onClick={() => saveLookTemplate(brush.look!, brush.look!.color ?? 'Цвет')}>
                  В валик
                </button>
                <button className="small-btn" onClick={startPipette} title="Взять другой цвет">
                  Взять другой
                </button>
              </>
            ) : (
              <>Пипетка: кликните объект, чей цвет взять.</>
            )
          ) : (
            <>
              <Swatch {...tplLook(brush.template)} /> Валик: <b>{brush.template.name}</b>
            </>
          )}
          <span className="muted"> · Esc / правая кнопка мыши — закончить</span>
          <button className="small-btn" onClick={stopBrush}>
            Стоп
          </button>
        </div>
      )}
      {open && (
        <div className="roller-list">
          {!list.length && <p className="muted small">Шаблонов пока нет. Сохраните: цвет пипетки — «В валик», отделку шкафа — кнопкой «Отделку шкафа — в валик» в его свойствах.</p>}
          {list.map((t) => (
            <div key={t.id} className={`roller-item ${brush?.kind === 'roller' && brush.template.id === t.id ? 'active' : ''}`}>
              <button
                className="roller-pick"
                onClick={() => startRoller(t)}
                title={t.kind === 'cabinet' ? 'Отделка шкафа: корпус, фасады, детали, ручки — на любой шкаф' : 'Вид поверхности: на деталь, фасад, столешницу, предмет'}
              >
                <Swatch {...tplLook(t)} />
                <span>{t.name}</span>
                <span className="muted small">{t.kind === 'cabinet' ? 'шкаф' : 'поверхность'}</span>
              </button>
              <button className="small-btn" onClick={() => deleteRollerTemplate(t.id)} aria-label={`Удалить шаблон ${t.name}`} title="Удалить шаблон">
                <Icon name="close" size={16} />
              </button>
            </div>
          ))}
          <div className="brush-row">
            <button className="small-btn" onClick={() => void exportRoller()}>
              В файл…
            </button>
            <button className="small-btn" onClick={() => void importRoller()}>
              Из файла…
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
