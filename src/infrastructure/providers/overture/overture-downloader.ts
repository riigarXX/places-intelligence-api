import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api';
import { categorySql } from './overture-categories.js';
import {
  DATASET_FORMAT_VERSION,
  DATASET_METADATA_KEY,
  type BoundingBox,
  type DatasetMetadata,
} from './overture-dataset.js';

export const NAMED_AREAS: Record<string, BoundingBox> = {
  // Municipio de Madrid y su área metropolitana, de Móstoles a Alcalá de Henares.
  madrid: { minLng: -4.05, minLat: 40.18, maxLng: -3.3, maxLat: 40.7 },
};

export function overtureSource(release: string): string {
  return `s3://overturemaps-us-west-2/release/${release}/theme=places/type=place/*`;
}

export const SOCIAL_URL = String.raw`^(https?://)?([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me|instagram\.com|twitter\.com|x\.com|tiktok\.com|youtube\.com|youtu\.be|linkedin\.com)([/?#:]|$)`;
const WEB_URL = String.raw`^(https?://)?[^\s/?#:@]+\.[^\s/?#:@]+(:\d+)?([/?#]\S*)?$`;

/**
 * Cuando una fuente no sabe geocodificar una dirección, sitúa el lugar en el centro de la ciudad o
 * del distrito, a veces con unos metros de desviación. Se reconocen porque una celda de unos 11 m
 * (4 decimales) acumula muchos códigos postales distintos, algo imposible en un centro comercial.
 */
const FALLBACK_COORDINATE_POSTCODES = 5;

export interface DownloadOptions {
  area: string;
  bbox: BoundingBox;
  release: string;
  directory: string;
  /** Parquet de origen con el esquema de Overture Places. */
  source: string;
  onProgress?: (message: string) => void;
}

export interface DownloadResult {
  file: string;
  places: number;
  bytes: number;
}

export const sqlString = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** Lo que distingue una descarga de otra; la normalización es común. */
export interface Extraction {
  /** Condición sobre el esquema de origen, además del rectángulo. */
  sourceFilter?: string;
  /** Depura la tabla `places`, ya normalizada. */
  refine: (connection: DuckDBConnection) => Promise<unknown>;
  /** Orden de las filas en el fichero. */
  orderBy: string;
}

const AREA_EXTRACTION: Extraction = {
  refine: (connection) =>
    connection.run(
      `DELETE FROM places WHERE (round(lat, 4), round(lng, 4)) IN (
         SELECT (round(lat, 4), round(lng, 4)) FROM places
         GROUP BY ALL
         HAVING count(DISTINCT postcode) >= ${FALLBACK_COORDINATE_POSTCODES}
       )`,
    ),
  // Ordenar por franjas permite a DuckDB saltarse la mayor parte del fichero en cada búsqueda.
  orderBy: 'floor(lat * 100), lng',
};

/**
 * Extrae una zona de Overture Places a un parquet local ya normalizado. Se escribe en un fichero
 * temporal y se renombra al final, así una descarga interrumpida no deja datos a medias.
 */
export async function downloadArea(
  options: DownloadOptions,
  extraction: Extraction = AREA_EXTRACTION,
): Promise<DownloadResult> {
  const { area, bbox, release, directory, source, onProgress = () => {} } = options;
  // El nombre acaba en una ruta de fichero.
  if (!/^[a-z0-9_-]+$/.test(area)) throw new Error(`Nombre de zona no válido: "${area}"`);

  await mkdir(directory, { recursive: true });
  const file = resolve(join(directory, `${area}.parquet`));
  const temporary = `${file}.${process.pid}.tmp`;

  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  try {
    if (source.startsWith('s3://')) {
      onProgress('Preparando el acceso a Overture (extensión httpfs de DuckDB)...');
      await connection.run('INSTALL httpfs');
      await connection.run('LOAD httpfs');
      await connection.run("SET s3_region = 'us-west-2'");
    }

    onProgress('Descargando y filtrando los lugares de la zona. Puede tardar varios minutos...');
    await connection.run(
      `CREATE TABLE raw AS
       SELECT id, names, taxonomy, basic_category, confidence, operating_status,
              websites, socials, phones, emails, addresses, brand, bbox
       FROM read_parquet($source)
       WHERE bbox.xmin BETWEEN $minLng AND $maxLng AND bbox.ymin BETWEEN $minLat AND $maxLat
         AND (${extraction.sourceFilter ?? 'true'})`,
      { source, ...bbox },
    );

    onProgress('Normalizando los datos...');
    await connection.run(
      `CREATE TABLE places AS
       SELECT * FROM (
         SELECT
           id,
           trim(names."primary") AS name,
           ${categorySql('coalesce(taxonomy.hierarchy, [basic_category])')} AS category,
           bbox.ymin AS lat,
           bbox.xmin AS lng,
           coalesce(confidence, 0) AS confidence,
           list_filter(coalesce(websites, []), lambda w:
             regexp_matches(w, ${sqlString(WEB_URL)}, 'i') AND NOT regexp_matches(w, ${sqlString(SOCIAL_URL)}, 'i')
           )[1] AS website,
           list_concat(
             coalesce(socials, []),
             list_filter(coalesce(websites, []), lambda w: regexp_matches(w, ${sqlString(SOCIAL_URL)}, 'i'))
           ) AS social_urls,
           phones[1] AS phone,
           emails[1] AS email,
           addresses[1].freeform AS street,
           addresses[1].postcode AS postcode,
           addresses[1].locality AS locality,
           brand.names."primary" AS brand,
           brand.wikidata AS brand_wikidata
         FROM raw
         WHERE coalesce(operating_status, 'open') NOT IN ('permanently_closed', 'temporarily_closed')
       )
       WHERE name <> '' AND category <> 'other'`,
    );
    await extraction.refine(connection);

    const reader = await connection.runAndReadAll('SELECT count(*) AS places FROM places');
    const places = Number(reader.getRowObjectsJson()[0]?.['places']);
    if (places === 0) throw new Error('La zona indicada no contiene ningún negocio; no se ha guardado nada.');

    onProgress(`Guardando ${places} negocios...`);
    const metadata: DatasetMetadata = {
      formatVersion: DATASET_FORMAT_VERSION,
      area,
      release,
      bbox,
      downloadedAt: new Date().toISOString(),
    };
    await connection.run(
      `COPY (SELECT * FROM places ORDER BY ${extraction.orderBy})
       TO ${sqlString(temporary)}
       (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 5000,
        KV_METADATA { ${DATASET_METADATA_KEY}: ${sqlString(JSON.stringify(metadata))} })`,
    );
    await rename(temporary, file);

    return { file, places, bytes: (await stat(file)).size };
  } finally {
    connection.closeSync();
    instance.closeSync();
    await rm(temporary, { force: true });
  }
}
