import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { registerSW } from 'virtual:pwa-register';
import { AREA_BOUNDS } from './config/area';
import './style.css';

declare const __BUILD_ID__: string;

registerSW({ immediate: true });

// MapLibre cannot find its own worker file after bundling. Without this no GeoJSON is drawn.
setWorkerUrl(maplibreWorkerUrl);

const { west, south, east, north } = AREA_BOUNDS;

new MapLibreMap({
  container: 'map',
  // Plain background on purpose: no third-party tiles, so it also works offline.
  style: {
    version: 8,
    sources: {
      area: {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [[west, south], [east, south], [east, north], [west, north], [west, south]],
          },
        },
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#eef3f7' } },
      // Outline of the covered area only, not a slope or a route.
      { id: 'area', type: 'line', source: 'area', paint: { 'line-color': '#0b2a4a', 'line-width': 2, 'line-dasharray': [3, 2] } },
    ],
  },
  bounds: [west, south, east, north],
  fitBoundsOptions: { padding: 24 },
  attributionControl: { compact: false, customAttribution: '© OpenStreetMap contributors' },
});

const status = document.querySelector<HTMLElement>('#status')!;
function renderStatus(): void {
  status.textContent = `Setup build ${__BUILD_ID__} · ${navigator.onLine ? 'online' : 'offline'} · no slope data yet`;
}
renderStatus();
window.addEventListener('online', renderStatus);
window.addEventListener('offline', renderStatus);

document.querySelector<HTMLDialogElement>('#safety')!.showModal();
