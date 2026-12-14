import { describe, expect, it } from 'vitest';
import { createProject } from '../model/factory';
import { readAutosave, saveErrorText } from './autosave';

/** Хранилище-заглушка: записи по ключам; fail — ключи, чтение которых бросает ошибку. */
function store(data: Record<string, unknown>, fail: Record<string, Error> = {}) {
  return async <T,>(key: string): Promise<T | undefined> => {
    if (fail[key]) throw fail[key];
    return data[key] as T | undefined;
  };
}
const KEY = 'planner:autosave:project';
const domError = (name: string, message: string) => Object.assign(new Error(message), { name });

describe('автосохранение: причины отказа различаются', () => {
  it('нет сохранения — none (не «повреждено»)', async () => {
    expect(await readAutosave(store({}))).toEqual({ status: 'none' });
  });

  it('браузер не дал прочитать хранилище — unavailable с причиной, а не «повреждено»', async () => {
    const r = await readAutosave(store({}, { [KEY]: domError('InvalidStateError', 'IndexedDB закрыта') }));
    expect(r.status).toBe('unavailable');
    expect(r.status === 'unavailable' && r.detail).toContain('InvalidStateError');
  });

  it('данные не проходят проверку — invalid, исходные данные возвращаются целиком (чтобы отложить и скачать)', async () => {
    const raw = { formatVersion: 7, variants: [] };
    const r = await readAutosave(store({ [KEY]: raw }));
    expect(r.status).toBe('invalid');
    expect(r.status === 'invalid' && r.raw).toBe(raw);
    expect(r.status === 'invalid' && r.detail).toContain('нет вариантов');
  });

  it('целый план открывается; пропавшая картинка подложки не губит план', async () => {
    const p = createProject();
    const ok = await readAutosave(store({ [KEY]: p }));
    expect(ok.status).toBe('ok');
    const withUnderlay = { ...p, underlay: { imageId: 'img1', dataUrl: '', widthPx: 10, heightPx: 10, x: 0, y: 0, scale: 1, opacity: 0.5 } };
    const lost = await readAutosave(store({ [KEY]: withUnderlay }));
    expect(lost.status).toBe('ok');
    expect(lost.status === 'ok' && lost.project.underlay).toBeNull();
    expect(lost.status === 'ok' && lost.underlayLost).toContain('не найдена');
    const broken = await readAutosave(store({ [KEY]: withUnderlay }, { 'planner:image:img1': domError('UnknownError', 'чтение') }));
    expect(broken.status).toBe('ok');
    expect(broken.status === 'ok' && broken.underlayLost).toContain('не удалось прочитать');
    const found = await readAutosave(store({ [KEY]: withUnderlay, 'planner:image:img1': 'data:image/png;base64,AA' }));
    expect(found.status === 'ok' && found.project.underlay?.dataUrl).toBe('data:image/png;base64,AA');
  });

  it('ошибки записи — понятным текстом: нет места / хранилище недоступно', () => {
    expect(saveErrorText(domError('QuotaExceededError', 'quota'))).toContain('не хватает места');
    expect(saveErrorText(domError('InvalidStateError', 'x'))).toContain('недоступно');
  });
});
