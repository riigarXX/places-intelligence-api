import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { ApiError, buildNationalUrl, fetchNational } from '../src/api/client';
import CybersecurityInfo from '../src/components/CybersecurityInfo.vue';
import { createLeadStore } from '../src/composables/leadStore';
import { SECURITY_MARKERS } from '../src/config/tiers';
import { countSecurityStatuses, filterCompanies, toNationalCompanies, type Cybersecurity } from '../src/domain/company';
import { companiesToCsv, leadsToCsv } from '../src/domain/csv';
import { scoreBusiness } from '../src/domain/score';
import { SPAIN } from '../src/domain/zone';
import { business } from './fixtures';

const item = {
  rank: 1,
  name: 'Panadería Teide',
  category: 'bakery',
  address: 'Calle Real 1, Santa Cruz de Tenerife',
  phone: '+34 922 000 000',
  email: 'hola@example.com',
  website: 'https://example.com/',
  socialMedia: { instagram: 'https://instagram.com/teide' },
  coordinates: { lat: 28.4636, lng: -16.2518 },
  province: 'Santa Cruz de Tenerife',
  cybersecurity: {
    status: 'detected',
    providers: [{ name: 'Proofpoint', type: 'email_security', evidence: 'MX mx1.pphosted.com' }],
  },
};

const body = { meta: { total: 900, returned: 1, attribution: 'Overture', location: null }, data: [item] };

function respond(payload: unknown, init: ResponseInit = {}) {
  const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(payload), init));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

async function companies() {
  respond(body);
  return toNationalCompanies((await fetchNational(SPAIN, '')).data);
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchNational', () => {
  it('pide 300 empresas y solo envía la categoría si se ha elegido', () => {
    expect(buildNationalUrl(SPAIN, '')).toBe('/api/v1/national?limit=300');
    expect(buildNationalUrl(SPAIN, 'bakery')).toBe('/api/v1/national?limit=300&category=bakery');
  });

  const params = (url: string) => Object.fromEntries(new URL(url, 'http://x').searchParams);

  it('envía la zona visible como bbox, sin punto ni radio', () => {
    const bbox = { minLng: -3.72, minLat: 40.41, maxLng: -3.69, maxLat: 40.43 };
    expect(params(buildNationalUrl({ kind: 'viewport', bbox }, ''))).toEqual({
      limit: '300',
      bbox: '-3.72,40.41,-3.69,40.43',
    });
  });

  it('envía una dirección o unas coordenadas con su radio, sin mezclarlas', () => {
    expect(params(buildNationalUrl({ kind: 'point', location: { address: ' Gran Vía 1 ' }, radius: 500 }, 'cafe'))).toEqual({
      limit: '300',
      category: 'cafe',
      address: 'Gran Vía 1',
      radius: '500',
    });
    expect(params(buildNationalUrl({ kind: 'point', location: { lat: 40.4168, lng: -3.7038 }, radius: 250 }, ''))).toEqual({
      limit: '300',
      lat: '40.416800',
      lng: '-3.703800',
      radius: '250',
    });
  });

  it('lee el punto buscado, o null si no es válido', async () => {
    const location = { center: { lat: 40.42, lng: -3.7 }, radius: 500, address: 'Gran Vía, Madrid' };
    respond({ ...body, meta: { ...body.meta, location } });
    expect((await fetchNational(SPAIN, '')).meta.location).toEqual(location);
    respond({ ...body, meta: { ...body.meta, location: { radius: 500 } } });
    expect((await fetchNational(SPAIN, '')).meta.location).toBeNull();
  });

  it('admite una zona sin empresas', async () => {
    respond({ meta: { ...body.meta, total: 0, returned: 0 }, data: [] });
    await expect(fetchNational(SPAIN, '')).resolves.toMatchObject({ data: [] });
  });

  it('devuelve las empresas validadas, sin inventar distancia', async () => {
    respond(body);
    const { meta, data } = await fetchNational(SPAIN, '');
    expect(meta).toEqual(body.meta);
    expect(data[0]).toMatchObject({
      rank: 1,
      province: item.province,
      socialMedia: item.socialMedia,
      cybersecurity: item.cybersecurity,
      business: { name: item.name, distanceMeters: null, employees: null, mapUrl: null },
    });
  });

  it.each([
    [{ status: 'not_detected', providers: [] }, 'not_detected'],
    [{ status: 'unknown', providers: [] }, 'unknown'],
    [{ status: 'detected', providers: [{ name: 'X', type: 'otro', evidence: 'y' }] }, 'unknown'],
    [{ status: 'otro', providers: [] }, 'unknown'],
    [undefined, 'unknown'],
  ])('interpreta la ciberseguridad %j como %s', async (cybersecurity, status) => {
    respond({ ...body, data: [{ ...item, province: null, cybersecurity }] });
    const [company] = (await fetchNational(SPAIN, '')).data;
    expect(company).toMatchObject({ province: null, cybersecurity: { status, providers: [] } });
  });

  it.each([{}, { meta: body.meta, data: {} }, { ...body, data: [{ ...item, coordinates: undefined }] }])(
    'rechaza la respuesta %j',
    async (payload) => {
      respond(payload);
      await expect(fetchNational(SPAIN, '')).rejects.toMatchObject({ kind: 'invalid-response' });
    },
  );

  it('conserva el código cuando faltan los datos nacionales', async () => {
    respond({ code: 'NATIONAL_DATA_UNAVAILABLE', detail: 'No hay datos' }, { status: 503 });
    const error = await fetchNational(SPAIN, '').catch((cause: unknown) => cause as ApiError);
    expect(error).toMatchObject({ kind: 'problem', code: 'NATIONAL_DATA_UNAVAILABLE' });
  });

});

describe('empresas nacionales', () => {
  it('filtra por texto sin tildes', async () => {
    const list = await companies();
    expect(filterCompanies(list, 'panaderia', (id) => id)).toHaveLength(1);
    expect(filterCompanies(list, 'madrid', (id) => id)).toHaveLength(0);
  });

  it('filtra por provincia y por proveedor', async () => {
    const [company] = await companies();
    const list = [{ ...company!, business: { ...company!.business, address: null } }];
    expect(filterCompanies(list, 'tenerife', (id) => id)).toHaveLength(1);
    expect(filterCompanies(list, 'proofpoint', (id) => id)).toHaveLength(1);
  });

  it('descarta duplicados conservando el primero', async () => {
    const [company] = await companies();
    expect(toNationalCompanies([company!, { ...company!, rank: 2 }]).map((c) => c.rank)).toEqual([1]);
  });

  it('puntúa sin cercanía', () => {
    const score = scoreBusiness(business({ distanceMeters: null }), 0);
    expect(score.reasons.map((reason) => reason.id)).toEqual(['website', 'phone', 'email']);
    expect(score.value).toBe(85);
  });

  it('exporta puesto, contacto, redes sociales, provincia y ciberseguridad', async () => {
    const csv = companiesToCsv(await companies(), () => 'Panaderías', 'Overture');
    expect(csv).toContain('"Puesto";"Nombre"');
    expect(csv).toContain('1;"Panadería Teide";"Panaderías"');
    expect(csv).toContain('"https://instagram.com/teide"');
    expect(csv).toContain(`"${item.address}";"Santa Cruz de Tenerife"`);
    expect(csv).toContain('"Proofpoint (Correo seguro)"');
    expect(csv).not.toContain('"Mapa"');
  });

  it.each([
    ['not_detected', 'No detectado'],
    ['unknown', 'No se pudo comprobar'],
  ] as const)('exporta la ciberseguridad %s como «%s»', async (status, label) => {
    const [company] = await companies();
    const csv = companiesToCsv([{ ...company!, cybersecurity: { status, providers: [] } }], (id) => id, 'Overture');
    expect(csv).toContain(`"${label}"`);
  });

  it('conserva el enlace al mapa de los leads guardados anteriormente', () => {
    const storage = memoryStorage();
    const saved = business({ distanceMeters: null });
    createLeadStore(storage).save({ key: 'antiguo', business: saved, score: scoreBusiness(saved, 0) }, 0, 'Overture');
    expect(createLeadStore(storage).leads.value[0]!.business.mapUrl).toBe(saved.mapUrl);
  });

  it('se guarda como lead y se recupera junto a los de la búsqueda cercana', async () => {
    const storage = memoryStorage();
    const store = createLeadStore(storage);
    const [company] = await companies();
    store.save({ key: 'cercano', business: business(), score: scoreBusiness(business(), 500) }, 500, 'Overture');
    store.save(company!.prospect, 0, 'Overture');

    const reloaded = createLeadStore(storage);
    expect(reloaded.warning.value).toBeNull();
    expect(reloaded.leads.value.map((lead) => [lead.business.distanceMeters, lead.radius])).toEqual([
      [null, 0],
      [100, 500],
    ]);
    // La columna de distancia queda vacía.
    expect(leadsToCsv(reloaded.leads.value, (id) => id)).toContain(`"${item.address}";;`);
  });
});

describe('ciberseguridad en el mapa', () => {
  const render = (cybersecurity: Cybersecurity) =>
    renderToString(createSSRApp(CybersecurityInfo, { cybersecurity }));

  it('cuenta las empresas visibles por estado, incluidos los estados sin ninguna', () => {
    expect(countSecurityStatuses(['detected', 'unknown', 'detected'])).toEqual({
      detected: 2,
      not_detected: 0,
      unknown: 1,
    });
  });

  it('usa un color distinto para cada estado', () => {
    expect(new Set(Object.values(SECURITY_MARKERS).map((marker) => marker.color)).size).toBe(3);
  });

  it('muestra cada proveedor con su tipo en español y la evidencia en el título', async () => {
    const html = await render(item.cybersecurity as Cybersecurity);
    expect(html).toContain('Proofpoint · Correo seguro');
    expect(html).toContain('title="MX mx1.pphosted.com"');
  });

  it.each([
    ['not_detected', 'No detectado'],
    ['unknown', 'No se pudo comprobar'],
  ] as const)('muestra el estado %s como «%s»', async (status, label) => {
    expect(await render({ status, providers: [] })).toContain(label);
  });
});
