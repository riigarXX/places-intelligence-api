export type MapTheme = 'light' | 'dark';

/** Estilos vectoriales de OpenFreeMap (sin clave de API). */
export const BASEMAP_STYLES: Record<MapTheme, string> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

export const MAP_THEME: MapTheme = 'dark';

/** Colores del círculo de búsqueda (MapLibre no lee variables CSS). */
export const RADIUS_CIRCLE_STYLE = {
  fillColor: '#14b8a6',
  fillOpacity: 0.06,
  lineColor: '#14b8a6',
  lineWidth: 1.5,
};

export const SEARCH_CENTER_COLOR = '#2dd4bf';

export const SELECTED_ZOOM = 17;
