import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DuckDBConnection } from '@duckdb/node-api';
import { z } from 'zod';
import type { Coordinates } from '../../../domain/coordinates.js';

/** Cambia cuando cambian las columnas del fichero local: obliga a descargarlo de nuevo. */
export const DATASET_FORMAT_VERSION = 1;
export const DATASET_METADATA_KEY = 'places_dataset';

const boundingBoxSchema = z.object({
  minLng: z.number().min(-180).max(180),
  minLat: z.number().min(-90).max(90),
  maxLng: z.number().min(-180).max(180),
  maxLat: z.number().min(-90).max(90),
});

export type BoundingBox = z.infer<typeof boundingBoxSchema>;

const metadataSchema = z.object({
  formatVersion: z.literal(DATASET_FORMAT_VERSION),
  area: z.string(),
  release: z.string(),
  bbox: boundingBoxSchema,
  downloadedAt: z.string(),
});

export type DatasetMetadata = z.infer<typeof metadataSchema>;

export interface Dataset extends DatasetMetadata {
  file: string;
}

/** Zona de la descarga nacional de empresas con la ficha completa. */
export const NATIONAL_AREA = 'espana';

/** En una subcarpeta: la búsqueda por cercanía no debe tomar este fichero como una zona completa. */
export function nationalDirectory(directory: string): string {
  return join(directory, 'national');
}

function parquetFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith('.parquet'))
    .map((name) => resolve(join(directory, name)));
}

export function hasOvertureData(directory: string): boolean {
  return parquetFiles(directory).length > 0;
}

/** Lee la cobertura guardada dentro de cada fichero. Los ficheros no reconocidos se notifican y se ignoran. */
export async function loadDatasets(
  connection: DuckDBConnection,
  directory: string,
  onInvalid: (file: string, error: unknown) => void = () => {},
): Promise<Dataset[]> {
  const datasets: Dataset[] = [];
  for (const file of parquetFiles(directory)) {
    try {
      const reader = await connection.runAndReadAll(
        'SELECT decode(value) AS value FROM parquet_kv_metadata($file) WHERE decode(key) = $key',
        { file, key: DATASET_METADATA_KEY },
      );
      const stored = reader.getRowObjectsJson()[0]?.['value'];
      datasets.push({ ...metadataSchema.parse(JSON.parse(String(stored))), file });
    } catch (error) {
      onInvalid(file, error);
    }
  }
  // Con zonas solapadas se prefiere la descarga más reciente.
  return datasets.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
}

/** Rectángulo que contiene el círculo de búsqueda. */
export function boundingBoxAround(center: Coordinates, radiusMeters: number): BoundingBox {
  const latDelta = radiusMeters / 111_000;
  const lngDelta = latDelta / Math.max(0.01, Math.cos((center.lat * Math.PI) / 180));
  return {
    minLng: center.lng - lngDelta,
    minLat: center.lat - latDelta,
    maxLng: center.lng + lngDelta,
    maxLat: center.lat + latDelta,
  };
}

export function contains(outer: BoundingBox, inner: BoundingBox): boolean {
  return (
    inner.minLng >= outer.minLng &&
    inner.minLat >= outer.minLat &&
    inner.maxLng <= outer.maxLng &&
    inner.maxLat <= outer.maxLat
  );
}
