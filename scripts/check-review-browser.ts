/** Production browser regression using a restored real snapshot; upstream calls
 * are intercepted. Checks request routing and presentation, not weather skill. */
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:5187/peterborough-weather/';
const product = JSON.parse(await readFile(new URL('../public/data/forecast/latest.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const results = [];
try {
  for (const width of [390, 320, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', timezoneId: 'America/New_York' });
    const providerRequests: string[] = [];
    await context.route('https://**', route => {
      if (/single-runs-api|ensemble-api|api\.open-meteo/.test(new URL(route.request().url()).hostname)) providerRequests.push(route.request().url());
      return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.clock.install({ time: new Date(product.generatedAt + 60000) });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Refresh forecast', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Current hour', exact: true }).waitFor();
    // Every selected calendar day opens at local 09:00, with its overnight hours retained.
    for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
      await page.locator('.day-card').nth(dayIndex).click();
      await page.waitForFunction(() => {
        const strip = document.querySelector('.hourly-scroll')!;
        const morning = strip.querySelector('[data-local-time="09:00"]');
        return !!morning && Math.abs(morning.getBoundingClientRect().left - strip.getBoundingClientRect().left) < 1;
      });
      const morningPosition = await page.locator('.hourly-scroll').evaluate(e => e.scrollLeft);
      assert.ok(morningPosition > 0, 'overnight hours remain to the left of 09:00');
      assert.match(await page.locator('.hourly-time').first().innerText(), /^00:00/);
      assert.match(await page.locator('.hourly-time').last().innerText(), /^23:00/);
      await page.getByRole('button', { name: 'Earlier hours', exact: true }).click();
      await page.waitForFunction(start => document.querySelector('.hourly-scroll')!.scrollLeft < start - 5, morningPosition);
      const earlierPosition = await page.locator('.hourly-scroll').evaluate(e => e.scrollLeft);
      await page.clock.fastForward(60_000);
      assert.ok((await page.locator('.hourly-scroll').evaluate(e => e.scrollLeft)) < morningPosition, 'clock updates preserve manual browsing');
      await page.getByRole('button', { name: 'Later hours', exact: true }).click();
      await page.waitForFunction(start => document.querySelector('.hourly-scroll')!.scrollLeft > start + 5, earlierPosition);
      // Re-selecting the same card also returns to 09:00.
      await page.locator('.day-card').nth(dayIndex).click();
      await page.waitForFunction(start => Math.abs(document.querySelector('.hourly-scroll')!.scrollLeft - start) < 1, morningPosition);
    }
    await page.locator('.day-card').nth(1).click();
    const hours = page.locator('.hourly-item');
    const tomorrowHours = await hours.count();
    assert.ok([23, 24, 25].includes(tomorrowHours));
    assert.match(await hours.first().locator('.hourly-time').innerText(), /^00:00/);
    assert.match(await hours.nth(1).locator('.hourly-time').innerText(), /^01:00/);
    await page.getByRole('button', { name: 'Later hours', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.hourly-scroll')!.scrollLeft > 0);
    await page.getByRole('button', { name: 'Midnight', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.hourly-scroll')!.scrollLeft < 1);
    assert.doesNotMatch(await page.locator('.hourly-grid').innerText(), /See [36]h window|Showers possible risk/i);
    await page.locator('.rain-windows summary').click();
    assert.equal(await page.locator('.rain-windows').getAttribute('open'), '');
    assert.ok(await page.locator('.rain-windows li').count());
    await page.locator('.forecast-uncertainty summary').click();
    assert.match(await page.locator('.forecast-uncertainty').innerText(), /uncalibrated model spread/);
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(pageWidth <= width, `Forecast page overflow: ${pageWidth}/${width}`);
    await page.screenshot({ path: `/tmp/weather-review-forecast-${width}.png`, fullPage: true });
    assert.deepEqual(providerRequests, [], 'fresh shared forecasts and ensembles require no direct model requests');
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: 'Accuracy', exact: true }).click();
    await page.getByRole('heading', { name: 'Forecast accuracy', exact: true }).waitFor();
    await page.getByTestId('temperature-error').waitFor();
    await page.getByTestId('rain-error').waitFor();
    assert.equal(await page.locator('.accuracy-technical').getAttribute('open'), null);
    await page.locator('.accuracy-technical > summary').click();
    await page.getByRole('heading', { name: 'Wittering (regional station)', exact: true }).waitFor();
    assert.ok(await page.locator('.view-accuracy table tbody tr').count() >= 5);
    await page.getByLabel('Measure', { exact: true }).selectOption('precipitation_probability');
    await page.getByRole('heading', { name: 'Nearby EA rain gauge', exact: true }).waitFor();
    assert.match(await page.locator('.view-accuracy').innerText(), /Brier/);
    const accuracyWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(accuracyWidth <= width, `Accuracy page overflow: ${accuracyWidth}/${width}`);
    await page.screenshot({ path: `/tmp/weather-review-accuracy-${width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: 'Trends', exact: true }).click();
    await page.locator('.view-trends').waitFor();
    await page.waitForTimeout(700);
    assert.deepEqual(providerRequests, [], 'fresh shared comparisons require no direct model backfill');
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: 'Widgets', exact: true }).click();
    await page.locator('.widget-preview-temperature').first().waitFor();
    await page.waitForTimeout(400);
    assert.notEqual(await page.locator('.widget-preview-temperature').first().innerText(), '—');
    assert.match(await page.getByRole('link', { name: 'Download Android widget', exact: true }).getAttribute('href') ?? '', /releases\/download\/widgets-v1\.0\.1\/peterborough-weather\.apk/);
    await page.getByRole('button', { name: 'Copy widget script', exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes('Script copied') || !!document.querySelector('.widget-script-fallback textarea'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await page.locator('.widget-preview-age').evaluate(e => e.getBoundingClientRect().bottom < e.parentElement!.getBoundingClientRect().bottom), 'the small preview keeps the source timestamp visible');
    await page.screenshot({ path: `/tmp/weather-widgets-${width}.png`, fullPage: true });
    assert.deepEqual(errors, []);
    results.push({ width, tomorrowHours, selectedDaysOpenAt09: 7, earlierAndLaterScrolling: true, repeatedSelectionResetsTo09: true, clockPreservesManualScroll: true, midnight: true, rainWindows: true, uncertainty: true, accuracy: true, widgets: true, providerRequests: providerRequests.length, pageErrors: errors });
    await context.close();
  }
  await writeFile(new URL('../docs/review-browser-smoke.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
  console.log(JSON.stringify(results, null, 2));
} finally { await browser.close(); }
