// Интерактивные уроки: шаги с подсветкой нужной кнопки (target — CSS-селектор) и проверкой, что шаг сделан
// (done — по состоянию редактора относительно снимка на начало шага). Шаг без done — кнопка «Дальше».
import { getDerived } from '../geometry/derived';
import { isCabinet } from '../model/cabinet';
import { getActiveVariant } from '../model/factory';
import { useEditor } from '../store/editor';
import { loadPrefs, savePrefs } from '../store/uiPrefs';

type State = ReturnType<typeof useEditor.getState>;

/** Что запоминаем в начале шага, чтобы понять «добавилось / изменилось». */
export interface Snap {
  rooms: number;
  walls: number;
  openings: number;
  furniture: number;
  points: number;
  routes: number;
  heat: number;
  /** Число правок в истории. */
  edits: number;
}

export function snap(s: State): Snap {
  const v = getActiveVariant(s.project);
  return {
    rooms: getDerived(v).rooms.length,
    walls: Object.keys(v.walls).length,
    openings: Object.keys(v.openings).length,
    furniture: Object.keys(v.furniture).length,
    points: Object.keys(v.points).length,
    routes: Object.keys(v.routes).length,
    heat: Object.keys(v.heating ?? {}).length,
    edits: s.past.length,
  };
}

export interface LessonStep {
  text: string;
  /** Что подсветить (CSS-селектор). */
  target?: string;
  done?: (s: State, base: Snap) => boolean;
}

export interface Lesson {
  id: string;
  title: string;
  /** Что узнаете — одной строкой (и для поиска). */
  about: string;
  steps: LessonStep[];
}

const now = (s: State) => snap(s);
const edited = (s: State, b: Snap) => s.past.length > b.edits;
const selectedCabinet = (s: State) => {
  if (s.selection.kind !== 'furniture') return false;
  const f = getActiveVariant(s.project).furniture[s.selection.ids[0]];
  return !!f && isCabinet(f);
};

export const LESSONS: Lesson[] = [
  {
    id: 'room',
    title: 'Первая комната',
    about: 'Комната прямоугольником по размерам, площадь, название.',
    steps: [
      { text: 'Слева откройте «Планировка».', target: '[data-cat="plan"]', done: (s) => s.catalog === 'plan' || s.tool === 'rect' },
      { text: 'Выберите «Комната» — прямоугольником.', target: '[data-item="rect"]', done: (s) => s.tool === 'rect' },
      {
        text: 'Щёлкните на плане — это угол. Наберите на клавиатуре 3600 x 4200 и нажмите Enter (на телефоне — поля внизу).',
        done: (s, b) => now(s).rooms > b.rooms,
      },
      { text: 'Комната готова: стены по внутренним размерам, площадь посчитана. Щёлкните внутри комнаты — справа её площадь, тип и название.', done: (s) => s.selection.kind === 'room' },
      { text: 'Справа в «Название» впишите, например, «Спальня» — тип и цвет подберутся сами.', done: edited },
    ],
  },
  {
    id: 'walls',
    title: 'Стены',
    about: 'Длина, толщина и тип стены, рисование стен кликами и цифрами.',
    steps: [
      { text: 'Щёлкните по любой стене (инструмент «Выбор», клавиша V).', done: (s) => s.selection.kind === 'walls' },
      { text: 'Справа поменяйте «Длину» — наберите число и Enter. Соседние стены подстроятся, прямые углы держатся.', done: edited },
      { text: 'Поменяйте толщину или тип (несущая / перегородка) там же.', done: edited },
      { text: 'Теперь нарисуем стену: Планировка → «Стена» (или клавиша W).', target: '[data-item="wall"]', done: (s) => s.tool === 'wall' },
      {
        text: 'Щёлкните в начале, ведите курсор в нужную сторону, наберите длину (например 1500) и Enter. Двойной клик — закончить.',
        done: (s, b) => now(s).walls > b.walls,
      },
      { text: 'Ошиблись — Ctrl+Z отменяет любое действие. Кнопка ↶ вверху делает то же.' },
    ],
  },
  {
    id: 'openings',
    title: 'Двери и окна',
    about: 'Поставить дверь и окно, расстояние от угла, сторона открывания.',
    steps: [
      { text: 'Слева откройте «Двери, окна».', target: '[data-cat="openings"]', done: (s) => s.catalog === 'openings' || s.tool === 'opening' },
      { text: 'Выберите «Дверь».', target: '[data-item="opening-door"]', done: (s) => s.tool === 'opening' },
      { text: 'Наведите на стену — видно расстояния до углов. Щёлкните, чтобы поставить (или наберите расстояние от угла и Enter).', done: (s, b) => now(s).openings > b.openings },
      { text: 'Клавиша F перед кликом меняет сторону открывания. Теперь «Окно» — и тоже на стену.', target: '[data-item="opening-window"]', done: (s, b) => now(s).openings > b.openings },
      { text: 'Esc — к «Выбору». Щёлкните по двери: справа ширина, высота, тип (распашная, раздвижная, пенал…).', done: (s) => s.selection.kind === 'opening' },
    ],
  },
  {
    id: 'furniture',
    title: 'Мебель',
    about: 'Поставить, сдвинуть, повернуть, расстояния и проходы.',
    steps: [
      { text: 'Слева откройте «Мебель».', target: '[data-cat="furniture"]', done: (s) => s.catalog === 'furniture' || s.tool === 'furniture' },
      { text: 'Выберите предмет (например, кровать) и щёлкните в комнате у стены — он прилипнет спинкой.', done: (s, b) => now(s).furniture > b.furniture },
      { text: 'Esc — к «Выбору». Перетащите предмет: видны расстояния с 4 сторон, края липнут к соседям.', done: (s, b) => s.selection.kind === 'furniture' && edited(s, b) },
      { text: 'Клавиша R поворачивает выбранный предмет, Ctrl+D — копия рядом.', done: edited },
      { text: 'Если предмет мешает проходу или двери — вверху загорится ⚠ с числом; по клику — список.' },
    ],
  },
  {
    id: 'cabinet',
    title: 'Шкаф: полки, фасады, материалы',
    about: 'Конструктор корпусной мебели: секции, полки, двери и ящики, ручки, материалы.',
    steps: [
      { text: 'Поставьте шкаф (Мебель → Шкафы) или выберите уже стоящий шкаф или кухонный модуль.', target: '[data-cat="furniture"]', done: selectedCabinet },
      { text: 'Справа под схемой — группа «Конструкция»: число секций, двери или ящики. Поменяйте что-нибудь — чертёж справа и план обновятся.', done: (s, b) => selectedCabinet(s) && edited(s, b) },
      { text: '«Наполнение»: число полок, штанга, ящики внутри. Полку на чертеже можно выбрать кликом и задать высоту.', done: (s, b) => selectedCabinet(s) && edited(s, b) },
      { text: '«Фасады»: открывание, вид (гладкий, рамочный, стекло), материал и ручки.', done: (s, b) => selectedCabinet(s) && edited(s, b) },
      { text: 'Посмотрите в 3D (кнопка вверху справа): «Открыть дверцы» покажет шкаф внутри.', target: '[data-tour="3d"]', done: (s) => s.viewMode === '3d' },
    ],
  },
  {
    id: 'eng',
    title: 'Электрика',
    about: 'Розетки и выключатели, трассы кабеля, группы щитка.',
    steps: [
      { text: 'Слева откройте «Инженерия».', target: '[data-cat="eng"]', done: (s) => s.catalog === 'eng' },
      { text: 'В группе «Розетки» выберите розетку и щёлкните у стены — точка встанет на грань, высота — по месту.', done: (s, b) => now(s).points > b.points },
      { text: 'Откройте группу «Группы и цепи» и нажмите «+ Группа».', target: '[data-tour="groups"]', done: (s) => s.engTab === 'groups' && getActiveVariant(s.project).groupOrder.length > 0 },
      { text: 'Выберите розетку и назначьте ей группу справа; потом в группе — «Проложить трассу»: кабель от щитка посчитается сам.', done: (s, b) => now(s).routes > b.routes },
    ],
  },
  {
    id: 'view3d',
    title: '2D и 3D',
    about: 'Объёмный вид из тех же данных, виды камеры, прозрачные стены.',
    steps: [
      { text: 'Вверху справа нажмите «3D».', target: '[data-tour="3d"]', done: (s) => s.viewMode === '3d' },
      { text: 'Мышь: левая кнопка — вращать, правая кнопка — двигать, колесо — ближе. Клик по предмету выбирает его, правка — справа числами.' },
      { text: 'Вид спереди / сверху / изометрия и прозрачные стены — кнопки у угла сцены.' },
      { text: 'Вернитесь на план: «2D».', target: '[data-tour="2d"]', done: (s) => s.viewMode === '2d' },
    ],
  },
  {
    id: 'save',
    title: 'Сохранение',
    about: 'Автосохранение, файл проекта, резервные версии, экспорт картинки.',
    steps: [
      { text: 'План сохраняется в браузере сам после каждого изменения — внизу справа «✓ сохранено».' },
      { text: 'Файл проекта (.plan.json) — Файл → «Сохранить» или Ctrl+S. Его можно открыть на другом компьютере.', target: '[data-tour="file"]' },
      { text: 'Файл → «Резервные версии…» — откат к состоянию полчаса или час назад, если что-то пошло не так.', target: '[data-tour="file"]' },
      { text: 'Файл → «Экспорт плана в PNG…» — картинка плана в масштабе для печати или мастера.', target: '[data-tour="file"]' },
    ],
  },
  {
    id: 'finish',
    title: 'Отделка: кухня и коридор',
    about: 'Учебный проект «Кухня + коридор»: пол в две комнаты сразу, стены, фартук, смета.',
    steps: [
      { text: 'Урок идёт на учебном проекте «Кухня + коридор» (Файл → «Новый проект» вернёт пустой план; ваш прежний — в «Резервных версиях»). Нажмите «Дальше».' },
      { text: 'Вверху слева переключитесь в «Отделку».', target: '[data-tour="ws-finish"]', done: (s) => s.workspace === 'finish' },
      { text: 'Слева — «Пол». Отметьте галочками обе комнаты.', target: '[data-cat="ffloor"]', done: (s) => (s.finishMarked?.length ?? 0) >= 2 },
      { text: 'Щёлкните по образцу покрытия — оно сразу ляжет в отмеченные комнаты. Отменить — Ctrl+Z.', done: edited },
      { text: 'Слева — «Стены»: щёлкните по кухне на плане, выберите краску — стены кухни окрашены.', target: '[data-cat="fwalls"]', done: edited },
      { text: 'Справа у стены кухни можно добавить «Фартук» — полосу плитки над столешницей. Нажмите «Дальше».' },
      { text: 'Слева внизу — «Смета»: сколько чего купить и на какую сумму (цены впишите свои).', target: '[data-cat="estimate"]', done: (s) => s.estimateOpen },
    ],
  },
];

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);

/** Снимок на начало текущего шага. */
let base: Snap | null = null;

export function startLesson(id: string): void {
  if (id === 'finish' && !useEditor.getState().project.name.startsWith('Учебный проект'))
    return void import('./fileActions').then((m) => m.openSampleProject()).then(() => startLesson(id));
  base = snap(useEditor.getState());
  useEditor.setState({ lesson: { id, step: 0 }, help: null });
}

export function stepBase(): Snap {
  if (!base) base = snap(useEditor.getState());
  return base;
}

/** К следующему шагу; после последнего урок отмечается пройденным. */
export function nextStep(): void {
  const s = useEditor.getState();
  const l = s.lesson && lessonById(s.lesson.id);
  if (!s.lesson || !l) return;
  base = snap(s);
  if (s.lesson.step + 1 < l.steps.length) useEditor.setState({ lesson: { id: l.id, step: s.lesson.step + 1 } });
  else {
    markDone(l.id);
    useEditor.setState({ lesson: { id: l.id, step: l.steps.length } });
  }
}

export function stopLesson(): void {
  base = null;
  useEditor.setState({ lesson: null });
}

export function lessonsDone(): string[] {
  return loadPrefs().lessonsDone;
}

export function markDone(id: string): void {
  const done = lessonsDone();
  if (!done.includes(id)) savePrefs({ lessonsDone: [...done, id] });
}

export function resetProgress(): void {
  savePrefs({ lessonsDone: [] });
}
