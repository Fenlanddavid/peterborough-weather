/** Accuracy presentation: selected cohorts, empty/stale/error states and compact layouts. */
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import type { AccuracyProduct } from '../src/verification/accuracy.ts';
const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:5187/peterborough-weather/';
const snapshot = JSON.parse(await readFile(new URL('../public/data/forecast/latest.json', import.meta.url), 'utf8'));
const accuracy: AccuracyProduct = JSON.parse(await readFile(new URL('../public/data/forecast/accuracy.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const results = [];
try {
  for (const width of [320, 411, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', timezoneId: 'America/New_York' });
    await context.route('https://**', route => route.fulfill({ status: 503, body: '{}' }));
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.clock.install({ time: new Date(snapshot.generatedAt + 60000) });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: 'Accuracy', exact: true }).click();
    await page.getByTestId('temperature-error').waitFor();
    await page.getByTestId('rain-error').waitFor();
    const checkCohort = async (days: number, band: number) => {
      const temperature = accuracy.rows.find(r => r.windowDays === days && r.band === band && r.variable === 'temperature_2m' && r.location === 'EGXT')!;
      const rain = accuracy.rows.find(r => r.windowDays === days && r.band === band && r.variable === 'precipitation' && r.location.startsWith('EA:'))!;
      assert.equal(await page.getByTestId('temperature-error').innerText(), `${temperature.scores!.primary.toFixed(1)}°C`);
      assert.equal(await page.getByTestId('rain-error').innerText(), `${rain.scores!.primary.toFixed(2)}mm`);
      assert.match(await page.locator('.accuracy-within').innerText(), new RegExp(`${Math.round(temperature.within2! * 100)}%`));
      assert.ok((await page.locator('.accuracy-evidence').first().innerText()).includes(`${temperature.matched.toLocaleString('en-GB')} hourly checks`));
    };
    await checkCohort(28, 2);
    assert.equal(await page.locator('.accuracy-technical').getAttribute('open'), null);
    assert.equal(await page.getByLabel('Measure', { exact: true }).isVisible(), false);
    assert.ok(!/Brier|frozen candidates|MAE|validation weeks/.test(await page.locator('.view-accuracy').innerText()), 'technical language stays out of the overview');
    assert.match(await page.locator('.accuracy-local-note').innerText(), /central Peterborough isn’t measured directly/);
    await page.locator('.view-accuracy').screenshot({ path: `/tmp/weather-accuracy-simple-${width}.png` });
    await page.getByRole('button', { name: '7 days', exact: true }).click();
    await page.getByLabel('Forecast ahead', { exact: true }).selectOption('4');
    await checkCohort(7, 4);
    await page.getByRole('button', { name: '28 days', exact: true }).click();
    await page.getByLabel('Forecast ahead', { exact: true }).selectOption('0');
    await checkCohort(28, 0);
    const widthBefore = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(widthBefore <= width, `Overview overflow: ${widthBefore}/${width}`);
    await page.locator('.accuracy-technical > summary').click();
    await page.getByLabel('Measure', { exact: true }).selectOption('precipitation_probability');
    await page.getByRole('heading', { name: 'Nearby EA rain gauge', exact: true }).waitFor();
    assert.match(await page.locator('.accuracy-technical-content').innerText(), /Brier/);
    assert.ok(await page.locator('.accuracy-scroll tbody tr').count() >= 5);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    results.push({ width, exactCohorts: true, simpleDefault: true, detailsAvailable: true, noPageOverflow: true, pageErrors: errors });
    await context.close();
  }
  for (const scenario of ['empty', 'zero', 'stale', 'unavailable'] as const) {
    const context = await browser.newContext({ viewport: { width: 411, height: 900 }, serviceWorkers: 'block' });
    await context.route('https://**', route => route.fulfill({ status: 503, body: '{}' }));
    await context.route('**/data/forecast/accuracy.json', route => {
      if (scenario === 'unavailable') return route.fulfill({ status: 503, body: '{}' });
      const data = structuredClone(accuracy);
      if (scenario === 'empty') data.rows = [];
      if (scenario === 'stale') data.evaluatedAt = snapshot.generatedAt - 31 * 3600_000;
      if (scenario === 'zero') for (const row of data.rows) if (row.variable === 'temperature_2m' && row.scores) {
        row.scores.primary = 0; row.scores.bias = 0; row.within1 = 1; row.within2 = 1;
      }
      return route.fulfill({ status: 200, json: data });
    });
    const page = await context.newPage();
    await page.clock.install({ time: new Date(snapshot.generatedAt + 60000) });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: 'Accuracy', exact: true }).click();
    if (scenario === 'empty') { await page.getByText('Still collecting', { exact: true }).first().waitFor(); assert.equal(await page.locator('.accuracy-empty').count(), 2); assert.equal(await page.getByTestId('temperature-error').count(), 0); }
    if (scenario === 'zero') { await page.getByTestId('temperature-error').waitFor(); assert.equal(await page.getByTestId('temperature-error').innerText(), '0.0°C'); }
    if (scenario === 'stale') await page.getByText(/These results are overdue for an update/).waitFor();
    if (scenario === 'unavailable') await page.getByText('Results are unavailable just now. Please try again later.', { exact: true }).waitFor();
    results.push({ scenario, passed: true });
    await context.close();
  }
  await writeFile(new URL('../docs/accuracy-screen-validation.json', import.meta.url), JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2) + '\n');
  console.log(JSON.stringify(results, null, 2));
} finally { await browser.close(); }
