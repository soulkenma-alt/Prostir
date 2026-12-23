// «Техника и монтаж» у встраиваемого прибора: габарит прибора и требуемая ниша отдельно, источник данных,
// свои параметры (зазоры, вентиляция, двери, крепление фасада), «Моя техника», статус в нише.
// Не заданное — «не задано», не 0.
import { isFreestandingFridge } from '../../model/fridgeFit';
import { useEffect, useState } from 'react';
import { applyLibraryAppliance, fridgeFronts, setInstall, setStorageOnly } from '../../commands/applianceActions';
import { applianceLabel, loadMyAppliances, saveMyAppliances, upsertAppliance } from '../../io/myAppliances';
import {
  CATEGORY_NAMES,
  EVIDENCE_NAMES,
  INSTALL_NAMES,
  SIDE_NAMES,
  installSpecOf,
  userSpecFrom,
  type ApplianceInstallSpec,
  type ClearSide,
  type Dims3,
  type Evidence,
  type FitResult,
  type Installation,
} from '../../model/appliance';
import { getActiveVariant, uid } from '../../model/factory';
import { hostNiche, nicheFit } from '../../model/niches';
import type { FurnitureItem } from '../../model/types';
import { askConfirm, flash, useEditor } from '../../store/editor';
import { OptNumberField, Section, TextField } from '../fields';

const EVIDENCE_SHORT: Record<Evidence, string> = {
  'generic-example': 'пример',
  'user-supplied': 'мои данные',
  'verified-manual': 'по инструкции',
  unknown: 'неизвестно',
};

const dims = (d: Partial<Dims3> | null | undefined) => (['width', 'height', 'depth'] as const).map((k) => (d?.[k] === undefined ? 'не задано' : `${Math.round(d[k]!)}`)).join(' × ');

/** Статус прибора в нише: зелёный только при подтверждённых данных и всех известных условиях. */
export function FitStatusLine({ fit }: { fit: FitResult }) {
  const cls = fit.status === 'invalid' ? 'fit-bad' : fit.status === 'valid' ? 'fit-ok' : 'fit-warn';
  return (
    <div className={`fit-status ${cls}`} role="status">
      <b>{fit.status === 'invalid' ? 'Не помещается' : fit.status === 'valid' ? 'Помещается по данным прибора' : 'По габаритам помещается, монтаж не подтверждён'}</b>
      {fit.problems.length > 0 && (
        <ul>
          {fit.problems.map((p) => (
            <li key={p.text}>{p.text}</li>
          ))}
        </ul>
      )}
      {fit.status !== 'invalid' && fit.unverified.length > 0 && (
        <ul>
          {fit.unverified.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AppliancePanel({ f }: { f: FurnitureItem }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const [lib, setLib] = useState<ApplianceInstallSpec[]>([]);
  useEffect(() => {
    void loadMyAppliances().then(setLib);
  }, []);
  const s = installSpecOf(f);
  if (!s) return null;
  const own = !!f.install;
  const hn = hostNiche(v, f);
  const fit = hn ? nicheFit(f, hn.g) : null;
  const put = (patch: Partial<ApplianceInstallSpec>, label: string) => setInstall(f.id, { ...(f.install ?? userSpecFrom(f, uid())), ...patch }, label);
  const nicheVal = (k: keyof Dims3, which: 'nicheMin' | 'nicheMax') => (v2: number | undefined) => put({ [which]: { ...(s[which] ?? {}), [k]: v2 } }, 'Ниша прибора');
  const setEvidence = (e: Evidence) => {
    if (e === 'generic-example') {
      const back = () => setInstall(f.id, undefined, 'Данные техники: пример');
      if (own) askConfirm('Вернуть пример редактора?', 'Свои данные прибора будут убраны. Отменить можно Ctrl+Z.', back, 'Вернуть пример');
      else back();
      return;
    }
    setInstall(f.id, { ...(f.install ?? userSpecFrom(f, uid())), evidence: e }, 'Источник данных техники');
  };
  const saveToLib = async () => {
    const rec: ApplianceInstallSpec = {
      ...(f.install ?? userSpecFrom(f, uid())),
      body: { width: f.width, height: f.height, depth: f.depth },
    };
    const next = upsertAppliance(lib, rec);
    setLib(next);
    try {
      await saveMyAppliances(next);
      if (!f.install) setInstall(f.id, rec, 'Данные техники');
      flash(`Сохранено в «Мою технику»: ${applianceLabel(rec)}`);
    } catch {
      flash('Не удалось сохранить «Мою технику» в браузере');
    }
  };
  const fridge = s.category === 'fridge' || s.category === 'fridge-freezer';
  const machine = s.category === 'washer' || s.category === 'dryer';
  return (
    <>
      {/* «Не помещается» — критично: видно и при закрытом разделе (ТЗ «Регрессии» §13.9) */}
      {fit?.status === 'invalid' && <FitStatusLine fit={fit} />}
      <Section title="Техника и монтаж" summary={fit ? (fit.status === 'valid' ? 'помещается по данным' : fit.status === 'invalid' ? 'не помещается' : 'монтаж не подтверждён') : undefined}>
        {fit && fit.status !== 'invalid' && <FitStatusLine fit={fit} />}
        <label className="check">
          <input type="checkbox" checked={!!f.storageOnly} onChange={(e) => setStorageOnly(f.id, e.target.checked)} />
          <span>Только хранение (не включается)</span>
        </label>
        {f.storageOnly && <p className="muted small">Прибор здесь только хранится: розетка, вентиляция и воздушные зазоры не проверяются — только габарит.</p>}
        <div className="kv small">
          <span>Тип</span>
          <b>
            {CATEGORY_NAMES[s.category]}, {INSTALL_NAMES[s.installation]}
          </b>
          <span>Габарит прибора</span>
          <b>
            {Math.round(f.width)} × {Math.round(f.height)} × {Math.round(f.depth)} мм
          </b>
          <span>Требуемая ниша</span>
          <b>
            {dims(s.nicheMin)}
            {s.nicheMin ? ' мм' : ''}
            {s.evidence === 'generic-example' && s.nicheMin ? ' (пример)' : ''}
          </b>
          {hn && (
            <>
              <span>Ниша в шкафу</span>
              <b>
                {Math.round(hn.g.x1 - hn.g.x0)} × {Math.round(hn.g.z1 - hn.g.z0)} × {Math.round(hn.g.bodyDepth)} мм
              </b>
            </>
          )}
        </div>
        <div className="field">
          <span className="field-label">Откуда данные</span>
          <div className="segmented wrap" role="radiogroup" aria-label="Источник данных техники">
            {(['generic-example', 'user-supplied', 'verified-manual'] as const).map((e) => (
              <button key={e} role="radio" aria-checked={s.evidence === e} className={s.evidence === e ? 'active' : ''} onClick={() => setEvidence(e)}>
                {EVIDENCE_SHORT[e]}
              </button>
            ))}
          </div>
          <p className="muted small">Сейчас: {EVIDENCE_NAMES[s.evidence]}.</p>
          {!own && <p className="muted small">Пример редактора — только для предварительного планирования. Введите данные из инструкции своей модели, чтобы проверка была точной.</p>}
        </div>
        {lib.length > 0 && (
          <label className="field">
            <span className="field-label">Из «Моей техники»</span>
            <select
              value=""
              onChange={(e) => {
                const rec = lib.find((x) => x.applianceId === e.target.value);
                if (rec) applyLibraryAppliance(f.id, rec);
              }}
            >
              <option value="">— выбрать модель —</option>
              {lib.map((x) => (
                <option key={x.applianceId} value={x.applianceId}>
                  {applianceLabel(x)}
                </option>
              ))}
            </select>
          </label>
        )}
        {own && (
          <>
            <TextField label="Производитель" value={s.manufacturer ?? ''} onCommit={(manufacturer) => put({ manufacturer: manufacturer || undefined }, 'Производитель')} />
            <TextField label="Модель" value={s.model ?? ''} onCommit={(model) => put({ model: model || undefined }, 'Модель')} />
            <TextField label="Ссылка на инструкцию" value={s.referenceUrl ?? ''} onCommit={(referenceUrl) => put({ referenceUrl: referenceUrl || undefined }, 'Ссылка на инструкцию')} />
            <label className="field">
              <span className="field-label">Встраивание</span>
              <select value={s.installation} onChange={(e) => put({ installation: e.target.value as Installation }, 'Встраивание')}>
                {(Object.keys(INSTALL_NAMES) as Installation[]).map((k) => (
                  <option key={k} value={k}>
                    {INSTALL_NAMES[k]}
                  </option>
                ))}
              </select>
            </label>
            <span className="field-label">Требуемая ниша, наименьшая — по паспорту прибора</span>
            <div className="dims3">
              <OptNumberField label="Ширина" value={s.nicheMin?.width} suffix="мм" decimals={0} onCommit={nicheVal('width', 'nicheMin')} />
              <OptNumberField label="Высота" value={s.nicheMin?.height} suffix="мм" decimals={0} onCommit={nicheVal('height', 'nicheMin')} />
              <OptNumberField label="Глубина" value={s.nicheMin?.depth} suffix="мм" decimals={0} onCommit={nicheVal('depth', 'nicheMin')} />
            </div>
            <details className="more">
              <summary>Наибольшая ниша, зазоры, вентиляция</summary>
              <div className="dims3">
                <OptNumberField label="Ниша не шире" value={s.nicheMax?.width} suffix="мм" decimals={0} onCommit={nicheVal('width', 'nicheMax')} />
                <OptNumberField label="не выше" value={s.nicheMax?.height} suffix="мм" decimals={0} onCommit={nicheVal('height', 'nicheMax')} />
                <OptNumberField label="не глубже" value={s.nicheMax?.depth} suffix="мм" decimals={0} onCommit={nicheVal('depth', 'nicheMax')} />
              </div>
              <span className="field-label">Зазоры вокруг прибора</span>
              <div className="dims3">
                {(['left', 'right', 'top', 'rear', 'bottom', 'front'] as ClearSide[]).map((k) => (
                  <OptNumberField
                    key={k}
                    label={SIDE_NAMES[k]}
                    value={s.clearance?.[k]}
                    suffix="мм"
                    decimals={0}
                    onCommit={(x) => put({ clearance: { ...(s.clearance ?? {}), [k]: x } }, 'Зазор прибора')}
                  />
                ))}
              </div>
              <div className="dims3">
                <OptNumberField
                  label="Вентиляция: вход"
                  value={s.ventilation?.inletAreaCm2}
                  suffix="см²"
                  decimals={0}
                  onCommit={(x) =>
                    put(
                      {
                        ventilation: {
                          ...(s.ventilation ?? {}),
                          inletAreaCm2: x,
                        },
                      },
                      'Вентиляция',
                    )
                  }
                />
                <OptNumberField
                  label="выход"
                  value={s.ventilation?.outletAreaCm2}
                  suffix="см²"
                  decimals={0}
                  onCommit={(x) =>
                    put(
                      {
                        ventilation: {
                          ...(s.ventilation ?? {}),
                          outletAreaCm2: x,
                        },
                      },
                      'Вентиляция',
                    )
                  }
                />
              </div>
              <TextField
                label="Путь воздуха (цоколь, сзади, сверху…)"
                value={s.ventilation?.route ?? ''}
                onCommit={(route) =>
                  put(
                    {
                      ventilation: {
                        ...(s.ventilation ?? {}),
                        route: route || undefined,
                      },
                    },
                    'Вентиляция',
                  )
                }
              />
            </details>
            {(fridge || s.category === 'dishwasher' || s.category === 'oven' || s.category === 'microwave') && (
              <details className="more" open={fridge}>
                <summary>Двери прибора и фасад</summary>
                <label className="field" hidden={isFreestandingFridge(f)}>
                  <span className="field-label">Петли двери прибора</span>
                  <select
                    value={s.door?.hinge ?? ''}
                    onChange={(e) =>
                      put(
                        {
                          door: {
                            ...(s.door ?? {}),
                            hinge: (e.target.value || undefined) as 'left' | 'right' | 'reversible' | undefined,
                          },
                        },
                        'Петли прибора',
                      )
                    }
                  >
                    <option value="">не задано</option>
                    <option value="left">слева</option>
                    <option value="right">справа</option>
                    <option value="reversible">перевешиваются</option>
                  </select>
                </label>
                {fridge && (
                  <label className="field">
                    <span className="field-label">Двери прибора</span>
                    <select
                      value={s.door?.layout ?? ''}
                      onChange={(e) =>
                        put(
                          {
                            door: {
                              ...(s.door ?? {}),
                              layout: (e.target.value || undefined) as 'single' | 'top-bottom' | 'side-by-side' | undefined,
                            },
                          },
                          'Двери прибора',
                        )
                      }
                    >
                      <option value="">не задано</option>
                      <option value="single">одна</option>
                      <option value="top-bottom">две: одна над другой</option>
                      <option value="side-by-side">две рядом (Side-by-Side)</option>
                    </select>
                  </label>
                )}
                {s.door?.layout === 'top-bottom' && (
                  <OptNumberField
                    label="Граница дверей от низа прибора"
                    value={s.door.split}
                    suffix="мм"
                    decimals={0}
                    onCommit={(split) => put({ door: { ...(s.door ?? {}), split } }, 'Граница дверей прибора')}
                  />
                )}
                {s.installation !== 'freestanding' && (
                  <label className="field">
                    <span className="field-label">Крепление мебельного фасада</span>
                    <select
                      value={s.door?.frontMount ?? 'unknown'}
                      onChange={(e) =>
                        put(
                          {
                            door: {
                              ...(s.door ?? {}),
                              frontMount: e.target.value as 'door-on-door' | 'sliding-rail' | 'none' | 'unknown',
                            },
                          },
                          'Крепление фасада',
                        )
                      }
                    >
                      <option value="unknown">не задано</option>
                      <option value="door-on-door">фасад на дверь прибора</option>
                      <option value="sliding-rail">скользящее (направляющая)</option>
                      <option value="none">без мебельного фасада</option>
                    </select>
                  </label>
                )}
                <OptNumberField
                  label="Наименьший угол открывания"
                  value={s.door?.minOpeningAngleDeg}
                  suffix="°"
                  decimals={0}
                  onCommit={(x) => put({ door: { ...(s.door ?? {}), minOpeningAngleDeg: x } }, 'Угол открывания')}
                />
              </details>
            )}
            {machine && (
              <label className="field">
                <span className="field-label">Колонна (одна машина над другой)</span>
                <select
                  value={s.stack?.allowed === undefined ? '' : s.stack.allowed ? 'yes' : 'no'}
                  onChange={(e) =>
                    put(
                      {
                        stack: {
                          ...(s.stack ?? {}),
                          allowed: e.target.value === '' ? undefined : e.target.value === 'yes',
                        },
                      },
                      'Колонна машин',
                    )
                  }
                >
                  <option value="">не проверено</option>
                  <option value="yes">разрешена инструкцией (с комплектом креплений)</option>
                  <option value="no">не разрешена</option>
                </select>
              </label>
            )}
          </>
        )}
        <div className="row-btns">
          <button className="small-btn" onClick={() => void saveToLib()} title="Сохранить данные этой модели в браузере — для других проектов">
            В «Мою технику»
          </button>
          {hn && s.door?.layout === 'top-bottom' && s.door.split !== undefined && (
            <button className="small-btn" onClick={() => fridgeFronts(f.id)} title="Две двери шкафа по границе дверей прибора (обе закреплены); антресоль сверху остаётся отдельной">
              Фасады по дверям прибора
            </button>
          )}
        </div>
      </Section>
    </>
  );
}
