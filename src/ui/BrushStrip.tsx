// Строка над планом, пока включена кисть / пипетка / валик (разбор «Отделки», этап 3): что кладётся, откуда взято, «Стоп».
// Видна в 2D, 3D и развёртке — выход из режима всегда под рукой (и на телефоне).
import { Paintbrush, Pipette } from 'lucide-react';
import { saveLookTemplate, stopBrush } from '../commands/brushActions';
import { materialDef } from '../model/materials';
import { useEditor } from '../store/editor';

export function BrushStrip() {
  const brush = useEditor((s) => s.brush);
  if (!brush) return null;
  const look = brush.kind === 'pipette' ? brush.look : brush.template.kind === 'look' ? brush.template.look : { color: brush.template.cabinet.facadeColor, material: brush.template.cabinet.facadeMaterial };
  const color = look?.color ?? (look?.material ? materialDef(look.material)?.color : undefined);
  return (
    <div className="brush-strip" role="status" aria-label="Нанесение">
      {brush.kind === 'pipette' && !brush.look ? (
        <>
          <Pipette size={16} aria-hidden />
          <span>
            <b>Пипетка</b> · щёлкните стену, шкаф или столешницу — возьму цвет
          </span>
        </>
      ) : (
        <>
          <Paintbrush size={16} aria-hidden />
          <b>{brush.kind === 'roller' ? 'Валик' : 'Нанесение'}</b>
          <span className="brush-strip-sw" style={{ background: color ?? '#ccc' }} aria-hidden />
          <span className="brush-strip-text">
            {brush.kind === 'roller' ? `«${brush.template.name}»` : (look?.color ?? '').toUpperCase()}
            {brush.kind === 'pipette' && brush.source ? <span className="muted"> · взят {brush.source}</span> : null}
            <span className="muted"> · щёлкайте по объектам</span>
          </span>
          {brush.kind === 'pipette' && brush.look && (
            <button className="small-btn" onClick={() => saveLookTemplate(brush.look!, brush.look!.color ?? 'Цвет')} title="Сохранить этот цвет шаблоном валика">
              В шаблон
            </button>
          )}
        </>
      )}
      <button className="brush-strip-stop" onClick={stopBrush} title="Выключить (Esc / правая кнопка мыши)">
        Стоп
      </button>
    </div>
  );
}
