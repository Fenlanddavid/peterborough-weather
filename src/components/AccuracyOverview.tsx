import type { AccuracyProduct, AccuracyRow } from '../verification/accuracy';
import { WeatherIcon } from './WeatherIcon';

interface Props { data: AccuracyProduct; windowDays: number; band: number }

function Evidence({ row, location, rain = false }: { row: AccuracyRow; location: string; rain?: boolean }) {
  return <p className="accuracy-evidence">{location}<br />{row.matched.toLocaleString('en-GB')} {rain ? 'three-hour checks' : 'hourly checks'} · {Math.round(row.coverage * 100)}% of possible {rain ? 'periods' : 'hours'} checked.</p>;
}

export function AccuracyOverview({ data, windowDays, band }: Props) {
  const rows = data.rows.filter(row => row.windowDays === windowDays && row.band === band);
  // Keep each observation site and forecast range separate; they are not independent samples to pool.
  const temperature = rows.find(row => row.variable === 'temperature_2m' && row.location === 'EGXT')
    ?? rows.find(row => row.variable === 'temperature_2m');
  const rain = rows.find(row => row.variable === 'precipitation' && row.location.startsWith('EA:'))
    ?? rows.find(row => row.variable === 'precipitation');
  const locationName = (row: AccuracyRow) => data.locations.find(location => location.id === row.location)?.name ?? row.location;
  return <div className="accuracy-overview">
    <section className="accuracy-result accuracy-result--temperature" aria-labelledby="accuracy-temperature-title">
      <div className="accuracy-result-heading"><span className="accuracy-result-icon"><WeatherIcon name="sun" /></span><h2 id="accuracy-temperature-title">Temperature</h2></div>
      {temperature?.scores ? <>
        <p className="accuracy-value" data-testid="temperature-error">{temperature.scores.primary.toFixed(1)}<span>°C</span></p>
        <p className="accuracy-value-label">Average difference from the real temperature.</p>
        {temperature.within2 !== null && <p className="accuracy-within"><strong>{Math.round(temperature.within2 * 100)}%</strong> of checks were within 2°C.</p>}
        <Evidence row={temperature} location={locationName(temperature)} />
      </> : <><p className="accuracy-empty">Still collecting</p><p>There aren’t any temperature checks for this range yet.</p></>}
    </section>
    <section className="accuracy-result accuracy-result--rain" aria-labelledby="accuracy-rain-title">
      <div className="accuracy-result-heading"><span className="accuracy-result-icon"><WeatherIcon name="drop" /></span><h2 id="accuracy-rain-title">Rainfall</h2></div>
      {rain?.scores ? <>
        <p className="accuracy-value" data-testid="rain-error">{rain.scores.primary.toFixed(2)}<span>mm</span></p>
        <p className="accuracy-value-label">Average difference in each 3-hour rain total.</p>
        <p className="accuracy-rain-note">Includes dry periods, which can make the error look smaller.</p>
        <Evidence row={rain} location={locationName(rain)} rain />
      </> : <><p className="accuracy-empty">Still collecting</p><p>There aren’t any rainfall checks for this range yet.</p></>}
    </section>
  </div>;
}
