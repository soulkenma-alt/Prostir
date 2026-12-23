// Мягкие переносы в длинных словах (12.12.2026): в узких плитках каталога слово «Полотенцесушитель» не помещается,
// а автоматические переносы в проекте выключены (hyphens: manual). Знак переноса виден, только если слово действительно рвётся.
const V = 'аеёиоуыэюяіїєaeiouy';
const isV = (ch: string) => V.includes(ch.toLowerCase());
const isL = (ch: string) => /[a-zа-яёіїєґ]/i.test(ch);
const SIGN = 'ьъй';

/** Места переноса в слове ≥ min букв: между слогами (гл-согл-гл, гл-согл|согл-гл, после ь/ъ/й перед согласной), не ближе 3 букв к краям. */
export function hyphenateWord(w: string, min = 11): string {
  if (w.length < min || ![...w].every(isL)) return w;
  const cut: number[] = [];
  for (let i = 3; i <= w.length - 3; i++) {
    const a = w[i - 1].toLowerCase();
    const b = w[i].toLowerCase();
    const c = w[i + 1]?.toLowerCase() ?? '';
    if (SIGN.includes(b)) continue;
    if (SIGN.includes(a) && !isV(b)) cut.push(i);
    else if (isV(a) && !isV(b) && isV(c)) cut.push(i);
    else if (!isV(a) && !SIGN.includes(a) && !isV(b) && isV(c) && i >= 2 && isV(w[i - 2])) cut.push(i);
  }
  let out = '';
  let prev = 0;
  for (const i of cut) {
    out += w.slice(prev, i) + '­';
    prev = i;
  }
  return out + w.slice(prev);
}

export function softHyphens(text: string, min = 11): string {
  return text.replace(/[A-Za-zА-Яа-яЁёІіЇїЄєҐґ]+/g, (w) => hyphenateWord(w, min));
}
