import { useState } from 'react';
import { finishList } from '../commands/finishOptionActions';
import { getActiveVariant } from '../model/factory';
import { Icon } from './icons';
import { saveGenerated } from '../io/projectFile';
import { defaultExportLayers, EXPORT_LAYER_NAMES, EXPORT_PRESETS, presetOptions, exportMetrics, MAX_SIDE, renderPng, type ExportLayers, type PngOptions } from '../render/exportPng';
import { Check } from './fields';
import { flash, useEditor } from '../store/editor';
import { useDismiss } from './popup';

const SCALES = [20, 25, 50, 100, 200];
const DPIS = [150, 300, 600];
const WIDTHS = [2000, 4000, 8000];

/** Окно «Экспорт PNG»: масштаб и DPI или ширина в пикселях, с размерами или без, фон. */
export function ExportPngDialog() {
  const open = useEditor((s) => s.exportOpen);
  return open ? <ExportPngBody /> : null;
}

/** Последние выбранные настройки — на время работы с редактором. */
let lastOptions: Omit<PngOptions, 'layers'> | null = null;

function ExportPngBody() {
  const project = useEditor((s) => s.project);
  const [o, setO] = useState<PngOptions>(() => ({
    ...(lastOptions ?? { mode: 'scale', scaleDen: 50, dpi: 300, widthPx: 4000, roomColors: 'color', grayscale: false, background: 'white' }),
    layers: defaultExportLayers(project),
  }));
  const [busy, setBusy] = useState(false);
  const close = () => useEditor.setState({ exportOpen: false });
  useDismiss(true, close);
  const set = (p: Partial<PngOptions>) => {
    const next = { ...o, ...p };
    lastOptions = next;
    setO(next);
  };
  const setLayer = (k: keyof ExportLayers, on: boolean) => set({ layers: { ...o.layers, [k]: on }, ...(k === 'furniture' && !on ? { fade: undefined } : {}) });
  const m = exportMetrics(project, o);
  const fin = finishList(getActiveVariant(project));
  const tooBig = !!m && (m.width > MAX_SIDE || m.height > MAX_SIDE);
  const save = async () => {
    setBusy(true);
    try {
      const base = project.name.trim().replace(/[\/:*?"<>|]+/g, '_') || 'planirovka';
      const name = await saveGenerated(`${base}.png`, 'image/png', '.png', 'Картинка PNG', () => renderPng(useEditor.getState().project, o));
      if (name) {
        flash(`Сохранено: ${name}`);
        close();
      }
    } catch (e) {
      flash(`Не удалось сохранить PNG: ${e instanceof Error ? e.message : 'ошибка'}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog export-dialog" role="dialog" aria-modal="true" aria-label="Экспорт плана в PNG">
        <div className="flyout-head">
          <h3>Экспорт плана в PNG</h3>
          <button className="icon-btn" onClick={close} title="Закрыть (Esc)" aria-label="Закрыть">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="props">
          <div className="segmented">
            <button aria-pressed={!!(o.mode === 'scale')} className={o.mode === 'scale' ? 'active' : ''} onClick={() => set({ mode: 'scale' })}>
              по масштабу
            </button>
            <button aria-pressed={!!(o.mode === 'width')} className={o.mode === 'width' ? 'active' : ''} onClick={() => set({ mode: 'width' })}>
              по ширине в пикселях
            </button>
          </div>
          {o.mode === 'scale' ? (
            <>
              <div className="field">
                <span className="field-label">Масштаб</span>
                <div className="segmented wrap">
                  {SCALES.map((s) => (
                    <button aria-pressed={!!(o.scaleDen === s)} key={s} className={o.scaleDen === s ? 'active' : ''} onClick={() => set({ scaleDen: s })}>
                      1:{s}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="field-label">Разрешение</span>
                <div className="segmented">
                  {DPIS.map((d) => (
                    <button aria-pressed={!!(o.dpi === d)} key={d} className={o.dpi === d ? 'active' : ''} onClick={() => set({ dpi: d })}>
                      {d} dpi
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="field">
              <span className="field-label">Ширина картинки</span>
              <div className="segmented wrap">
                {WIDTHS.map((w) => (
                  <button aria-pressed={!!(o.widthPx === w)} key={w} className={o.widthPx === w ? 'active' : ''} onClick={() => set({ widthPx: w })}>
                    {w} px
                  </button>
                ))}
                <input
                  type="number"
                  className="px-input"
                  min={300}
                  max={MAX_SIDE}
                  value={o.widthPx}
                  onChange={(e) => set({ widthPx: Math.max(300, Math.min(MAX_SIDE, Number(e.target.value) || 300)) })}
                />
              </div>
            </div>
          )}
          <div className="field">
            <span className="field-label">Набор одной кнопкой</span>
            <div className="segmented wrap">
              {EXPORT_PRESETS.map((p) => (
                <button key={p.id} title={p.hint} onClick={() => set(presetOptions(p.id))}>
                  {p.name}
                </button>
              ))}
            </div>
            <p className="muted small">Набор отмечает галочки ниже — их можно поправить.</p>
          </div>
          <div className="field">
            <span className="field-label">Что сохранить</span>
            {(Object.keys(EXPORT_LAYER_NAMES) as (keyof ExportLayers)[])
              .filter((k) => k !== 'underlay' || project.underlay)
              .map((k) => (
                <Check key={k} label={EXPORT_LAYER_NAMES[k]} checked={o.layers[k]} onChange={(on) => setLayer(k, on)} />
              ))}
            {o.layers.furniture && (
              <div className="segmented wrap" title="Мебель фоном — чтобы были видны точки электрики или сантехника">
                {(
                  [
                    [undefined, 'мебель обычная'],
                    ['all', 'бледная'],
                    ['nonPlumbing', 'бледная, кроме сантехники'],
                  ] as const
                ).map(([k, label]) => (
                  <button key={label} aria-pressed={o.fade === k} className={o.fade === k ? 'active' : ''} onClick={() => set({ fade: k })}>
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="field">
            <span className="field-label">Цвета комнат</span>
            <div className="segmented">
              <button aria-pressed={!!(o.roomColors === 'color')} className={o.roomColors === 'color' ? 'active' : ''} onClick={() => set({ roomColors: 'color' })} disabled={!o.layers.roomFill}>
                цветные по типу
              </button>
              <button aria-pressed={!!(o.roomColors === 'white')} className={o.roomColors === 'white' ? 'active' : ''} onClick={() => set({ roomColors: 'white' })} disabled={!o.layers.roomFill}>
                белые
              </button>
            </div>
            <Check label="Чёрно-белая картинка" checked={o.grayscale} onChange={(grayscale) => set({ grayscale })} />
          </div>
          <div className="field">
            <span className="field-label">Фон</span>
            <div className="segmented">
              <button aria-pressed={!!(o.background === 'white')} className={o.background === 'white' ? 'active' : ''} onClick={() => set({ background: 'white' })}>
                белый
              </button>
              <button aria-pressed={!!(o.background === 'transparent')} className={o.background === 'transparent' ? 'active' : ''} onClick={() => set({ background: 'transparent' })}>
                прозрачный
              </button>
            </div>
          </div>
          <div className="png-summary small">
            <div>
              <b>В картинке:</b> {getActiveVariant(project).name}
              {o.layers.finish ? ` · отделка «${fin.list.find((x) => x.id === fin.active)?.name ?? ''}»` : ' · без отделки'}
            </div>
            <div className="muted">Слои: {(Object.keys(EXPORT_LAYER_NAMES) as (keyof ExportLayers)[]).filter((k) => o.layers[k]).map((k) => EXPORT_LAYER_NAMES[k].toLowerCase()).join(', ') || 'ничего'}</div>
            <div className={tooBig ? 'field-error' : 'muted'}>
              {m ? `Размер: ${m.width} × ${m.height} px` : 'План пуст — нечего сохранять.'}
              {tooBig && ` — слишком большая (до ${MAX_SIDE} px по стороне): уменьшите масштаб, DPI или ширину выше.`}
            </div>
          </div>
          <p className="muted small">Сетка, выделение и подсказки в картинку не попадают.</p>
          <div className="btn-row">
            <button className="primary" disabled={!m || tooBig || busy} onClick={() => void save()}>
              {busy ? 'Сохраняю…' : 'Сохранить PNG'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
