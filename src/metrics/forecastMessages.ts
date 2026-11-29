import { SNOW_BANNER_PROBABILITY, WIND_BANNER_PROBABILITY } from '../config/forecast.ts';
import { SNOW } from '../forecast/events.ts';
import { eventPercent } from '../data/contracts.ts';
import type { SummaryDay } from './forecastSummary.ts';

export function windOutlook(day: Pick<SummaryDay, 'gustMph' | 'gustEvent'>): string | null {
  const centralTrigger = day.gustMph !== null && day.gustMph >= 30;
  const probability = day.gustEvent.basis === 'ensemble-probability' ? day.gustEvent.value : null;
  if (!centralTrigger && (probability === null || probability < WIND_BANNER_PROBABILITY)) return null;
  const central = day.gustMph === null ? '—' : Math.round(day.gustMph);
  return `${central} mph${!centralTrigger ? ` · ${eventPercent(probability)} chance of 30+` : ''}`;
}

export const snowOutlook = (day: Pick<SummaryDay, 'snowCm' | 'snowEvent'>): boolean =>
  day.snowCm !== null && day.snowCm >= SNOW.threshold ||
  day.snowEvent.basis === 'ensemble-probability' && day.snowEvent.value !== null && day.snowEvent.value >= SNOW_BANNER_PROBABILITY;

export function rainOutlook(day: Pick<SummaryDay, 'rainMm' | 'rainHours' | 'expectedHours' | 'precipitation'>): string {
  if (day.rainMm === null || day.rainHours < day.expectedHours) return 'Rainfall data incomplete or unavailable';
  const probability = day.precipitation.basis === 'ensemble-probability' ? day.precipitation.value : null;
  if (day.rainMm >= 0.5 || probability !== null && probability >= 0.6) return 'Keep an umbrella handy';
  if (probability !== null && probability >= 0.3 || day.precipitation.basis === 'deterministic-agreement' && day.precipitation.value !== null && day.precipitation.value >= 0.5) return 'Some rain possible';
  return 'A mostly dry day';
}

type OutlookHour = Pick<ReturnType<typeof import('./hourlySlot.ts').buildHourlySlot>, 'start' | 'coarseRain' | 'precipitation' | 'rainWindow'>;

export function outdoorAdvice(hours: OutlookHour[], start: number, temperature: number | null): string {
  const remaining = hours.filter(h => h.start >= start);
  const layer = temperature !== null && temperature <= 12 ? 'Take a coat' : '';
  const wet = remaining.find(h => !h.coarseRain && h.precipitation !== null && h.precipitation >= 0.2);
  const wetWindow = remaining.map(h => h.rainWindow).find(w => w.start >= start &&
    ((w.expectedAmount ?? 0) >= 0.5 || (w.basis === 'ensemble-probability' && (w.value ?? 0) >= 0.6)));
  const time = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
  if (wet || wetWindow) {
    const when = wetWindow && (!wet || wetWindow.start < wet.start)
      ? `between ${time(wetWindow.start)} and ${time(wetWindow.end)}`
      : `around ${time(wet!.start)}`;
    return `${layer ? 'Take a coat and an umbrella' : 'Pack an umbrella'} for possible rain ${when}.`;
  }
  const dry = remaining.length > 0 && remaining.every(h =>
    !h.coarseRain && h.precipitation !== null && h.precipitation < 0.1 &&
    h.rainWindow.value !== null && h.rainWindow.value < 0.3);
  if (dry) return layer ? 'Take a coat. It looks mostly dry.' : 'It looks mostly dry for heading outside.';
  if (layer) return 'Take a coat if you’re heading out.';
  return '';
}
