import { useId, useState } from 'react';
import { resource } from '../data/resource';
import { useVisibleResource } from '../hooks/useVisibleResource';
import { getLocalDate, useLocalNow, timeAgo } from '../hooks/useLocalTime';
import { validateWidget } from '../forecast/widget';
import type { WidgetProduct } from '../forecast/widget';
import './Widgets.css';

const load = (signal: AbortSignal) => resource('forecast:widget', 15 * 60_000, async () => {
  const response = await fetch(`${import.meta.env.BASE_URL}data/forecast/widget.json`, { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error(`Widget forecast HTTP ${response.status}`);
  return validateWidget(await response.json());
});
const number = (v: number | null | undefined, suffix = '') => typeof v === 'number' ? `${Math.round(v)}${suffix}` : '—';
function WeatherArtwork({ icon, night }: { icon: string | null | undefined; night: boolean }) {
  const id = useId().replace(/:/g, '');
  const clear = icon === 'sun' || icon === 'moon';
  const partly = icon === 'partly-cloudy' || icon === 'cloud-moon' || icon === 'showers';
  const wet = icon === 'rain' || icon === 'showers' || icon === 'storm';
  return <svg className="widget-artwork" viewBox="0 0 180 140" aria-hidden="true"><defs><linearGradient id={`${id}cloud`} x2="0" y2="1"><stop stopColor="#f5fbff" /><stop offset="1" stopColor="#b5cede" /></linearGradient><radialGradient id={`${id}glow`}><stop stopColor={night ? '#dce9ff' : '#ffd78b'} stopOpacity=".24" /><stop offset="1" stopColor="#ffd78b" stopOpacity="0" /></radialGradient></defs><circle cx="94" cy="57" r="65" fill={`url(#${id}glow)`} />{night && <g fill="#dce7fb" opacity=".65"><circle cx="34" cy="28" r="1.3" /><circle cx="140" cy="24" r="1" /><circle cx="149" cy="80" r="1.5" /><circle cx="29" cy="88" r="1" /></g>}{(clear || partly) && (night ? <path fill="#e6e8d7" d="M110 25a30 30 0 1 0 31 40 27 27 0 0 1-31-40Z" /> : <circle cx="108" cy="48" r="29" fill="#f3d38e" />)}{!clear && <g fill={`url(#${id}cloud)`}><path d="M45 98a21 21 0 0 1-2-42 30 30 0 0 1 57-8 24 24 0 0 1 25 47Z" opacity=".6" /><path d="M52 110a23 23 0 0 1-2-46 32 32 0 0 1 61 3 22 22 0 1 1 21 43Z" /></g>}{wet && <g stroke="#91cce9" strokeWidth="5" strokeLinecap="round"><path d="m69 120-4 10m29-10-4 10m29-10-4 10" /></g>}{icon === 'snow' && <g fill="#e7f4ff"><circle cx="67" cy="124" r="3" /><circle cx="94" cy="130" r="3" /><circle cx="120" cy="122" r="3" /></g>}{icon === 'storm' && <path d="m98 95-16 27h13l-7 16 29-32h-16l8-11Z" fill="#f2cf80" />}{icon === 'fog' && <g stroke="#a5bece" strokeWidth="4" strokeLinecap="round"><path d="M52 119h77M64 130h58" /></g>}</svg>;
}
function WidgetPreview({ data, compact, now }: { data: WidgetProduct | null; compact?: boolean; now: number }) {
  const hour = data && now <= data.expiresAt ? data.hours.find(h => h.start <= now && h.end > now) : null;
  const day = data?.days.find(d => d.date === getLocalDate(new Date(now)));
  const night = hour?.isDay === 0;
  const rain = day?.rainMm;
  return <div className={`widget-preview ${compact ? 'widget-preview--small' : 'widget-preview--wide'} ${night ? 'widget-preview--night' : ''}`} aria-label={`${compact ? 'Small' : 'Wide'} weather widget preview`}>
    <div className="widget-preview-top"><span>Peterborough</span>{!compact && <small>{data ? `Forecast · ${timeAgo(data.generatedAt)}` : 'Forecast'}</small>}</div>
    <WeatherArtwork icon={hour?.icon} night={night} />
    <div className="widget-preview-temperature">{number(hour?.temperature, '°')}</div><div className="widget-preview-condition">{hour?.condition ?? 'Forecast unavailable'}</div>
    <p className="widget-preview-extremes">H {number(day?.high, '°')} <span>L {number(day?.low, '°')}</span></p>
    <div className="widget-preview-metrics"><div><span>Rain today</span><strong>{rain === null || rain === undefined ? '—' : rain > 0 && rain < .1 ? '<0.1 mm' : `${rain.toFixed(1)} mm`}</strong></div><div><span>Wind now</span><strong>{number(hour?.windMph, ' mph')}</strong></div>{!compact && <div><span>Peak gust</span><strong>{number(day?.gustMph, ' mph')}</strong></div>}</div>
    {compact && <small className="widget-preview-age">{data ? now > data.expiresAt ? 'Forecast overdue' : `Forecast · ${timeAgo(data.generatedAt)}` : 'Open the weather app'}</small>}
  </div>;
}

export function Widgets() {
  const result = useVisibleResource('forecast:widget', 15 * 60_000, load);
  const now = useLocalNow().getTime();
  const [copied, setCopied] = useState(false);
  const [script, setScript] = useState('');
  const [error, setError] = useState('');
  const scriptUrl = `${import.meta.env.BASE_URL}widgets/Peterborough%20Weather.js`;
  const copyScript = async () => {
    setError('');
    try {
      const response = await fetch(scriptUrl); if (!response.ok) throw new Error('Download unavailable');
      const source = await response.text();
      try { await navigator.clipboard.writeText(source); setCopied(true); }
      catch { setScript(source); }
    } catch { setError('The script could not be copied. Use the download link below.'); }
  };
  return <div className="view-widgets">
    <div className="widgets-intro"><p className="eyebrow">A little local perspective</p><h1>A little weather.<br />Right where you need it.</h1><p>A calm, clear forecast for your phone’s home screen. Your familiar Peterborough weather, one glance away.</p></div>
    <div className="widget-preview-gallery"><div><WidgetPreview data={result?.data ?? null} compact now={now} /><span className="widget-size-label">Small · the essentials</span></div><div><WidgetPreview data={result?.data ?? null} now={now} /><span className="widget-size-label">Wide · a little more detail</span></div></div>
    <p className="widget-preview-note">Previews use the app’s shared forecast. The home-screen appearance varies slightly by phone and widget size. Tap a widget to open the full forecast.</p>
    <div className="widget-install-grid">
      <section className="widget-install-card"><span className="widget-platform">Android</span><h2>Make room for the weather.</h2><p>A small companion app adds the widget to your home screen. Resize it for the compact or wide layout.</p><a className="widget-primary-button" href="https://github.com/Fenlanddavid/peterborough-weather/releases/download/widgets-v1.0.2/peterborough-weather.apk">Download Android widget</a><ol><li>Download and install the widget app. Android may ask you to allow installation from your browser.</li><li>Open <strong>Peterborough Weather</strong> and tap <strong>Add to home screen</strong>.</li><li>Place it, then long-press and resize it to suit your screen.</li></ol><p className="widget-install-small">You can also find it by long-pressing your home screen and opening Widgets. Version 1.0.2 shows the result when you tap refresh. Install over the existing app to update. Android 8 or later. <a href="https://github.com/Fenlanddavid/peterborough-weather/releases/tag/widgets-v1.0.2">Download details and checksum</a>.</p></section>
      <section className="widget-install-card"><span className="widget-platform">iPhone & iPad</span><h2>A quieter home screen.</h2><p>The iPhone widget runs through Scriptable, with small, medium and large layouts. Setup is needed once.</p><div className="widget-install-actions"><a className="widget-secondary-button" href="https://apps.apple.com/gb/app/scriptable/id1405459188">Get Scriptable</a><button className="widget-primary-button" onClick={copyScript}>{copied ? 'Script copied' : 'Copy widget script'}</button></div><ol><li>Install and open Scriptable.</li><li>Tap <strong>Copy widget script</strong> here. In Scriptable, tap <strong>+</strong>, paste it and name it <strong>Peterborough Weather</strong>. Run it once to preview.</li><li>Long-press your home screen, choose <strong>Edit → Add Widget → Scriptable</strong>, then choose a size.</li><li>Edit the new widget and select the <strong>Peterborough Weather</strong> script.</li></ol>{script && <label className="widget-script-fallback">Select and copy this script<textarea readOnly value={script} onFocus={e => e.currentTarget.select()} /></label>}{error && <p role="status">{error}</p>}<p className="widget-install-small">Alternatively, <a href={scriptUrl} download="Peterborough Weather.js">download the widget script</a>. Its refresh timing is controlled by iOS.</p></section>
    </div>
    <p className="widget-preview-note">Both widgets use the same published forecast as the app. They keep saved data offline, show the original forecast update time and mark overdue data. Neither needs your location, an API key or an account.</p>
  </div>;
}
