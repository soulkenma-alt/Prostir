import { del, get, set } from 'idb-keyval';
import { KITCHEN_SCHEMA_VERSION, migrateProfileSettings } from '../model/sizeProfiles';
import { emptyFinishes } from '../model/finish';
import { DEFAULT_SETTINGS, FORMAT_VERSION, LAYER_IDS, defaultLayers, uid } from '../model/factory';
import { catalogEntry } from '../model/catalog';
import { pointType } from '../model/engCatalog';
import { DEFAULT_ROOM_NAME, ROOM_TYPES } from '../model/roomTypes';
import { changedNames, relabel } from '../i18n/relabel';
import { lang, type Lang } from '../i18n/runtime';
import type { LayerId, LayerState, Project, Underlay, Variant } from '../model/types';
import { migrate, ProjectFormatError } from './migrations';
import { syncSideExit } from '../geometry/eng/sideWall';
import { offOpenings } from '../geometry/eng/openingClash';
import { refreshCookers, refreshWashers, refreshEng } from '../geometry/eng/refreshEng';
import { loadPrefs } from '../store/uiPrefs';
import { devicesIntoNiches } from '../model/pointNiche';
import { withoutPurchases } from '../model/ownership';

// при одинаковых переводах вернее эти: типы комнат и буквы приборов в местах кухни
const PREFER = [...ROOM_TYPES.flatMap((t) => [t.name, ...t.name.split(' / ')]), DEFAULT_ROOM_NAME, 'Х', 'Д', 'М', 'П', 'В'];

type Raw = Record<string, unknown>;

const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

export function serializeProject(p: Project): string {
  return JSON.stringify({ ...p, formatVersion: FORMAT_VERSION });
}

const ids = (x: unknown): string[] => (Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string') : []);
/** Группы кухни из файла: записи без параметров сборки отбрасываются; ссылки — только строки. */
function normalizeKitchens(raw: Record<string, unknown>): Variant['kitchens'] | undefined {
  const out: NonNullable<Variant['kitchens']> = {};
  for (const [id, k] of Object.entries(raw)) {
    if (!isObj(k) || !isObj(k.spec) || !Array.isArray(k.spec.walls)) continue;
    out[id] = {
      id,
      name: typeof k.name === 'string' ? k.name : 'Кухня',
      spec: k.spec as unknown as NonNullable<Variant['kitchens']>[string]['spec'],
      furniture: ids(k.furniture),
      corners: ids(k.corners),
      countertops: ids(k.countertops),
      // снимок направляющих (стена / «Граница» и её концы) — только целые записи
      ...(Array.isArray(k.guides)
        ? {
            guides: k.guides.filter(
              (g): g is NonNullable<NonNullable<Variant['kitchens']>[string]['guides']>[number] =>
                isObj(g) &&
                typeof g.wallId === 'string' &&
                (g.kind === 'wall' || g.kind === 'boundary') &&
                isObj(g.a) &&
                isObj(g.b) &&
                Number.isFinite(g.a.x) &&
                Number.isFinite(g.a.y) &&
                Number.isFinite(g.b.x) &&
                Number.isFinite(g.b.y),
            ),
          }
        : {}),
    };
  }
  return Object.keys(out).length ? out : undefined;
}

export function parseProjectText(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectFormatError('Файл повреждён: это не JSON');
  }
  return normalizeProject(raw);
}

/** Миграция + проверка + заполнение недостающих полей значениями по умолчанию. */
/** Раньше замкнутой могла быть только зона тёплого пола; теперь замкнутой бывает и обычная трасса. */
function normalizeRoutes(routes: Variant['routes']): Variant['routes'] {
  const out: Variant['routes'] = {};
  for (const [id, r] of Object.entries(routes)) out[id] = r.closed && r.zone === undefined ? { ...r, zone: true } : r;
  return out;
}

/** Названия, данные программой, — на языке интерфейса (план мог быть сохранён на другом языке). */
function inUiLanguage(p: Project, from: Lang): Project {
  if (from === lang) return lang === 'ru' ? p : { ...p, lang };
  const { lang: _, langBack, ...rest } = p;
  const next = relabel<Project>(rest, from, lang, {
    typeName: (o) => (typeof o.type === 'string' ? (catalogEntry(o.type) ?? pointType(o.type))?.name : undefined),
    prefer: PREFER,
    before: langBack?.lang === lang ? langBack.names : undefined,
  });
  return { ...next, ...(lang === 'ru' ? {} : { lang }), langBack: { lang: from, names: changedNames(rest, next) } };
}

export function normalizeProject(input: unknown): Project {
  if (!isObj(input)) throw new ProjectFormatError('Это не файл проекта планировки');
  const raw = migrate(input);
  if (!Array.isArray(raw.variants) || raw.variants.length === 0) throw new ProjectFormatError('В файле нет вариантов планировки');

  const variants: Variant[] = raw.variants
    .filter(isObj)
    .map((v, i): Variant => ({
      id: typeof v.id === 'string' ? v.id : uid(),
      name: typeof v.name === 'string' ? v.name : `Вариант ${i + 1}`,
      nodes: isObj(v.nodes) ? (v.nodes as Variant['nodes']) : {},
      walls: isObj(v.walls) ? (v.walls as Variant['walls']) : {},
      roomLabels: isObj(v.roomLabels) ? (v.roomLabels as Variant['roomLabels']) : {},
      openings: isObj(v.openings) ? (v.openings as Variant['openings']) : {},
      furniture: isObj(v.furniture) ? (v.furniture as Variant['furniture']) : {},
      boxes: isObj(v.boxes) ? (v.boxes as Variant['boxes']) : {},
      countertops: isObj(v.countertops) ? (v.countertops as Variant['countertops']) : {},
      points: isObj(v.points) ? (v.points as Variant['points']) : {},
      routes: isObj(v.routes) ? normalizeRoutes(v.routes as Variant['routes']) : {},
      ...(isObj(v.pipeSetup) ? { pipeSetup: Object.fromEntries(Object.entries(v.pipeSetup).filter(([, x]) => isObj(x))) as Variant['pipeSetup'] } : {}),
      groups: isObj(v.groups) ? (v.groups as Variant['groups']) : {},
      groupOrder: Array.isArray(v.groupOrder) ? v.groupOrder.filter((x): x is string => typeof x === 'string') : [],
      // зоны внутри комнат и тёплый пол — необязательные поля (раньше названия зон при открытии файла терялись)
      ...(isObj(v.zoneLabels) ? { zoneLabels: v.zoneLabels as Variant['zoneLabels'] } : {}),
      ...(isObj(v.levelZones) ? { levelZones: v.levelZones as Variant['levelZones'] } : {}),
      ...(isObj(v.heating) ? { heating: v.heating as Variant['heating'] } : {}),
      // группы «Собрать кухню» — только ссылки; битые записи пропускаем, а не роняем файл
      ...(isObj(v.kitchens) && normalizeKitchens(v.kitchens) ? { kitchens: normalizeKitchens(v.kitchens) } : {}),
      // купленная мебель, не размещённая на плане («Моя кухонная мебель»)
      ...(isObj(v.unplaced) && Object.keys(v.unplaced).length ? { unplaced: v.unplaced as Variant['unplaced'] } : {}),
      // варианты отделки (ТЗ 29.11 п. 55): список и действующий; битое — без них (действует то, что в данных)
      ...(isObj(v.finishOptions) && Array.isArray(v.finishOptions.list) && v.finishOptions.list.length && typeof v.finishOptions.active === 'string'
        ? { finishOptions: v.finishOptions as unknown as Variant['finishOptions'] }
        : {}),
      roomOrder: Array.isArray(v.roomOrder) ? v.roomOrder.filter((x): x is string => typeof x === 'string') : [],
      finishes: normalizeFinishes(v.finishes),
    }))
    // купленная мебель выключена (решение 11.12.2026): отметки снимаются, не размещённая — удаляется
    .map(withoutPurchases)
    // радиатор и другие приборы, стоявшие поверх ниши, — внутрь (22.12.2026)
    .map(devicesIntoNiches)
    // поставленное по старым правилам: шкафы счётчиков, вода ванны, полотенцесушители (22.12.2026) — один раз
    .map((v) => (Number(input.formatVersion) < 8 ? refreshEng(v, loadPrefs().autoFixtures !== false) : v))
    .map((v) => (Number(input.formatVersion) < 9 ? refreshCookers(v) : v))
    .map((v) => (Number(input.formatVersion) < 10 ? offOpenings(v) : v))
    .map((v) => (Number(input.formatVersion) < 11 ? refreshWashers(v) : v))
    // трубы радиаторов в нишах — в бок ниши (23.12.2026)
    .map(syncSideExit);

  const settingsRaw = isObj(raw.settings) ? raw.settings : {};
  const settings = {
    ...DEFAULT_SETTINGS,
    ...settingsRaw,
    defaultThickness: {
      ...DEFAULT_SETTINGS.defaultThickness,
      ...(isObj(settingsRaw.defaultThickness) ? settingsRaw.defaultThickness : {}),
    },
  } as Project['settings'];
  // профили размеров (ТЗ «Мебель → Кухня» §2.1, §14): прежние id → program / ukraine / custom; проект до профилей с кухней —
  // «Стандарт программы», чтобы новые модули были той же высоты. Мебель не трогается.
  {
    const hasKitchen = variants.some((v) => Object.values(v.furniture).some((f) => typeof f?.type === 'string' && /^kitchen/.test(f.type)));
    const pm = migrateProfileSettings(settingsRaw, hasKitchen);
    settings.kitchenProfile = pm.kitchenProfile;
    if (pm.customProfile) settings.customProfile = pm.customProfile;
    else delete settings.customProfile;
    delete (settings as unknown as Record<string, unknown>).myProfile;
    settings.kitchenSchemaVersion = KITCHEN_SCHEMA_VERSION;
  }

  const layers = defaultLayers();
  if (isObj(raw.layers)) {
    for (const id of LAYER_IDS) {
      const l = raw.layers[id];
      if (isObj(l)) layers[id as LayerId] = { ...layers[id], ...(l as Partial<LayerState>) };
    }
  }

  let underlay: Underlay | null = null;
  if (isObj(raw.underlay) && typeof raw.underlay.dataUrl === 'string') underlay = raw.underlay as unknown as Underlay;

  const activeVariantId = typeof raw.activeVariantId === 'string' && variants.some((v) => v.id === raw.activeVariantId) ? raw.activeVariantId : variants[0].id;

  const project: Project = {
    formatVersion: FORMAT_VERSION,
    id: typeof raw.id === 'string' ? raw.id : uid(),
    name: typeof raw.name === 'string' ? raw.name : 'Моя квартира',
    settings,
    layers,
    userLayers: Array.isArray(raw.userLayers) ? (raw.userLayers as Project['userLayers']).filter((l) => l && typeof l.id === 'string') : [],
    underlay,
    variants,
    activeVariantId,
    materials: isObj(raw.materials)
      ? (Object.fromEntries(Object.entries(raw.materials).filter(([, m]) => isObj(m) && typeof m.id === 'string' && typeof m.name === 'string')) as Project['materials'])
      : {},
    // исходная планировка — только если такой вариант есть (поле необязательное: старые файлы без него)
    ...(typeof raw.baselineVariantId === 'string' && variants.some((v) => v.id === raw.baselineVariantId) ? { baselineVariantId: raw.baselineVariantId } : {}),
    ...(isObj(raw.langBack) && isObj(raw.langBack.names) ? { langBack: raw.langBack as unknown as Project['langBack'] } : {}),
  };
  return inUiLanguage(project, raw.lang === 'uk' || raw.lang === 'en' ? raw.lang : 'ru');
}

function normalizeFinishes(f: unknown): Variant['finishes'] {
  const e = emptyFinishes();
  if (!isObj(f)) return e;
  return {
    floors: isObj(f.floors) ? (f.floors as Variant['finishes']['floors']) : e.floors,
    walls: isObj(f.walls) ? (f.walls as Variant['finishes']['walls']) : e.walls,
    ceilings: isObj(f.ceilings) ? (f.ceilings as Variant['finishes']['ceilings']) : e.ceilings,
    ...(Array.isArray(f.extras) ? { extras: (f.extras as unknown[]).filter((x) => isObj(x) && typeof x.id === 'string') as NonNullable<Variant['finishes']['extras']> } : {}),
  };
}

// ───────────── Файлы ─────────────

interface SaveHandle {
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
  getFile?(): Promise<File>;
  queryPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
  name: string;
}

/** Файл, в который пишет Ctrl+S: открытый или сохранённый последним. Помнится после перезагрузки (IndexedDB). */
let fileHandle: SaveHandle | null = null;
const HANDLE_KEY = 'planner:fileHandle';

type SavePicker = (opts: unknown) => Promise<SaveHandle>;
type OpenPicker = (opts: unknown) => Promise<SaveHandle[]>;

const FILE_TYPES = [{ description: 'Проект планировки', accept: { 'application/json': ['.json'] } }];

function rememberHandle(h: SaveHandle | null): void {
  fileHandle = h;
  void (h ? set(HANDLE_KEY, h) : del(HANDLE_KEY)).catch(() => {});
}

/** Имя файла, в который сейчас сохраняет Ctrl+S (null — ещё не выбран). */
export async function currentFileName(): Promise<string | null> {
  if (!fileHandle) fileHandle = (await get<SaveHandle>(HANDLE_KEY).catch(() => undefined)) ?? null;
  return fileHandle?.name ?? null;
}

/** Разрешение на запись в файл (после перезагрузки Chrome спрашивает его один раз). */
async function canWrite(h: SaveHandle): Promise<boolean> {
  if (!h.queryPermission || !h.requestPermission) return true;
  if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return (await h.requestPermission({ mode: 'readwrite' })) === 'granted';
}

function fileName(p: Project): string {
  const base = p.name.trim().replace(/[\\/:*?"<>|]+/g, '_') || 'planirovka';
  return `${base}.plan.json`;
}

/**
 * Сохранить проект в файл. В Chrome/Edge — через системный диалог (повторный Ctrl+S пишет в тот же файл),
 * в остальных браузерах — скачивание.
 */
export async function saveProjectToFile(p: Project, saveAs = false): Promise<string | null> {
  const blob = new Blob([serializeProject(p)], { type: 'application/json' });
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (picker) {
    try {
      if (!saveAs) await currentFileName();
      if (fileHandle && !saveAs && !(await canWrite(fileHandle))) fileHandle = null;
      if (!fileHandle || saveAs) {
        rememberHandle(await picker({ suggestedName: fileName(p), types: FILE_TYPES }));
      }
      if (!fileHandle) return null;
      const w = await fileHandle.createWritable();
      await w.write(blob);
      await w.close();
      return fileHandle.name;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return null;
      rememberHandle(null);
      // запасной путь — скачивание
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(p);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return a.download;
}

export function forgetFileHandle(): void {
  rememberHandle(null);
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export async function openProjectFromFile(): Promise<Project | null> {
  // Chrome/Edge: открываем с доступом к самому файлу — Ctrl+S потом пишет в него же
  const picker = (window as unknown as { showOpenFilePicker?: OpenPicker }).showOpenFilePicker;
  if (picker) {
    let h: SaveHandle | undefined;
    try {
      [h] = await picker({ types: FILE_TYPES, multiple: false });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return null;
    }
    if (h?.getFile) {
      const project = parseProjectText(await (await h.getFile()).text());
      rememberHandle(h);
      return project;
    }
  }
  const file = await pickFile('.json,application/json');
  if (!file) return null;
  const project = parseProjectText(await file.text());
  rememberHandle(null);
  return project;
}

/** Картинка → данные подложки (размер в пикселях, начальный масштаб 10 мм/пикс). */
export async function readUnderlayImage(file: File): Promise<Omit<Underlay, 'x' | 'y'>> {
  if (!/^image\/(png|jpeg)$/.test(file.type)) throw new ProjectFormatError('Нужна картинка JPG или PNG');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new ProjectFormatError('Не удалось прочитать файл'));
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new ProjectFormatError('Не удалось открыть картинку'));
    i.src = dataUrl;
  });
  return {
    imageId: uid(),
    dataUrl,
    widthPx: img.naturalWidth,
    heightPx: img.naturalHeight,
    scale: 10,
    opacity: 0.5,
  };
}

/**
 * Сохранить готовый файл (картинку и т.п.). Диалог открывается сразу (пока действует клик),
 * содержимое готовится потом — make. Без File System Access API — скачивание.
 */
export async function saveGenerated(name: string, mime: string, ext: string, description: string, make: () => Promise<Blob>): Promise<string | null> {
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (picker) {
    let handle: Awaited<ReturnType<SavePicker>> | null = null;
    try {
      handle = await picker({ suggestedName: name, types: [{ description, accept: { [mime]: [ext] } }] });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return null;
    }
    if (handle) {
      const blob = await make();
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
      return handle.name;
    }
  }
  const blob = await make();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}
