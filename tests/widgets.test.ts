import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { buildWidgetProduct, validateWidget } from '../src/forecast/widget.ts';
import { buildEnsembleIndex } from '../src/forecast/events.ts';
import { HOUR } from '../src/data/contracts.ts';
import type { CachedRun } from '../src/types.ts';
import { LOCATION } from '../src/config/models.ts';

test('widget feed keeps canonical temperatures, explicit mph and unknown amounts/probabilities', () => {
  const now = Date.parse('2026-11-29T18:15Z');
  const times = Array.from({ length: 169 }, (_, i) => new Date(Date.parse('2026-11-29T00:00Z') + i * HOUR).toISOString().slice(0, 16));
  const run = (variable: CachedRun['variable'], value: number): CachedRun => ({ key: `gfs_global__2026-11-29T12:00__${variable}`, modelId: 'gfs_global', runTime: '2026-11-29T12:00', variable, fetchedAt: now, times, values: times.map(() => value) });
  const p = validateWidget(buildWidgetProduct([run('temperature_2m', 11), run('wind_speed_10m', 5)], {}, buildEnsembleIndex([]), now));
  assert.equal(p.hours[0].temperature, 11);
  assert.ok(Math.abs(p.hours[0].windMph! - 11.1847) < 1e-9);
  assert.equal(p.hours[0].start, Date.parse('2026-11-29T18:00Z'));
  assert.equal(p.hours[0].end - p.hours[0].start, HOUR);
  assert.equal(p.days[0].rainProbability, null, 'deterministic agreement is never exported as a probability');
  assert.equal(p.days[0].rainMm, null, 'missing rain is not zero');
  assert.equal(p.expiresAt, now + 6 * HOUR);
  assert.throws(() => validateWidget({ ...p, timezone: 'America/New_York' }));
});

const script = await readFile(new URL('../public/widgets/Peterborough Weather.js', import.meta.url), 'utf8');
async function renderScriptable({ family = 'medium', online = true, expired = false, noData = false } = {}) {
  const now = Date.now();
  const generatedAt = now - (expired ? 7 : 1) * HOUR;
  const product = { schema: 1, generatedAt, expiresAt: generatedAt + 6 * HOUR, timezone: 'Europe/London', location: LOCATION,
    hours: [{ start: now - HOUR, end: now + HOUR, temperature: 8, windMph: 9, condition: 'Partly cloudy', icon: 'cloud-moon', isDay: 0 }],
    days: [{ date: new Date(now).toISOString().slice(0, 10), label: 'Today', high: 12, low: 5, rainMm: .3, gustMph: 18 }] };
  const texts: string[] = []; const cache = new Map<string, string>();
  if (!noData) cache.set('/cache/peterborough-weather-widget-v1.json', JSON.stringify(product));
  class Stack {
    addText(value: string) { texts.push(value); return {}; }
    addStack() { return new Stack(); }
    addImage() { return {}; }
    addSpacer() {}
    layoutVertically() {}
    centerAlignContent() {}
  }
  class Widget extends Stack { setPadding() {} }
  class Formatter { dateFormat = ''; timeZone = ''; string(date: Date) { return date.toISOString().slice(this.dateFormat === 'yyyy-MM-dd' ? 0 : 11, this.dateFormat === 'yyyy-MM-dd' ? 10 : 16); } }
  let rendered: any;
  const globals = { Date, console, config: { widgetFamily: family, runsInWidget: true },
    FileManager: { local: () => ({ cacheDirectory: () => '/cache', joinPath: (a: string, b: string) => `${a}/${b}`, readString: (p: string) => { if (!cache.has(p)) throw new Error('No cache'); return cache.get(p); }, writeString: (p: string, v: string) => cache.set(p, v) }) },
    Request: class { async loadJSON() { if (!online || noData) throw new Error('Offline'); return product; } },
    DateFormatter: Formatter, ListWidget: Widget, LinearGradient: class {}, Color: class { constructor(_s: string) {} }, Point: class {}, Size: class {},
    Font: { mediumSystemFont: () => ({}), lightSystemFont: () => ({}) }, SFSymbol: { named: () => ({ image: {} }) }, Script: { setWidget: (w: any) => { rendered = w; }, complete: () => {} },
  };
  await runInNewContext(`(async () => { ${script} })()`, globals);
  return { texts, rendered, product };
}
test('iPhone widget renders small/medium/large through the Scriptable API contract', async () => {
  for (const family of ['small', 'medium', 'large']) {
    const { texts, rendered } = await renderScriptable({ family });
    assert.ok(texts.includes('8°')); assert.ok(texts.includes('Partly cloudy')); assert.ok(texts.includes('0.3 mm'));
    assert.equal(rendered.url, 'https://fenlanddavid.github.io/peterborough-weather/');
    assert.ok(rendered.refreshAfterDate.getTime() > Date.now());
  }
});
test('iPhone widget preserves offline data age and replaces overdue or absent temperatures with unavailable', async () => {
  assert.ok((await renderScriptable({ online: false })).texts.includes('8°'));
  const stale = await renderScriptable({ online: false, expired: true });
  assert.ok(!stale.texts.includes('8°')); assert.ok(stale.texts.includes('Forecast overdue · open app'));
  const empty = await renderScriptable({ noData: true });
  assert.ok(empty.texts.includes('Forecast unavailable')); assert.ok(!empty.texts.includes('0°'));
});
