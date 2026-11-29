// Peterborough Weather · Home Screen widget for Scriptable on iPhone/iPad.
// Install once, then choose this script in a small, medium or large Scriptable widget.
// Uses only the app's published forecast; no location or API key is needed.
const HOME = 'https://fenlanddavid.github.io/peterborough-weather/';
const FEED = HOME + 'data/forecast/widget.json';
const fm = FileManager.local();
const cache = fm.joinPath(fm.cacheDirectory(), 'peterborough-weather-widget-v1.json');
const now = Date.now();
let product = null;
function valid(p) {
  return p && p.schema === 1 && p.timezone === 'Europe/London' && p.location && p.location.name === 'Peterborough' && Number.isFinite(p.generatedAt) && p.generatedAt <= now + 300000 && p.expiresAt === p.generatedAt + 21600000 && Array.isArray(p.hours) && p.hours.length <= 48 && Array.isArray(p.days) && p.days.length <= 7;
}
try {
  const request = new Request(FEED); request.timeoutInterval = 12;
  const p = await request.loadJSON();
  if (!valid(p)) throw new Error('Incompatible forecast');
  product = p;
  fm.writeString(cache, JSON.stringify(p));
} catch {
  try { const p = JSON.parse(fm.readString(cache)); if (valid(p)) product = p; } catch {}
}
const hour = product && now <= product.expiresAt ? product.hours.find(h => h.start <= now && h.end > now) : null;
const dateFormatter = new DateFormatter(); dateFormatter.locale = 'en_GB'; dateFormatter.timeZone = 'Europe/London'; dateFormatter.dateFormat = 'yyyy-MM-dd';
const day = product ? product.days.find(d => d.date === dateFormatter.string(new Date(now))) : null;
const family = config.widgetFamily || 'medium';
const compact = family === 'small';
const large = family === 'large' || family === 'extraLarge';
const night = hour && hour.isDay === 0;
const widget = new ListWidget();
widget.url = HOME;
widget.setPadding(compact ? 13 : 14, 18, compact ? 11 : 14, 18);
widget.refreshAfterDate = new Date(now + 30 * 60000);
const gradient = new LinearGradient();
gradient.colors = [new Color(night ? '292c52' : '254762'), new Color('102237'), new Color('0e1d2e')];
gradient.locations = [0, .6, 1]; gradient.startPoint = new Point(0, 0); gradient.endPoint = new Point(1, 1);
widget.backgroundGradient = gradient;
const WHITE = new Color('f4f9fc'), MUTED = new Color('afc7d7'), MINT = new Color('bbdccc');
function text(stack, value, size, color = WHITE, bold = false) {
  const t = stack.addText(String(value)); t.font = bold ? Font.mediumSystemFont(size) : Font.lightSystemFont(size); t.textColor = color; t.lineLimit = 1; t.minimumScaleFactor = .7; return t;
}
function number(value, suffix = '') { return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) + suffix : '—'; }
function rain(value) { return typeof value !== 'number' || !Number.isFinite(value) ? '—' : value > 0 && value < .1 ? '<0.1 mm' : value.toFixed(1) + ' mm'; }
function symbolName(icon) {
  if (icon === 'sun') return 'sun.max.fill';
  if (icon === 'moon') return 'moon.stars.fill';
  if (icon && icon.includes('snow')) return 'cloud.snow.fill';
  if (icon && icon.includes('storm')) return 'cloud.bolt.rain.fill';
  if (icon && (icon.includes('rain') || icon.includes('drizzle'))) return 'cloud.rain.fill';
  if (icon === 'fog') return 'cloud.fog.fill';
  if (icon && (icon.includes('partly') || icon === 'cloud-moon' || icon === 'cloud-stars')) return night ? 'cloud.moon.fill' : 'cloud.sun.fill';
  return 'cloud.fill';
}
function icon(stack, name, size) {
  const sf = SFSymbol.named(symbolName(name)) || SFSymbol.named('cloud.fill');
  const image = stack.addImage(sf.image); image.imageSize = new Size(size, size); image.tintColor = new Color(night ? 'd9e4ef' : 'f1d59a'); image.resizable = true;
}
function metric(stack, label, value) {
  const column = stack.addStack(); column.layoutVertically(); column.spacing = 2;
  text(column, label, 7, MUTED, true); text(column, value, compact ? 11 : 14, WHITE);
}
const title = widget.addStack(); title.centerAlignContent();
text(title, 'PETERBOROUGH', compact ? 9 : 10, MINT, true);
if (!compact) { title.addSpacer(); const stamp = new DateFormatter(); stamp.timeZone = 'Europe/London'; stamp.dateFormat = 'HH:mm'; text(title, product ? 'Forecast · ' + stamp.string(new Date(product.generatedAt)) : 'Set up', 9, MUTED); }
widget.addSpacer(4);
const main = widget.addStack(); main.centerAlignContent();
const left = main.addStack(); left.layoutVertically(); left.spacing = 0;
text(left, hour ? number(hour.temperature, '°') : '—', compact ? 48 : large ? 62 : 50);
text(left, hour ? hour.condition : 'Forecast unavailable', compact ? 10 : 12);
main.addSpacer(); icon(main, hour ? hour.icon : 'cloud', compact ? 40 : 56);
widget.addSpacer(4);
text(widget, 'H ' + number(day && day.high, '°') + '   L ' + number(day && day.low, '°'), 11, MUTED);
widget.addSpacer();
const metrics = widget.addStack(); metrics.centerAlignContent();
metric(metrics, 'RAIN TODAY', rain(day && day.rainMm)); metrics.addSpacer();
metric(metrics, 'WIND NOW', number(hour && hour.windMph, ' mph'));
if (!compact) { metrics.addSpacer(); metric(metrics, 'PEAK GUST', number(day && day.gustMph, ' mph')); }
if (large && product) {
  widget.addSpacer(18);
  const forecast = widget.addStack(); forecast.centerAlignContent();
  for (const d of product.days.filter(d => d.date > dateFormatter.string(new Date(now))).slice(0, 3)) {
    const col = forecast.addStack(); col.layoutVertically(); col.spacing = 8; col.centerAlignContent();
    text(col, d.label.slice(0, 3), 11, MUTED, true); icon(col, d.icon, 30); text(col, number(d.high, '°') + '  ' + number(d.low, '°'), 14); forecast.addSpacer();
  }
}
if (compact || !hour || product && now - product.generatedAt > 2 * 3600000) {
  widget.addSpacer(7);
  const stamp = new DateFormatter(); stamp.timeZone = 'Europe/London'; stamp.dateFormat = 'HH:mm';
  text(widget, !product ? 'Tap to open the forecast' : now > product.expiresAt ? 'Forecast overdue · open app' : (now - product.generatedAt > 2 * 3600000 ? 'Older forecast · ' : 'Forecast · ') + stamp.string(new Date(product.generatedAt)), 8, MUTED);
}
Script.setWidget(widget);
if (!config.runsInWidget) { if (compact) await widget.presentSmall(); else if (large) await widget.presentLarge(); else await widget.presentMedium(); }
Script.complete();
