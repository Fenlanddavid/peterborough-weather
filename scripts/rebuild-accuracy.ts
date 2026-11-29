/** Rebuild descriptive scores from a restored snapshot without any provider calls.
 * This never fits or promotes a policy and never invents forecast generations. */
import { readFile, readdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { forecastStore } from './lib/forecastCollector.ts';
import { buildAccuracy, learningProgress } from '../src/verification/accuracy.ts';
import { matchLearning } from '../src/verification/learning.ts';
import type { LearningCase, LearningObservation, LearningState } from '../src/verification/learning.ts';
import { leadBand } from '../src/forecast/policy.ts';
import { buildWidgetProduct } from '../src/forecast/widget.ts';
import { buildEnsembleIndex } from '../src/forecast/events.ts';
import type { CachedRun } from '../src/types.ts';
import type { EnsembleSnapshot } from '../src/forecast/ensembles.ts';
import type { ForecastContext } from '../src/forecast/signals.ts';

const root = process.argv[2] ? pathToFileURL(resolve(process.argv[2]) + '/') : new URL('../public/data/', import.meta.url);
const store = forecastStore(root);
const diagnostics = await store.read<{ generatedAt: number; failures: string[] }>('forecast/diagnostics.json', { generatedAt: 0, failures: [] });
if (!diagnostics.generatedAt) throw new Error('Restore a current data snapshot first');
const observations = await store.read<LearningObservation[]>('forecast/observations.json', []);
const selected = new Map<string, LearningCase>();
for (const file of (await readdir(new URL('forecast/archive/', root))).filter(n => n.endsWith('.json.gz')).sort()) {
  const generations = JSON.parse(gunzipSync(await readFile(new URL(`forecast/archive/${file}`, root))).toString());
  for (const row of matchLearning(generations.flatMap((g: { cases: LearningCase[] }) => g.cases), observations)) {
    const key = `${row.location}:${row.variable}:${row.start}:${leadBand(row.leadHours)}`;
    if (!selected.has(key) || selected.get(key)!.generatedAt > row.generatedAt) selected.set(key, row);
  }
}
const cache = await store.read<{ sites: { location: { id: string; name?: string; latitude: number; longitude: number }; runs: unknown[]; ensembles: unknown[] }[] }>('forecast/collector-cache.json', { sites: [] });
const locations = cache.sites.map(s => ({ ...s.location, name: s.location.id === 'EGXT' ? 'Wittering (regional station)' : s.location.id === 'peterborough' ? 'Central Peterborough' : 'Nearby EA rain gauge' }));
await store.save('forecast/accuracy.json', buildAccuracy([...selected.values()], observations, diagnostics.generatedAt, locations));
const state = await store.read<LearningState | null>('forecast/learning-state.json', null);
if (state) await store.save('forecast/health.json', { schema: 1, generatedAt: diagnostics.generatedAt, collectionGapHours: null, learning: learningProgress(state, diagnostics.generatedAt), sourceFailures: diagnostics.failures });
const site = cache.sites.find(s => s.location.id === 'peterborough');
if (site) {
  const shared = await store.read<{ updates: ForecastContext['updates']; operational: ForecastContext['operational'] }>('forecast/latest.json', { updates: {}, operational: undefined });
  const metOffice = await store.read<ForecastContext['metOffice']>('forecast/metoffice.json', undefined);
  const publication = await store.read<{ policy: ForecastContext['policy'] | null }>('forecast/policy.json', { policy: null });
  await store.save('forecast/widget.json', buildWidgetProduct(site.runs as CachedRun[], { ...shared, metOffice, policy: publication.policy ?? undefined }, buildEnsembleIndex(site.ensembles as EnsembleSnapshot[]).atTime(diagnostics.generatedAt), diagnostics.generatedAt));
  await store.save('forecast/ensembles.json', { schema: 1, generatedAt: diagnostics.generatedAt, location: 'peterborough', snapshots: site.ensembles });
  await store.save('forecast/comparison.json', { schema: 1, generatedAt: diagnostics.generatedAt, location: 'peterborough', runs: site.runs, updates: (await store.read<{ updates: unknown }>('forecast/latest.json', { updates: {} })).updates });
}
console.log(`Rebuilt observed accuracy from ${selected.size} distinct interval/lead cases; policies unchanged.`);
