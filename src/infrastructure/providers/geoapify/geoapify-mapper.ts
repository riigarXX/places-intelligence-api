import { z } from 'zod';
import type { BusinessCandidate } from '../../../application/ports/business-provider.js';
import type { CategoryId } from '../../../domain/category.js';
import { toBusinessCandidate, type OsmElement } from '../overpass/osm-mapper.js';
import { categoryFromGeoapify } from './geoapify-categories.js';

const text = z.string().optional().catch(undefined);

export const featureSchema = z.object({
  properties: z.object({
    place_id: z.string(),
    name: text,
    lat: z.number(),
    lon: z.number(),
    categories: z.array(z.string()).optional(),
    street: text,
    address_line2: text,
    website: text,
    opening_hours: text,
    brand: text,
    brand_details: z.object({ wikidata: text }).optional().catch(undefined),
    wiki_and_media: z.object({ wikidata: text }).optional().catch(undefined),
    contact: z.object({ phone: text, email: text }).optional().catch(undefined),
    datasource: z
      .object({ raw: z.record(z.string(), z.unknown()).optional() })
      .optional()
      .catch(undefined),
  }),
});

type GeoapifyProperties = z.infer<typeof featureSchema>['properties'];

const OSM_TYPES: Record<string, OsmElement['type']> = { n: 'node', w: 'way', r: 'relation' };

/**
 * Geoapify se basa en OpenStreetMap y reenvía las etiquetas originales en `datasource.raw`, así que
 * se reutiliza el mapeo de OSM, dando prioridad a los campos que Geoapify ya entrega normalizados.
 */
export function toGeoapifyCandidate(
  properties: GeoapifyProperties,
  requested?: CategoryId,
): BusinessCandidate | null {
  const { place_id: placeId, lat, lon, contact, datasource } = properties;
  const raw = datasource?.raw ?? {};
  const tags = {
    ...stringTags(raw),
    ...defined({
      name: properties.name,
      website: properties.website,
      opening_hours: properties.opening_hours,
      brand: properties.brand,
      'brand:wikidata': properties.brand_details?.wikidata,
      wikidata: properties.wiki_and_media?.wikidata,
      phone: contact?.phone,
      email: contact?.email,
    }),
  };

  const osmType = OSM_TYPES[String(raw['osm_type'])];
  const osmId = Number(raw['osm_id']);
  const hasOsmReference = osmType !== undefined && Number.isInteger(osmId) && osmId > 0;

  const candidate = toBusinessCandidate({ type: osmType ?? 'node', id: osmId, lat, lon, tags });
  if (!candidate) return null;

  return {
    ...candidate,
    id: `geoapify:${placeId}`,
    category: requested ?? categoryFromGeoapify(properties.categories ?? []),
    address: properties.street ? (properties.address_line2 ?? candidate.address) : candidate.address,
    mapUrl: hasOsmReference
      ? `https://www.openstreetmap.org/${osmType}/${osmId}`
      : `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=19/${lat}/${lon}`,
  };
}

/** En `raw` algunos valores llegan como número (códigos postales, empleados…). */
function stringTags(raw: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(raw)
      .filter(([, value]) => typeof value === 'string' || typeof value === 'number')
      .map(([key, value]) => [key, String(value)]),
  );
}

function defined(values: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter((entry): entry is [string, string] => Boolean(entry[1])));
}
