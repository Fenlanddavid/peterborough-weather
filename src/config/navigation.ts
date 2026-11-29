export const mainTabs = [
  { id: 'forecast', label: 'Forecast' },
  { id: 'summary', label: 'Summary' },
  { id: 'nightsky', label: 'Night Sky' },
  { id: 'seasonal', label: 'Seasonal' },
];

export const toolTabs = [
  { id: 'trends', label: 'Trends' },
  { id: 'accuracy', label: 'Accuracy' },
  { id: 'widgets', label: 'Widgets' },
  { id: 'teleconnections', label: 'Drivers' },
];

export function viewFromHash() {
  return [...mainTabs, ...toolTabs].find(tab => '#' + tab.id === window.location.hash)?.id ?? 'forecast';
}
