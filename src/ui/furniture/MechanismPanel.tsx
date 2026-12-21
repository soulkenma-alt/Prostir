// «Наполнение» углового шкафа → механизм: вид (неподходящие — с причиной, не выбираются), уровни, сторона доступа,
// паспорт производителя, статус и посчитанные величины. Паспорт не заполняется за пользователя.
import { setAccessSide, setMechanism, setMechanismLevels, updatePassport, mechanismRefusal } from '../../commands/mechanismActions';
import { accessSide, mechanismGeom } from '../../geometry/kitchen/mechanism';
import type { CabinetSpec } from '../../model/cabinet';
import { cornerKindOf, MECH_NAMES, mechanismCompat, STATUS_TEXT, type MechanismKind } from '../../model/cornerMechanism';
import type { FurnitureItem } from '../../model/types';
import { Check, NumberField, OptNumberField, TextField } from '../fields';

const KINDS: MechanismKind[] = ['carousel', 'lemans', 'magic', 'drawers'];

export function MechanismPanel({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const kind = cornerKindOf(c);
  if (!kind) return null;
  const m = c.mechanism;
  const g = m ? mechanismGeom(f, c) : null;
  const side = accessSide(c);
  const pp = m?.passport ?? {};
  const put = (patch: Parameters<typeof updatePassport>[1]) => updatePassport(f.id, patch);
  const fitting = KINDS.filter((k) => !mechanismCompat(k, c));
  const other = KINDS.filter((k) => mechanismCompat(k, c));
  return (
    <div className="field mech-panel" data-tour="mechanism">
      <span className="field-label">Угловой механизм</span>
      <select value={m?.kind ?? ''} aria-label="Угловой механизм" onChange={(e) => setMechanism(f.id, (e.target.value || null) as MechanismKind | null)}>
        <option value="">нет — обычные полки</option>
        {fitting.map((k) => (
          <option key={k} value={k}>
            {MECH_NAMES[k]}
          </option>
        ))}
      </select>
      {!m && fitting.length > 0 && (
        <p className="muted small">Механизм заменяет полки углового пространства; размеры шкафа и закрепления не меняются. Полки сохраняются и вернутся, если механизм снять.</p>
      )}
      {other.length > 0 && (
        <details className="muted small">
          <summary>Не подходят к этому корпусу ({other.length})</summary>
          {other.map((k) => (
            <p key={k}>
              <b>{MECH_NAMES[k]}</b>: {mechanismCompat(k, c)}
            </p>
          ))}
        </details>
      )}
      {!m &&
        fitting.map(
          (k) =>
            mechanismRefusal(f.id, k) && (
              <p key={k} className="muted small">
                {MECH_NAMES[k]}: {mechanismRefusal(f.id, k)}
              </p>
            ),
        )}
      {m && g && (
        <>
          <p className={g.status === 'confirmed' ? 'small' : 'warn-text small'}>
            {g.status === 'confirmed' ? '✓ ' : '⚠ '}
            {STATUS_TEXT[g.status]}
          </p>
          {g.conflicts.map((t, i) => (
            <p key={i} className="warn-text small">
              ✕ {t}. Механизм в этом корпусе не работает и не показан.
            </p>
          ))}
          {m.kind !== 'drawers' && (
            <NumberField label={m.kind === 'carousel' ? 'Полок карусели' : 'Уровней (пар полок/корзин)'} value={m.levels} suffix="шт" decimals={0} onCommit={(n) => setMechanismLevels(f.id, n)} />
          )}
          {side && (
            <div className="field">
              <span className="field-label">Сторона доступа (проём)</span>
              <div className="segmented wrap" role="radiogroup" aria-label="Сторона доступа">
                {(['left', 'right'] as const).map((s) => (
                  <button key={s} role="radio" aria-checked={side === s} className={side === s ? 'active' : ''} onClick={() => side !== s && setAccessSide(f.id, s)}>
                    {s === 'left' ? 'слева' : 'справа'}
                  </button>
                ))}
              </div>
              <p className="muted small">Глухая часть — с другой стороны; дверь, механизм и проверка открывания меняются вместе.</p>
            </div>
          )}
          <table className="mech-values small">
            <tbody>
              {g.values.map((v) => (
                <tr key={v.label}>
                  <td>{v.label}</td>
                  <td>{v.value} мм</td>
                  <td className="muted">{v.passport ? `паспорт: ${v.passport}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {g.travelApprox && m.kind !== 'carousel' && <p className="muted small">Ход в 3D и в проверках — приблизительный (нет вылета по паспорту); монтаж этим не подтверждается.</p>}
          <details className="mech-passport" open={g.status !== 'confirmed'}>
            <summary>Паспорт производителя</summary>
            <p className="muted small">Значения — из инструкции или с сайта производителя для конкретной модели. Пустое поле — неизвестно (программа не подставляет своих чисел).</p>
            <TextField label="Производитель" value={pp.maker ?? ''} onCommit={(maker) => put({ maker: maker || undefined })} />
            <TextField label="Модель / серия" value={pp.model ?? ''} onCommit={(model) => put({ model: model || undefined })} />
            <TextField label="Источник данных" value={pp.source ?? ''} onCommit={(source) => put({ source: source || undefined })} />
            {(m.kind === 'lemans' || m.kind === 'magic') && (
              <>
                <OptNumberField label="Ширина проёма от" value={pp.openingMin} suffix="мм" decimals={0} onCommit={(openingMin) => put({ openingMin })} />
                <OptNumberField label="Ширина проёма до" value={pp.openingMax} suffix="мм" decimals={0} onCommit={(openingMax) => put({ openingMax })} />
                <OptNumberField label="Вылет из проёма" value={pp.travel} suffix="мм" decimals={0} onCommit={(travel) => put({ travel })} />
                <OptNumberField label="Угол открывания двери не меньше" value={pp.doorAngleMin} suffix="°" decimals={0} onCommit={(doorAngleMin) => put({ doorAngleMin })} />
              </>
            )}
            {m.kind === 'carousel' && <OptNumberField label="Диаметр полок" value={pp.diameter} suffix="мм" decimals={0} onCommit={(diameter) => put({ diameter })} />}
            {m.kind === 'drawers' && <OptNumberField label="Вылет ящика" value={pp.travel} suffix="мм" decimals={0} onCommit={(travel) => put({ travel })} />}
            <OptNumberField label="Монтажная глубина от" value={pp.depthMin} suffix="мм" decimals={0} onCommit={(depthMin) => put({ depthMin })} />
            <OptNumberField label="Высота в свету от" value={pp.heightMin} suffix="мм" decimals={0} onCommit={(heightMin) => put({ heightMin })} />
            <OptNumberField label="Высота в свету до" value={pp.heightMax} suffix="мм" decimals={0} onCommit={(heightMax) => put({ heightMax })} />
            <OptNumberField label="Ширина корпуса от" value={pp.widthMin} suffix="мм" decimals={0} onCommit={(widthMin) => put({ widthMin })} />
            <OptNumberField label="Ширина корпуса до" value={pp.widthMax} suffix="мм" decimals={0} onCommit={(widthMax) => put({ widthMax })} />
            <Check label="Сверено с документацией производителя" checked={!!pp.confirmed} onChange={(confirmed) => put({ confirmed: confirmed || undefined })} />
          </details>
        </>
      )}
    </div>
  );
}
