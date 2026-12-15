import { readFile, appendFile } from 'node:fs/promises';
import { ensembleIsRecent } from '../src/forecast/ensembles.ts';
import type { EnsembleSnapshot } from '../src/forecast/ensembles.ts';
const root = new URL('../public/data/', import.meta.url);
const now = Date.now();
const problems: string[] = [];
if (process.env.COLLECTOR_OUTCOME === 'failure') problems.push('App forecast collector failed; the previous snapshot was retained');
if (process.env.METAR_OUTCOME === 'failure') problems.push('METAR collection failed; the previous observations were retained');
const lines = ['## Weather collection health', ''];
for (const [file, field, hours] of [['forecast/latest.json', 'generatedAt', 2], ['obs/egxt.json', 'sourceTime', 3], ['forecast/accuracy.json', 'evaluatedAt', 30]] as const) {
  try {
    const data = JSON.parse(await readFile(new URL(file, root), 'utf8'));
    const time = data[field];
    if (!Number.isFinite(time) || time > now || now - time > hours * 3600000) throw new Error(`expected data within ${hours} hours`);
    lines.push(`- ${file}: ${new Date(time).toISOString()}`);
    if (file === 'forecast/latest.json') {
      const checked = Object.values(data.updates ?? {}).map((u: any) => u?.checkedAt).filter(Number.isFinite);
      const newestCheck = checked.length ? Math.max(...checked) : 0;
      if (!newestCheck || now - newestCheck > 3 * 3600000) problems.push('forecast/latest.json: no Open-Meteo model metadata refreshed within 3 hours');
      else lines.push(`- Open-Meteo metadata checked: ${new Date(newestCheck).toISOString()} (${checked.length} models)`);
    }
  } catch (error) { problems.push(`${file}: ${String(error)}`); }
}
try {
  const ensembles = JSON.parse(await readFile(new URL('forecast/ensembles.json', root), 'utf8'));
  const snapshots: EnsembleSnapshot[] = Array.isArray(ensembles.snapshots) ? ensembles.snapshots : [];
  const recent = snapshots.filter(s => ensembleIsRecent(s, now));
  if (!recent.length) problems.push('forecast/ensembles.json: no recent ensemble snapshots available for rain/gust probabilities');
  else lines.push(`- forecast/ensembles.json: ${recent.length}/${snapshots.length} recent snapshots`);
} catch (error) { problems.push(`forecast/ensembles.json: ${String(error)}`); }
try {
  const health = JSON.parse(await readFile(new URL('forecast/health.json', root), 'utf8'));
  if (health.collectionGapHours > 2) lines.push(`- Collection recovered after a ${health.collectionGapHours.toFixed(1)} hour gap. GitHub scheduling is best effort.`);
  for (const failure of health.sourceFailures ?? []) lines.push(`- Retained source fallback: ${failure}`);
} catch { problems.push('Collection health product unavailable'); }
for (const problem of problems) lines.push(`- **Overdue or unavailable:** ${problem}`);
console.log(lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
if (problems.length) process.exitCode = 1;
