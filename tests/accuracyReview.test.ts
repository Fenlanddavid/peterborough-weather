import test from 'node:test';
import assert from 'node:assert/strict';
import { getHourlyForecastTimes, toLocalTime } from '../src/hooks/useLocalTime.ts';
import { HOUR } from '../src/data/contracts.ts';
import { metadataUrl, boundedRunCandidates, parseModelUpdate } from '../src/api/modelUpdates.ts';
import { DEFAULT_VERSION, MODEL_VERSION, blendValue } from '../src/forecast/policy.ts';
import { buildAccuracy, validateAccuracy } from '../src/verification/accuracy.ts';
import { DAY, fitRule, matchLearning, predictCase } from '../src/verification/learning.ts';
import type { LearningCase, LearningObservation } from '../src/verification/learning.ts';
import { metarLearningObservations } from '../src/verification/observations.ts';
import { indexAgeDays } from '../src/api/teleconnections.ts';

const now = Date.parse('2026-11-29T18:00Z');
const makeCase = (start: number): LearningCase => ({ id: String(start), location: 'EGXT', latitude: 52.611, longitude: -.461, generatedAt: start - HOUR, start, end: start, leadHours: 1, variable: 'temperature_2m', unit: '°C', definition: 'temperature-fixture', sources: [{ modelId: 'gfs_global', family: 'NOAA', value: 12 }, { modelId: 'ecmwf_ifs025', family: 'ECMWF', value: 11 }], sourceVersions: ['fixture'], modelVersion: MODEL_VERSION, defaultVersion: DEFAULT_VERSION, policyVersion: DEFAULT_VERSION, defaultValue: 11.5, activeValue: 11.5, candidates: {} });
const observation = (row: LearningCase): LearningObservation => ({ id: `obs:${row.start}`, location: row.location, latitude: row.latitude, longitude: row.longitude, start: row.start, end: row.end, variable: row.variable, unit: row.unit, definition: row.definition, value: 10, quality: 'accepted', collectedAt: row.end + HOUR });

test('tomorrow includes midnight, 1am and every hour through 11pm; today excludes elapsed hours', () => {
  const tomorrow = getHourlyForecastTimes('2026-11-30', new Date(now));
  assert.equal(tomorrow.length, 24);
  assert.equal(toLocalTime(tomorrow[0], 'time'), '00:00');
  assert.equal(toLocalTime(tomorrow[1], 'time'), '01:00');
  assert.equal(toLocalTime(tomorrow.at(-1)!, 'time'), '23:00');
  const today = getHourlyForecastTimes('2026-11-29', new Date(now + 35 * 60000));
  assert.equal(today.length, 6); assert.equal(toLocalTime(today[0], 'time'), '18:00');
  assert.equal(getHourlyForecastTimes('2026-03-29', new Date('2026-03-28T16:00Z')).length, 23);
  const autumn = getHourlyForecastTimes('2026-10-25', new Date('2026-10-24T16:00Z'));
  assert.equal(autumn.length, 25);
  assert.equal(autumn.filter(t => toLocalTime(t, 'time') === '01:00').length, 2);
});

test('point matching excludes a forecast saved after the actual :50 observation, including old METAR IDs', () => {
  const row = { ...makeCase(now), generatedAt: now - 5 * 60000, leadHours: 5 / 60 };
  const obs = { ...observation(row), observedAt: now - 10 * 60000 };
  assert.equal(matchLearning([row], [obs]).length, 0);
  assert.equal(matchLearning([{ ...row, generatedAt: now - 11 * 60000 }], [obs]).length, 1);
  assert.equal(matchLearning([row], [{ ...obs, observedAt: undefined, id: `EGXT:${now - 10 * 60000}:METAR` }]).length, 0);
  const metar = { station: { id: 'EGXT', name: 'Wittering', latitude: row.latitude, longitude: row.longitude, elevation: 74 }, id: 'actual-time', time: now - 10 * 60000, temperature: 10, wind: null, gust: null, direction: null, raw: 'METAR', fetchedAt: now, reportTime: null, type: 'METAR' };
  assert.equal(metarLearningObservations([metar])[0].observedAt, metar.time);
});

test('a short-horizon model cannot make a supported rain cohort impossible or carry its correction to different sources', () => {
  const rows = Array.from({ length: 30 * 8 }, (_, i) => {
    const c = makeCase(now - 31 * DAY + i * 3 * HOUR);
    c.variable = 'precipitation'; c.unit = 'mm'; c.end = c.start + 3 * HOUR;
    c.sources = c.sources.map(s => ({ ...s, value: s.family === 'ECMWF' ? .2 : .5 }));
    if (i % 12 === 0) c.sources.push({ modelId: 'ukmo_uk_deterministic_2km', family: 'UKMO', value: .3 });
    return { ...c, observed: .2, observationId: `obs:${i}` };
  });
  const fitted = fitRule(rows, 1)!;
  assert.ok(fitted); assert.equal(fitted.temperatureCorrection, 0);
  assert.deepEqual(fitted.sourceModels, ['ecmwf_ifs025', 'gfs_global']);
  assert.ok(fitted.modelFactors.ecmwf_ifs025 > fitted.modelFactors.gfs_global);
  assert.ok(fitted.familyFactors.ECMWF! > fitted.familyFactors.NOAA!);
  assert.ok(fitted.familyFactors.ECMWF! <= 1.25 && fitted.familyFactors.NOAA! >= 0.75);
  const different = rows[0];
  assert.equal(predictCase(different, fitted), blendValue(different.sources, undefined, different.leadHours));
});

test('accuracy reduces repeated predictions to identical intervals and keeps missing coverage visible', () => {
  const a = makeCase(now - 2 * HOUR); const b = makeCase(now - HOUR);
  const duplicate = { ...a, generatedAt: a.generatedAt + 60000, defaultValue: 100, activeValue: 100 };
  const obs = [observation(a), observation(b)];
  const report = validateAccuracy(buildAccuracy([a, duplicate, b], obs, now, [{ id: 'EGXT', name: 'Wittering', latitude: a.latitude, longitude: a.longitude }]));
  const score = report.rows.find(r => r.windowDays === 7 && r.band === 0)!;
  assert.equal(score.matched, 2); assert.equal(score.scores!.primary, 1.5); assert.equal(score.expected, 168);
  assert.equal(score.observations, 2); assert.equal(score.coverage, 2 / 168);
  assert.equal(report.rows.find(r => r.band === 4)!.scores, null);
  const invalid = structuredClone(report); invalid.rows[0].scores!.primary = NaN;
  assert.throws(() => validateAccuracy(invalid));
});

test('GFS publication metadata uses its storage ID; index freshness follows observation dates', () => {
  assert.match(metadataUrl('gfs_global'), /\/ncep_gfs013\//);
  assert.equal(indexAgeDays('2026-10-31', now), 29);
  assert.equal(indexAgeDays('unknown', now), null);
});
test('bounded UKV probes keep the regular comparison cycle when hourly runs are unavailable', () => {
  const update = parseModelUpdate({ last_run_initialisation_time: (now - 4 * HOUR) / 1000, last_run_availability_time: (now - HOUR) / 1000, update_interval_seconds: 3600, temporal_resolution_seconds: 3600 }, now);
  assert.deepEqual(boundedRunCandidates('ukmo_uk_deterministic_2km', update, now), ['2026-11-29T14:00', '2026-11-29T12:00']);
});
