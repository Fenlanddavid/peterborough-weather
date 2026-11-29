import { finite } from '../data/contracts.ts';
import { leadBand } from '../forecast/policy.ts';
import { matchLearning, independentCases, scoreCases, DAY, WEEK, weekStart } from './learning.ts';
import type { LearningCase, LearningObservation, LearningState, Scores } from './learning.ts';

export const BAND_LABELS = ['0–6 hours', '6–24 hours', '24–48 hours', '2–5 days', '5–7 days'];
export interface AccuracyRow {
  location: string; variable: string; band: number; windowDays: number;
  range: [number, number] | null; leadRange: [number, number] | null;
  expected: number; observations: number; matched: number; coverage: number;
  scores: Scores | null; defaultScores: Scores | null;
  within1: number | null; within2: number | null; wetEvents: number | null;
  sampleFrequencyReference: number | null;
}
export interface AccuracyProduct { schema: 1; evaluatedAt: number; rows: AccuracyRow[]; locations: { id: string; name: string; latitude: number; longitude: number }[] }
export function buildAccuracy(cases: LearningCase[], observations: LearningObservation[], now: number, locations: AccuracyProduct['locations']): AccuracyProduct {
  const groups = new Map<string, ReturnType<typeof matchLearning>>();
  for (const row of matchLearning(cases, observations)) {
    if (row.end > now || row.start < now - 28 * DAY) continue;
    const key = `${row.location}|${row.variable}|${leadBand(row.leadHours)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const rows: AccuracyRow[] = [];
  for (const location of locations) for (const variable of ['temperature_2m', 'precipitation', 'precipitation_probability']) {
    const obs = observations.filter(o => o.location === location.id && o.variable === variable && o.quality === 'accepted' && o.end <= now);
    if (!obs.length) continue;
    for (const windowDays of [7, 28]) for (let band = 0; band < 5; band++) {
      const start = now - windowDays * DAY;
      const selected = independentCases((groups.get(`${location.id}|${variable}|${band}`) ?? []).filter(r => r.start >= start));
      const isProbability = variable === 'precipitation_probability';
      const scores = selected.length ? scoreCases(selected, selected.map(r => r.activeValue)) : null;
      const events = selected.filter(r => r.observed >= (isProbability ? 0.5 : 0.2)).length;
      const freq = selected.length ? events / selected.length : null;
      rows.push({ location: location.id, variable, band, windowDays,
        range: selected.length ? [selected[0].start, selected.at(-1)!.end] : null,
        leadRange: selected.length ? [Math.min(...selected.map(r => r.leadHours)), Math.max(...selected.map(r => r.leadHours))] : null,
        expected: windowDays * (variable === 'temperature_2m' ? 24 : 8), observations: obs.filter(o => o.start >= start).length,
        matched: selected.length, coverage: selected.length / (windowDays * (variable === 'temperature_2m' ? 24 : 8)), scores,
        defaultScores: selected.length ? scoreCases(selected, selected.map(r => r.defaultValue)) : null,
        within1: variable === 'temperature_2m' && selected.length ? selected.filter(r => Math.abs(r.activeValue - r.observed) <= 1).length / selected.length : null,
        within2: variable === 'temperature_2m' && selected.length ? selected.filter(r => Math.abs(r.activeValue - r.observed) <= 2).length / selected.length : null,
        wetEvents: variable !== 'temperature_2m' ? events : null,
        sampleFrequencyReference: isProbability && freq !== null ? freq * (1 - freq) : null,
      });
    }
  }
  return { schema: 1, evaluatedAt: now, locations, rows };
}
export function validateAccuracy(raw: unknown): AccuracyProduct {
  const p = raw as AccuracyProduct;
  if (!p || p.schema !== 1 || !finite(p.evaluatedAt) || !Array.isArray(p.locations) || !Array.isArray(p.rows) || p.rows.length > 300 || p.locations.some(l => !l || typeof l.id !== 'string' || typeof l.name !== 'string' || !finite(l.latitude) || !finite(l.longitude))) throw new RangeError('Invalid accuracy report');
  for (const r of p.rows) {
    if (!r || !p.locations.some(l => l.id === r.location) || !['temperature_2m', 'precipitation', 'precipitation_probability'].includes(r.variable) || ![7, 28].includes(r.windowDays) || !Number.isInteger(r.band) || r.band < 0 || r.band > 4 || !Number.isInteger(r.matched) || r.matched < 0 || !finite(r.expected) || r.expected <= 0 || !finite(r.observations) || r.observations < 0 || !finite(r.coverage) || r.coverage < 0 || r.coverage > 1 + 1e-9 || r.matched > r.observations || Math.abs(r.coverage - r.matched / r.expected) > 1e-9) throw new RangeError('Invalid accuracy cohort');
    for (const s of [r.scores, r.defaultScores]) if (s !== null && (!s || s.n !== r.matched || !finite(s.primary) || s.primary < 0 || !finite(s.bias) || !Number.isInteger(s.dates) || !Array.isArray(s.reliability) || s.reliability.some(b => !Number.isInteger(b.count) || b.count < 0 || b.forecast !== null && (!finite(b.forecast) || b.forecast < 0 || b.forecast > 1) || b.observed !== null && (!finite(b.observed) || b.observed < 0 || b.observed > 1)))) throw new RangeError('Invalid accuracy scores');
    if (r.matched > 0 && (!r.scores || !r.defaultScores || !r.range || !r.range.every(finite) || !r.leadRange || !r.leadRange.every(finite))) throw new RangeError('Missing accuracy scores');
    for (const fraction of [r.within1, r.within2, r.sampleFrequencyReference]) if (fraction !== null && (!finite(fraction) || fraction < 0 || fraction > 1)) throw new RangeError('Invalid accuracy fraction');
  }
  return p;
}
export function learningProgress(state: LearningState, now: number) {
  const pending = state.candidates.filter(c => c.state === 'pending');
  return {
    status: state.active ? 'active' : pending.length ? 'testing' : 'collecting',
    evaluatedAt: state.evaluatedAt,
    activeVersion: state.active?.version ?? null,
    gates: { trainingCases: 200, trainingDates: 20, wetEvents: 50, dryEvents: 50, validationWeeks: 2, coverage: 0.8 },
    candidates: pending.map(c => ({ id: c.id, location: c.rule.location, variable: c.rule.variable, band: c.rule.band,
      trainingCases: c.trainingCases, trainingDates: c.trainingDates, successfulBlocks: c.blocks.filter(b => b.success).length,
      earliestDecisionAt: weekStart(c.createdAt) + 3 * WEEK + 2 * DAY,
      nextBlockEnd: weekStart(c.createdAt) + (c.blocks.length + 2) * WEEK,
    })),
    checkedAt: now,
  };
}
