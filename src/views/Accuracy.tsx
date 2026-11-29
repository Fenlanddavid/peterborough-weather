import { useState } from 'react';
import { resource } from '../data/resource';
import { useVisibleResource } from '../hooks/useVisibleResource';
import { useLocalNow } from '../hooks/useLocalTime';
import { HOUR } from '../data/contracts';
import { BAND_LABELS, validateAccuracy } from '../verification/accuracy';
import type { learningProgress } from '../verification/accuracy';
import { VerificationPanel } from '../components/VerificationPanel';
import { AccuracyOverview } from '../components/AccuracyOverview';
import './Accuracy.css';

interface Health { generatedAt: number; collectionGapHours: number | null; learning: ReturnType<typeof learningProgress>; sourceFailures: string[] }
const get = async (path: string, signal: AbortSignal) => {
  const response = await fetch(`${import.meta.env.BASE_URL}data/forecast/${path}`, { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};
const loadAccuracy = (signal: AbortSignal) => resource('forecast:accuracy', HOUR, async () => validateAccuracy(await get('accuracy.json', signal)));
const loadHealth = (signal: AbortSignal) => resource<Health>('forecast:health', 15 * 60_000, async () => {
  const h = await get('health.json', signal);
  if (h.schema !== 1 || !Number.isFinite(h.generatedAt) || !h.learning || !['active', 'collecting', 'testing'].includes(h.learning.status) || !Array.isArray(h.learning.candidates) || !Array.isArray(h.sourceFailures) || h.sourceFailures.some((f: unknown) => typeof f !== 'string')) throw new RangeError('Invalid collection status');
  return h;
});
const dateTime = (t: number) => new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' });
const percent = (n: number | null) => n === null ? '—' : `${Math.round(n * 100)}%`;

export function Accuracy() {
  const now = useLocalNow().getTime();
  const report = useVisibleResource('forecast:accuracy', HOUR, loadAccuracy);
  const health = useVisibleResource('forecast:health', 15 * 60_000, loadHealth);
  const [windowDays, setWindowDays] = useState(28);
  const [variable, setVariable] = useState('temperature_2m');
  const [band, setBand] = useState(2);
  const data = report?.data;
  const rows = data?.rows.filter(r => r.windowDays === windowDays && r.variable === variable) ?? [];
  const learning = health?.data?.learning;
  const probability = variable === 'precipitation_probability';
  return <div className="view-accuracy">
    <header className="accuracy-intro"><p className="accuracy-eyebrow">Checked against real weather</p><h1>Forecast accuracy</h1><p>How close were our forecasts? Here’s the simple picture.</p></header>
    <div className="accuracy-simple-controls">
      <label>Forecast ahead<select aria-label="Forecast ahead" value={band} onChange={e => setBand(Number(e.target.value))}><option value={0}>Next 6 hours</option><option value={1}>6–24 hours ahead</option><option value={2}>1–2 days ahead</option><option value={3}>2–5 days ahead</option><option value={4}>5–7 days ahead</option></select></label>
      <div className="accuracy-period"><span id="accuracy-period-label">Results from the last</span><div role="group" aria-labelledby="accuracy-period-label">{[7, 28].map(days => <button type="button" key={days} aria-pressed={windowDays === days} onClick={() => setWindowDays(days)}>{days} days</button>)}</div></div>
    </div>
    {!data ? <p className="accuracy-loading" role="status">{report?.error ? 'Results are unavailable just now. Please try again later.' : 'Checking the results…'}</p> : <>
      <AccuracyOverview data={data} windowDays={windowDays} band={band} />
      <p className="accuracy-local-note">Lower errors mean closer forecasts. These are checks against nearby weather readings{data.rows.some(row => row.location === 'peterborough' && row.scores) ? '.' : '; central Peterborough isn’t measured directly.'}</p>
      <p className="accuracy-updated" role={report?.error || now - data.evaluatedAt > 30 * HOUR ? 'status' : undefined}>Results updated {dateTime(data.evaluatedAt)}.{report?.error ? ' Refresh failed; showing saved results.' : now - data.evaluatedAt > 30 * HOUR ? ' These results are overdue for an update.' : ''}</p>
    </>}
    <div className="accuracy-learning-note"><span className="accuracy-status-dot" aria-hidden="true" /><p><strong>{learning?.status === 'active' ? 'Tested adjustments in use' : learning?.status === 'testing' ? 'Still checking improvements' : learning ? 'Learning from the weather' : 'Learning status unavailable'}</strong><span>{learning?.status === 'active' ? 'Some validated forecast adjustments are in use and are being monitored.' : learning?.status === 'testing' ? 'Possible adjustments are being tested before they’re used.' : learning ? 'More observations are needed before adjustments can be tested.' : 'The latest learning status could not be loaded.'}</span></p></div>
    <details className="accuracy-technical"><summary>Detailed results &amp; how it works</summary><div className="accuracy-technical-content">
    <section className="accuracy-card" aria-label="Collection and learning status">
      <h2>{learning?.status === 'active' ? 'Validated adjustments active' : learning?.status === 'testing' ? 'Testing future forecast weeks' : 'Collecting evidence'}</h2>
      <p>{learning?.status === 'testing' ? `${learning.candidates.length} frozen candidates are waiting for two full future validation weeks. The default forecast remains active until the gates pass.` : learning?.status === 'active' ? 'Approved adjustments remain under weekly observation checks and automatic rollback.' : 'Training needs at least 200 matched intervals across 20 dates. Rain probabilities also need 50 wet and 50 dry intervals.'}</p>
      {health?.data && <p>Shared collection: {dateTime(health.data.generatedAt)} · {now - health.data.generatedAt > 2 * HOUR ? 'Overdue; the app checks models directly' : 'Current'}{health.data.collectionGapHours !== null && ` · previous collection ${health.data.collectionGapHours.toFixed(1)} hours earlier`}.</p>}
      {learning?.evaluatedAt ? <p>Latest weekly evaluation boundary: {dateTime(learning.evaluatedAt)}. Candidates require at least 80% paired coverage and a meaningful improvement in both validation weeks.</p> : null}
      {learning && learning.candidates.length > 0 && <details><summary>Candidate progress</summary><ul>{learning.candidates.map(c => <li key={c.id}>{c.location} · {c.variable === 'temperature_2m' ? 'temperature' : c.variable} · {c.band === -1 ? 'combined leads' : BAND_LABELS[c.band]}: {c.trainingCases} training intervals / {c.trainingDates} dates; {c.successfulBlocks}/2 successful weeks. Earliest decision: {dateTime(c.earliestDecisionAt)}.</li>)}</ul></details>}
      {health?.data?.sourceFailures.length ? <details><summary>{health.data.sourceFailures.length} source checks need attention</summary><ul>{health.data.sourceFailures.map((failure, i) => <li key={i}>{failure}</li>)}</ul></details> : null}
      {health?.error && <p role="status">Collection status refresh failed. {health.data ? 'Showing its saved timestamp.' : 'Status is currently unavailable.'}</p>}
    </section>
    <div className="accuracy-controls">
      <label>Measure<select aria-label="Measure" value={variable} onChange={e => setVariable(e.target.value)}><option value="temperature_2m">Temperature</option><option value="precipitation">Rain amount (3 hours)</option><option value="precipitation_probability">Rain probability (3 hours)</option></select></label>
    </div>
    {!data ? <p role="status">{report?.error ? 'Accuracy report unavailable. The next successful collection will publish it.' : 'Loading observed accuracy…'}</p> : <>
      <p>Scored {dateTime(data.evaluatedAt)}{now - data.evaluatedAt > 30 * HOUR ? ' · evaluation overdue' : ' · updated daily'}.{report?.error && ' Refresh failed; showing saved results.'}</p>
      <p>{variable === 'temperature_2m' ? 'Average error is MAE in °C; bias is forecast minus observation. Positive bias means too warm.' : probability ? 'Brier score is the average squared probability error, from 0 to 1. Lower is better. The event is at least 0.2 mm in three hours.' : 'Average error is MAE in mm per complete three-hour interval. Dry intervals can make an overall error look small.'}</p>
      {!rows.length && <p>There are no compatible observations for this measure yet.</p>}
      {[...new Set(rows.map(r => r.location))].map(location => <section className="accuracy-card" key={location}>
        <h2>{data.locations.find(l => l.id === location)?.name ?? location}</h2>
        <p className="accuracy-scroll-hint">Scroll across the table for samples, bias and coverage.</p>
        <div className="accuracy-scroll" tabIndex={0} role="region" aria-label="Accuracy by forecast range"><table><thead><tr><th>Forecast range</th><th>{probability ? 'Brier score' : 'Average error'}</th><th>Default on same cases</th><th>{probability ? 'Wet / all' : 'Bias'}</th><th>Matched / expected</th>{variable === 'temperature_2m' && <th>Within 1°C / 2°C</th>}</tr></thead><tbody>{rows.filter(r => r.location === location).map(r => <tr key={r.band}><th scope="row">{BAND_LABELS[r.band]}</th><td>{r.scores ? `${r.scores.primary.toFixed(probability ? 3 : 2)}${probability ? '' : variable === 'temperature_2m' ? '°C' : ' mm'}` : 'Collecting'}</td><td>{r.defaultScores?.primary.toFixed(probability ? 3 : 2) ?? '—'}</td><td>{probability ? `${r.wetEvents ?? 0} / ${r.matched}` : r.scores ? `${r.scores.bias >= 0 ? '+' : ''}${r.scores.bias.toFixed(2)}` : '—'}</td><td>{r.matched} / {r.expected} ({percent(r.coverage)})</td>{variable === 'temperature_2m' && <td>{percent(r.within1)} / {percent(r.within2)}</td>}</tr>)}</tbody></table></div>
        {probability && rows.filter(r => r.location === location && r.scores).map(r => <details key={r.band}><summary>{BAND_LABELS[r.band]}: reliability and rain-event checks</summary><p>Constant sample-frequency reference: {r.sampleFrequencyReference?.toFixed(3)}. This uses the observed frequency in these same cases; it is a descriptive reference, not an independently forecast baseline.</p><p>False alarms among dry intervals: {percent(r.scores!.falseAlarms)}. Misses among wet intervals: {percent(r.scores!.misses)}. Both use a 50% forecast threshold.</p><ul>{r.scores!.reliability.map((b, i) => <li key={i}>{i * 20}–{(i + 1) * 20}% bin: {b.count} intervals; average prediction {percent(b.forecast)}, observed wet frequency {percent(b.observed)}.</li>)}</ul></details>)}
      </section>)}
      <details className="accuracy-card"><summary>How to read these results</summary><p>Each valid interval counts once in each lead band, using its earliest eligible saved forecast. Broad bands therefore favour their longer leads; the same weather can appear in different bands. Scores are descriptive, and weather in one storm is correlated.</p><p>Wittering temperature and the nearby EA gauge provide regional evidence. Central Peterborough has no representative observation feed, so the extra Peterborough Met Office contribution is still unverified. Gusts, snow, cloud and Night Sky suitability have no compatible observation scores. Gauge timestamps assume period ends.</p><p>Observation availability and matched forecast coverage differ. Short-range gaps can prevent a validation week passing even when observations are complete. Missing data is never treated as a successful forecast.</p>{rows.filter(r => r.range).map(r => <p key={`${r.location}:${r.band}`}>{r.location}, {BAND_LABELS[r.band]}: actual leads {r.leadRange![0].toFixed(1)}–{r.leadRange![1].toFixed(1)} h, observations available {r.observations}/{r.expected}, scored {dateTime(r.range![0])}–{dateTime(r.range![1])}.</p>)}</details>
    </>}
    <details className="accuracy-card"><summary>Legacy fixed-lead model comparison</summary><VerificationPanel /></details>
    </div></details>
  </div>;
}
