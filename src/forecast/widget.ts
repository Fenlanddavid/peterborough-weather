import type { CachedRun } from '../types.ts';
import type { ForecastContext } from './signals.ts';
import type { EnsembleIndex } from './events.ts';
import { buildForecastSignals } from './signals.ts';
import { buildForecastBriefing } from '../metrics/forecastSummary.ts';
import { buildHourlySlot } from '../metrics/hourlySlot.ts';
import { HOUR, isoHour, msToMph, finite } from '../data/contracts.ts';
import { LOCATION } from '../config/models.ts';

export interface WidgetProduct {
  schema: 1; generatedAt: number; expiresAt: number; timezone: 'Europe/London'; location: typeof LOCATION;
  days: { date: string; label: string; high: number | null; low: number | null; rainMm: number | null; rainProbability: number | null; windMph: number | null; gustMph: number | null; condition: string; icon: string | null }[];
  hours: { start: number; end: number; temperature: number | null; windMph: number | null; gustMph: number | null; condition: string; icon: string | null; isDay: number | null; cached: boolean }[];
}
export function buildWidgetProduct(runs: CachedRun[], context: ForecastContext, ensembles: EnsembleIndex, generatedAt: number): WidgetProduct {
  const hour = Math.floor(generatedAt / HOUR) * HOUR;
  const signals = buildForecastSignals(runs, hour, context);
  const briefing = buildForecastBriefing(runs, new Date(hour), { wholeToday: true, context, ensembles });
  const hours = Array.from({ length: 48 }, (_, i) => {
    const h = buildHourlySlot(signals, isoHour(hour + i * HOUR), ensembles);
    return { start: h.start, end: h.end, temperature: h.temperature, windMph: h.wind === null ? null : msToMph(h.wind), gustMph: h.gust === null ? null : msToMph(h.gust), condition: h.condition.label, icon: h.condition.icon, isDay: h.daylight, cached: h.cached };
  });
  return { schema: 1, generatedAt, expiresAt: generatedAt + 6 * HOUR, timezone: 'Europe/London', location: LOCATION,
    days: briefing.days.map(d => ({ date: d.date, label: d.label, high: d.high, low: d.low, rainMm: d.rainMm, rainProbability: d.precipitation.basis === 'ensemble-probability' ? d.precipitation.value : null, windMph: d.windMph, gustMph: d.gustMph, condition: d.condition.label, icon: d.condition.icon })), hours };
}
export function validateWidget(raw: unknown): WidgetProduct {
  const p = raw as WidgetProduct;
  if (!p || p.schema !== 1 || p.timezone !== 'Europe/London' || !finite(p.generatedAt) || !finite(p.expiresAt) || p.expiresAt !== p.generatedAt + 6 * HOUR || p.location?.name !== LOCATION.name || p.location.latitude !== LOCATION.latitude || p.location.longitude !== LOCATION.longitude || !Array.isArray(p.days) || p.days.length > 7 || !Array.isArray(p.hours) || p.hours.length > 48) throw new RangeError('Invalid widget forecast');
  if (p.hours.some(h => !h || !finite(h.start) || h.end - h.start !== HOUR || typeof h.condition !== 'string' || h.temperature !== null && !finite(h.temperature) || h.windMph !== null && (!finite(h.windMph) || h.windMph < 0))) throw new RangeError('Invalid widget hours');
  if (p.days.some(d => !d || !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || typeof d.label !== 'string' || typeof d.condition !== 'string' || [d.high, d.low, d.rainMm, d.windMph, d.gustMph, d.rainProbability].some(v => v !== null && !finite(v)) || d.rainProbability !== null && (d.rainProbability < 0 || d.rainProbability > 1))) throw new RangeError('Invalid widget days');
  return p;
}
