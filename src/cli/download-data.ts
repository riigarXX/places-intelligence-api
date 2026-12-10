import { parseArgs } from 'node:util';
import { loadOvertureSettings } from '../infrastructure/config/env.js';
import { NATIONAL_AREA, type BoundingBox } from '../infrastructure/providers/overture/overture-dataset.js';
import { downloadArea, NAMED_AREAS, overtureSource } from '../infrastructure/providers/overture/overture-downloader.js';
import {
  downloadNationalCompanies,
  SPAIN_BBOX,
} from '../infrastructure/providers/overture/overture-national-downloader.js';

const USAGE = `Descarga los negocios de Overture Maps de una zona.

  npm run data:download -- madrid
  npm run data:download -- ${NATIONAL_AREA}    (empresas de España con la ficha completa)
  npm run data:download -- --bbox=minLng,minLat,maxLng,maxLat --name=mi-zona

Opciones:
  --release=AAAA-MM-DD.N   Versión de Overture (por defecto, OVERTURE_RELEASE)

Zonas predefinidas: ${Object.keys(NAMED_AREAS).join(', ')}`;

function parseBoundingBox(value: string): BoundingBox {
  const numbers = value.split(',').map((part) => (part.trim() === '' ? Number.NaN : Number(part)));
  const [minLng, minLat, maxLng, maxLat] = numbers;
  if (
    numbers.length !== 4 ||
    !numbers.every(Number.isFinite) ||
    !(minLng! >= -180 && maxLng! <= 180 && minLat! >= -90 && maxLat! <= 90) ||
    !(minLng! < maxLng! && minLat! < maxLat!)
  ) {
    throw new Error('--bbox debe ser minLng,minLat,maxLng,maxLat (por ejemplo -3.9,40.3,-3.5,40.6).');
  }
  return { minLng: minLng!, minLat: minLat!, maxLng: maxLng!, maxLat: maxLat! };
}

async function main(): Promise<void> {
  try {
    process.loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const settings = loadOvertureSettings(process.env);

  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      bbox: { type: 'string' },
      name: { type: 'string' },
      release: { type: 'string' },
      help: { type: 'boolean' },
    },
  });

  const [areaName] = positionals;
  if (values.help || (!areaName && !values.bbox)) {
    console.log(USAGE);
    return;
  }

  const release = values.release ?? settings.OVERTURE_RELEASE;
  if (!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release)) throw new Error(`Versión de Overture no válida: ${release}`);

  const area = values.bbox ? (values.name ?? areaName ?? 'custom') : areaName!;
  const national = !values.bbox && area === NATIONAL_AREA;
  const bbox = values.bbox ? parseBoundingBox(values.bbox) : national ? SPAIN_BBOX : NAMED_AREAS[area];
  if (!bbox) throw new Error(`Zona desconocida: "${area}".\n\n${USAGE}`);

  console.log(`Zona "${area}" (${Object.values(bbox).join(', ')}), Overture ${release}`);
  const startedAt = Date.now();
  const elapsed = () => `${Math.round((Date.now() - startedAt) / 1000)} s`;
  const heartbeat = setInterval(() => console.log(`  ...en curso (${elapsed()})`), 20_000);

  try {
    const options = {
      release,
      directory: settings.OVERTURE_DATA_DIR,
      source: overtureSource(release),
      onProgress: (message: string) => console.log(`[${elapsed()}] ${message}`),
    };
    const result = national
      ? await downloadNationalCompanies(options)
      : await downloadArea({ ...options, area, bbox });
    console.log(
      `Listo en ${elapsed()}: ${result.places} negocios, ${(result.bytes / 1024 / 1024).toFixed(1)} MB en ${result.file}`,
    );
    console.log('Reinicia el servidor para usar los datos.');
  } finally {
    clearInterval(heartbeat);
  }
}

main().catch((error: unknown) => {
  console.error(`No se pudo descargar la zona: ${error instanceof Error ? error.message : String(error)}`);
  console.error(
    'Overture solo conserva las versiones de los últimos 60 días. Consulta la actual en https://docs.overturemaps.org/release-calendar/ y usa --release.',
  );
  process.exitCode = 1;
});
