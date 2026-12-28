/** Žiedo dalių kampai radianais. Eilė eina pagal laikrodžio rodyklę, todėl kampai mažėja. */
export interface RingArc {
  key: string;
  start: number;
  end: number;
}

/**
 * Dalis, siauresnė už `minAngle`, išplečiama iki jo, kad užapvalinti galai nesiliestų su kaimynais;
 * likęs žiedas dalijamas proporcingai. Tikslūs procentai rodomi sąraše. Didžiausia dalis atsiduria gale.
 */
export function layoutRing(items: readonly { key: string; value: number }[], minAngle: number): RingArc[] {
  const positive = items.filter((i) => i.value > 0);
  if (positive.length === 0) return [];
  const full = Math.PI * 2;
  const min = Math.min(minAngle, full / positive.length);

  const widened = new Set<string>();
  let scale = 0;
  for (;;) {
    const rest = positive.filter((i) => !widened.has(i.key)).reduce((acc, i) => acc + i.value, 0);
    scale = rest > 0 ? (full - widened.size * min) / rest : 0;
    const narrow = positive.filter((i) => !widened.has(i.key) && i.value * scale < min);
    if (narrow.length === 0) break;
    for (const i of narrow) widened.add(i.key);
  }

  const angles = positive.map((i) => (widened.has(i.key) ? min : i.value * scale));
  const largest = positive.reduce((best, i, index) => (i.value > positive[best]!.value ? index : best), 0);
  let cursor = Math.PI / 2 + angles.slice(0, largest).reduce((a, b) => a + b, 0) + angles[largest]! / 2;
  return positive.map((i, index) => {
    const end = cursor;
    cursor -= angles[index]!;
    return { key: i.key, start: cursor, end };
  });
}
