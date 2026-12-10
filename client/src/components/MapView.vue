<script lang="ts">
/** Encuadre a aplicar cada vez que cambia `id`. */
export interface MapFit {
  id: number;
  bounds: [[number, number], [number, number]];
}
</script>

<script setup lang="ts">
import { Map as MapLibreMap, Marker, NavigationControl, Popup, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  BASEMAP_STYLES,
  MAP_THEME,
  RADIUS_CIRCLE_STYLE,
  SEARCH_CENTER_COLOR,
  SELECTED_ZOOM,
} from '../config/map';
import { SAVED_MARKER_COLOR, SECURITY_MARKERS, TIERS } from '../config/tiers';
import type { Coordinates } from '../domain/business';
import { countSecurityStatuses, type SecurityStatus } from '../domain/company';
import { circleRing } from '../domain/geo';
import type { Prospect } from '../domain/prospect';
import type { Selection } from '../domain/selection';
import { SPAIN_BOUNDS } from '../domain/zone';

setWorkerUrl(workerUrl);

const RADIUS_SOURCE = 'search-radius';

const props = defineProps<{
  /** Punto y radio de búsqueda a dibujar; `null` si no se busca alrededor de un punto. */
  searchArea: { center: Coordinates; radius: number } | null;
  items: Prospect[];
  savedKeys: Set<string>;
  selection: Selection | null;
  fit: MapFit | null;
  /** El siguiente clic en el mapa elige el punto de búsqueda. */
  picking: boolean;
  /** Si se indica, los marcadores y la leyenda muestran la ciberseguridad en lugar de la oportunidad. */
  securityByKey?: Map<string, SecurityStatus>;
}>();

const emit = defineEmits<{
  /** Punto elegido con un clic o arrastrando el marcador central. */
  pick: [coordinates: Coordinates];
  /** Solo los movimientos hechos por el usuario, no los que provoca la aplicación. */
  'user-move-start': [];
  'user-move': [bounds: [west: number, south: number, east: number, north: number]];
  select: [key: string];
  deselect: [];
}>();

defineSlots<{ popup(slotProps: { item: Prospect }): unknown }>();

const container = ref<HTMLDivElement>();
const mapError = ref<string | null>(null);
/** El popup se rellena con Vue (Teleport), de modo que los textos de la API nunca se interpretan como HTML. */
const popupHost = document.createElement('div');
const selectedItem = computed(() => props.items.find((item) => item.key === props.selection?.key) ?? null);

const securityCounts = computed(() => countSecurityStatuses(props.securityByKey?.values() ?? []));

let map: MapLibreMap | null = null;
let centerMarker: Marker | null = null;
let popup: Popup | null = null;
let closingPopup = false;
let movingByCode = false;
const markers = new Map<string, Marker>();

function radiusData(center = props.searchArea?.center) {
  const ring = center && props.searchArea ? circleRing(center, props.searchArea.radius) : null;
  return {
    type: 'FeatureCollection' as const,
    features: ring
      ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [ring] } }]
      : [],
  };
}

function addRadiusLayers() {
  if (!map || map.getSource(RADIUS_SOURCE)) return;
  map.addSource(RADIUS_SOURCE, { type: 'geojson', data: radiusData() });
  map.addLayer({
    id: `${RADIUS_SOURCE}-fill`,
    type: 'fill',
    source: RADIUS_SOURCE,
    paint: { 'fill-color': RADIUS_CIRCLE_STYLE.fillColor, 'fill-opacity': RADIUS_CIRCLE_STYLE.fillOpacity },
  });
  map.addLayer({
    id: `${RADIUS_SOURCE}-line`,
    type: 'line',
    source: RADIUS_SOURCE,
    paint: { 'line-color': RADIUS_CIRCLE_STYLE.lineColor, 'line-width': RADIUS_CIRCLE_STYLE.lineWidth },
  });
}

function applySearchArea() {
  const center = props.searchArea?.center;
  if (centerMarker) {
    if (center) centerMarker.setLngLat([center.lng, center.lat]);
    centerMarker.getElement().style.display = center ? '' : 'none';
  }
  map?.getSource<GeoJSONSource>(RADIUS_SOURCE)?.setData(radiusData());
}

function createCenterMarker(target: MapLibreMap): Marker {
  const element = document.createElement('div');
  element.className = 'map-center-marker';
  element.style.setProperty('--center-color', SEARCH_CENTER_COLOR);
  element.setAttribute('aria-label', 'Centro de búsqueda (arrástralo para moverlo)');
  element.title = 'Centro de búsqueda';
  element.addEventListener('click', (event) => event.stopPropagation());

  const marker = new Marker({ element, draggable: true }).setLngLat([0, 0]).addTo(target);
  const position = () => {
    const { lat, lng } = marker.getLngLat().wrap();
    return { lat, lng };
  };
  // El círculo acompaña al arrastre, pero solo se busca al soltar.
  marker.on('drag', () => map?.getSource<GeoJSONSource>(RADIUS_SOURCE)?.setData(radiusData(position())));
  marker.on('dragend', () => emit('pick', position()));
  return marker;
}

function createResultMarker(target: MapLibreMap, item: Prospect): Marker {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'map-marker';
  const dot = document.createElement('span');
  dot.className = 'map-marker__dot';
  element.append(dot);
  element.addEventListener('click', (event) => {
    event.stopPropagation();
    emit('select', item.key);
  });
  const { lat, lng } = item.business.coordinates;
  return new Marker({ element }).setLngLat([lng, lat]).addTo(target);
}

function syncMarkers() {
  if (!map) return;
  const wanted = new Set(props.items.map((item) => item.key));
  for (const [key, marker] of markers) {
    if (!wanted.has(key)) {
      marker.remove();
      markers.delete(key);
    }
  }

  for (const item of props.items) {
    const marker = markers.get(item.key) ?? createResultMarker(map, item);
    markers.set(item.key, marker);
    const { lat, lng } = item.business.coordinates;
    marker.setLngLat([lng, lat]);

    const element = marker.getElement();
    const saved = props.savedKeys.has(item.key);
    const security = props.securityByKey ? (props.securityByKey.get(item.key) ?? 'unknown') : null;
    for (const tier of Object.keys(TIERS)) {
      element.classList.toggle(`map-marker--${tier}`, !security && tier === item.score.tier);
    }
    for (const status of Object.keys(SECURITY_MARKERS)) {
      element.classList.toggle(`map-marker--security-${status}`, status === security);
    }
    element.classList.toggle('map-marker--national', Boolean(security));
    element.classList.toggle('map-marker--saved', saved);
    element.classList.toggle('map-marker--selected', item.key === props.selection?.key);
    const { color } = security ? SECURITY_MARKERS[security] : TIERS[item.score.tier];
    element.style.setProperty('--tier-color', color);
    element.style.setProperty('--saved-color', SAVED_MARKER_COLOR);
    const detail = security
      ? `ciberseguridad: ${SECURITY_MARKERS[security].label.toLowerCase()}`
      : `oportunidad ${item.score.value}`;
    element.setAttribute('aria-label', [item.business.name, detail, saved ? 'guardado' : null].filter(Boolean).join(', '));
    element.title = security ? `${item.business.name} · ${detail}` : item.business.name;
  }
}

function closePopup() {
  closingPopup = true;
  popup?.remove();
  closingPopup = false;
}

async function openPopup() {
  // El contenido debe estar renderizado para que MapLibre calcule bien la posición.
  await nextTick();
  const item = selectedItem.value;
  if (!map || !popup || !item) {
    closePopup();
    return;
  }
  const { lat, lng } = item.business.coordinates;
  popup.setLngLat([lng, lat]).setDOMContent(popupHost);
  if (!popup.isOpen()) popup.addTo(map);
}

/**
 * Una animación de la aplicación detiene la que hubiera en marcha, y MapLibre cierra entonces
 * la inercia del usuario con un `moveend` que no debe provocar una recarga.
 */
function moveByCode(move: () => void) {
  movingByCode = true;
  move();
  movingByCode = false;
}

function applyFit() {
  const target = map;
  const fit = props.fit;
  if (!target || !fit) return;
  moveByCode(() => target.fitBounds(fit.bounds, { padding: 48, maxZoom: SELECTED_ZOOM, duration: 700 }));
}

function getCenter(): Coordinates | null {
  if (!map) return null;
  const { lat, lng } = map.getCenter().wrap();
  return { lat, lng };
}

defineExpose({ getCenter });

onMounted(() => {
  try {
    map = new MapLibreMap({
      container: container.value!,
      style: BASEMAP_STYLES[MAP_THEME],
      bounds: SPAIN_BOUNDS,
      fitBoundsOptions: { padding: 24 },
    });
  } catch {
    mapError.value = 'No se puede mostrar el mapa: el navegador necesita WebGL. La búsqueda sigue funcionando.';
    return;
  }

  let styleLoaded = false;
  map.on('style.load', () => {
    styleLoaded = true;
    mapError.value = null;
    addRadiusLayers();
  });
  map.on('error', () => {
    if (!styleLoaded) mapError.value = 'No se ha podido cargar el mapa base. Comprueba tu conexión.';
  });
  map.addControl(new NavigationControl(), 'top-right');
  map.on('click', (event) => {
    const { lat, lng } = event.lngLat.wrap();
    if (props.picking) emit('pick', { lat, lng });
    else emit('deselect');
  });
  // Solo los gestos y controles del usuario llevan `originalEvent`; volar, encuadrar o redimensionar, no.
  map.on('movestart', (event) => {
    if (event.originalEvent && !movingByCode) emit('user-move-start');
  });
  map.on('moveend', (event) => {
    if (!map || !event.originalEvent || movingByCode) return;
    const bounds = map.getBounds();
    emit('user-move', [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]);
  });

  popup = new Popup({ closeOnClick: false, offset: 14, maxWidth: '320px', focusAfterOpen: false });
  popup.on('close', () => {
    if (!closingPopup) emit('deselect');
  });

  centerMarker = createCenterMarker(map);
  applySearchArea();
  syncMarkers();
  applyFit();
});

onBeforeUnmount(() => {
  closePopup();
  map?.remove();
  map = null;
  markers.clear();
});

watch(() => props.searchArea, applySearchArea);

watch(
  () => [props.items, props.savedKeys, props.securityByKey] as const,
  () => {
    syncMarkers();
    void openPopup();
  },
);

watch(
  () => props.selection,
  (selection) => {
    syncMarkers();
    const item = selectedItem.value;
    if (selection?.source === 'list' && item && map) {
      const { lat, lng } = item.business.coordinates;
      // En móvil el popup de una empresa ocupa más de medio mapa: el marcador se deja por debajo.
      const belowPopup = props.securityByKey && matchMedia('(max-width: 720px)').matches;
      const target = map;
      moveByCode(() =>
        target.flyTo({
          center: [lng, lat],
          zoom: Math.max(target.getZoom(), SELECTED_ZOOM),
          offset: [0, belowPopup ? target.getContainer().clientHeight / 4 : 0],
        }),
      );
    }
    void openPopup();
  },
);

watch(() => props.fit?.id, applyFit);
</script>

<template>
  <div class="map-view" :class="{ 'map-view--picking': picking }">
    <div ref="container" class="map-view__canvas" role="region" aria-label="Mapa de negocios"></div>
    <ul
      class="map-legend"
      :class="{ 'map-legend--security': securityByKey }"
      :aria-label="`Leyenda del mapa: ${securityByKey ? 'ciberseguridad según DNS' : 'nivel de oportunidad'}`"
    >
      <template v-if="securityByKey">
        <li class="map-legend__title" aria-hidden="true">Ciberseguridad (según DNS)</li>
        <li
          v-for="(marker, status) in SECURITY_MARKERS"
          :key="status"
          class="map-legend__item"
          :class="`map-legend__item--${status}`"
          :style="{ '--legend-color': marker.color }"
        >
          {{ marker.label }}
          <span class="map-legend__count">{{ securityCounts[status] }}</span>
        </li>
      </template>
      <template v-else>
        <li v-for="(tier, id) in TIERS" :key="id" class="map-legend__item" :style="{ '--legend-color': tier.color }">
          {{ tier.label }}
        </li>
      </template>
      <li class="map-legend__item map-legend__item--saved" :style="{ '--legend-color': SAVED_MARKER_COLOR }">
        Guardado
      </li>
    </ul>
    <p v-if="mapError" class="map-view__error" role="alert">{{ mapError }}</p>
    <Teleport :to="popupHost">
      <slot v-if="selectedItem" name="popup" :item="selectedItem" />
    </Teleport>
  </div>
</template>
