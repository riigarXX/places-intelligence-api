import { NATIONAL_AREA, nationalDirectory, type BoundingBox } from './overture-dataset.js';
import {
  downloadArea,
  SOCIAL_URL,
  sqlString,
  type DownloadOptions,
  type DownloadResult,
  type Extraction,
} from './overture-downloader.js';

/** Península, Baleares, Canarias, Ceuta y Melilla. Incluye partes de países vecinos. */
export const SPAIN_BBOX: BoundingBox = { minLng: -18.25, minLat: 27.55, maxLng: 4.4, maxLat: 43.85 };

/** Más estricto que el de las zonas: toda URL que lo cumpla debe poder devolverse. */
const STRICT_WEB_URL = String.raw`^(https?://)?([\p{L}\p{N}_-]+\.)+\p{L}{2,}(:\d{1,4})?([/?#]\S*)?$`;
const EMAIL = String.raw`^[^\s@;,]+@[^\s@;,]+\.\p{L}{2,}$`;
const SPANISH_POSTCODE = String.raw`^(0[1-9]|[1-4]\d|5[0-2])\d{3}$`;
const MIN_PHONE_DIGITS = 9;

/** Mensajería, acortadores, directorios y plataformas de reservas o anuncios: no son la web de la empresa. */
const THIRD_PARTY_HOST = String.raw`(^|\.)(wa\.me|wa\.link|whatsapp\.com|t\.me|telegram\.me|linktr\.ee|mtr\.bio|mtrbio\.com|beacons\.ai|taplink\.cc|bio\.link|linkin\.bio|campsite\.bio|threads\.net|pinterest\.[a-z.]+|bit\.ly|goo\.gl|g\.co|g\.page|share\.google|forms\.gle|google\.[a-z.]+|tripadvisor\.[a-z.]+|booking\.com|airbnb\.[a-z.]+|booksy\.com|thefork\.[a-z.]+|eltenedor\.es|just-eat\.es|glovoapp\.com|radicalstorage\.com|parkopedia\.[a-z.]+|idealista\.com|coches\.net|paginasamarillas\.es|doctoralia\.es|guiademalaga\.net)$`;

/** Alojan en un mismo dominio, bajo rutas distintas, webs de empresas o centros distintos. */
const PATH_HOSTED = [
  'sites.google.com',
  'about.me',
  // Portales educativos con la página de cada centro.
  'agora.xtec.cat',
  'xtec.cat',
  'educa.madrid.org',
  'educa2.madrid.org',
  'edu.xunta.es',
  'edu.xunta.gal',
  'portal.edu.gva.es',
  'intercentres.edu.gva.es',
  'murciaeduca.es',
  'juntadeandalucia.es',
  'gobiernodecanarias.org',
];
/** Parte de la ruta que identifica cada una; en general, el primer segmento. */
const SITE_PATH = String.raw`^(?:https?://)?[^/?#]+(/(?:view|site|web|centros)/[^/?#]+|/a/[^/?#]+/[^/?#]+|/medusa/[^/?#]+/[^/?#]+|/averroes/(?:centros-tic/)?[^/?#]+|/[^/?#]+)`;

const HOST = String.raw`^(?:https?://)?([^/?#:]+)`;

const matches = (value: string, pattern: string) => `regexp_matches(${value}, ${sqlString(pattern)}, 'i')`;

const NATIONAL_EXTRACTION: Extraction = {
  // Filtrar ya en origen evita cargar en memoria los millones de lugares del rectángulo.
  sourceFilter: "addresses[1].country = 'ES' AND len(phones) > 0 AND len(emails) > 0 AND len(websites) > 0",
  // Solo fichas completas y una por dominio: la de mayor confianza.
  refine: (connection) =>
    connection.run(
      `CREATE OR REPLACE TABLE places AS
       SELECT * EXCLUDE (host) FROM (
         SELECT
           * REPLACE (
             trim(street) AS street,
             trim(postcode) AS postcode,
             trim(locality) AS locality,
             trim(phone) AS phone,
             trim(email) AS email,
             list_filter(social_urls, lambda s:
               ${matches('s', STRICT_WEB_URL)} AND ${matches('s', SOCIAL_URL)}
             ) AS social_urls
           ),
           regexp_replace(regexp_extract(lower(website), ${sqlString(HOST)}, 1), '^www[0-9]*[.]', '') AS host
         FROM places
       )
       WHERE ${matches('website', STRICT_WEB_URL)}
         AND (host = 'sites.google.com' OR NOT ${matches('host', THIRD_PARTY_HOST)})
         AND len(social_urls) > 0
         AND street <> ''
         AND locality <> ''
         AND ${matches('postcode', SPANISH_POSTCODE)}
         AND ${matches('email', EMAIL)}
         AND length(regexp_replace(phone, '[^0-9]', '', 'g')) >= ${MIN_PHONE_DIGITS}
       QUALIFY row_number() OVER (
         PARTITION BY CASE
           WHEN list_contains([${PATH_HOSTED.map(sqlString).join(', ')}], host)
           THEN host || regexp_extract(lower(website), ${sqlString(SITE_PATH)}, 1)
           ELSE host
         END
         ORDER BY confidence DESC, id
       ) = 1`,
    ),
  orderBy: 'confidence DESC, id',
};

/** Descarga las empresas de España que tienen todos los datos de contacto. */
export function downloadNationalCompanies(
  options: Omit<DownloadOptions, 'area' | 'bbox'>,
): Promise<DownloadResult> {
  return downloadArea(
    { ...options, area: NATIONAL_AREA, bbox: SPAIN_BBOX, directory: nationalDirectory(options.directory) },
    NATIONAL_EXTRACTION,
  );
}
