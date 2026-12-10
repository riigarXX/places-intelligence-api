import { describe, expect, it } from 'vitest';
import { isSpanishMobile, ownEmailDomain, scoreLead, type LeadSignals } from '../src/domain/lead-scoring.js';
import { chainDetector, discardMisplaced, mergeDuplicates } from '../src/domain/lead-zone.js';
import { candidate, withWebsite } from './helpers.js';

const lead = (overrides: Partial<LeadSignals> = {}): LeadSignals => ({
  category: 'restaurant',
  phone: '+34910000000',
  email: 'negocio@gmail.com',
  hasOwnWebsite: false,
  hasSocialMedia: false,
  isChain: false,
  ...overrides,
});

describe('scoreLead', () => {
  it.each<[string, Partial<LeadSignals>, number, string]>([
    ['el cliente ideal', { phone: '+34600000000' }, 100, 'high'],
    ['sin web, fijo y email', {}, 95, 'high'],
    ['con web propia', { hasOwnWebsite: true }, 55, 'medium'],
    ['sector medio sin email', { category: 'office', email: null }, 75, 'high'],
    ['sector bajo sin email', { category: 'bank', email: null }, 65, 'medium'],
    ['cadena', { isChain: true }, 45, 'medium'],
    ['cadena con web: nunca por debajo de 0', { isChain: true, hasOwnWebsite: true, category: 'bank', email: null }, 0, 'low'],
    ['sin forma de contacto', { phone: null, email: null }, 30, 'low'],
    ['solo email', { phone: null }, 70, 'high'],
    ['email con dominio propio: probablemente tiene web', { email: 'hola@dosis.cafe' }, 70, 'high'],
    ['con web propia, el dominio del email no resta', { email: 'hola@dosis.cafe', hasOwnWebsite: true }, 55, 'medium'],
  ])('%s', (_label, overrides, score, priority) => {
    expect(scoreLead(lead(overrides))).toMatchObject({ score, priority });
  });

  it('explica cada punto', () => {
    expect(scoreLead(lead({ hasSocialMedia: true, isChain: true, phone: null, email: null })).reasons).toEqual([
      'Solo redes sociales, sin web propia (+40)',
      'Sector con mucho potencial (+20)',
      'Parece una cadena (-50)',
      'Sin teléfono ni email: máximo 30',
    ]);
    expect(scoreLead(lead({ hasOwnWebsite: true, category: 'fuel' })).reasons).toEqual([
      'Ya tiene página web',
      'Tiene teléfono (+25)',
      'Tiene email (+10)',
      'Sector con poco potencial',
    ]);
  });

  it('avisa del dominio donde puede estar la web', () => {
    expect(scoreLead(lead({ email: 'Hola@Dosis.Cafe' })).reasons).toContain('Posible web en dosis.cafe (-25)');
  });

  it.each([
    'a@gmail.com',
    'a@hotmail.es',
    'a@Outlook.com',
    'a@live.com.mx',
    'a@yahoo.es',
    'a@icloud.com',
    'a@msn.com',
    'a@telefonica.net',
    'a@movistar.es',
    'a@terra.es',
    'a@orange.es',
    'a@ya.com',
    'a@wanadoo.es',
    'a@protonmail.com',
    'a@rocketmail.com',
    'sin-arroba',
  ])('no considera propio el dominio de %s', (email) => {
    expect(ownEmailDomain(email)).toBeNull();
  });

  it.each([
    ['madrid@cervezaogham.com', 'cervezaogham.com'],
    ['info@tienda.com.es', 'tienda.com.es'],
    ['info@bar.es;otro@gmail.com', 'bar.es'],
  ])('reconoce el dominio propio de %s', (email, domain) => {
    expect(ownEmailDomain(email)).toBe(domain);
  });

  it.each([
    ['+34600111222', true],
    ['+34 711 22 33 44', true],
    ['0034 600-111-222', true],
    ['+34910111222', false],
    ['+33612345678', false],
    ['600111222', false],
  ])('móvil español: %s', (phone, expected) => {
    expect(isSpanishMobile(phone)).toBe(expected);
  });
});

const business = (name: string, overrides: Parameters<typeof candidate>[2] = {}) =>
  candidate(name, 0, { name, ...overrides });

describe('cadenas', () => {
  const isChain = (target: ReturnType<typeof business>, others: ReturnType<typeof business>[] = []) =>
    chainDetector([target, ...others])(target);

  it('por marca, organización o plantilla del local', () => {
    expect(isChain(business('A', { brand: 'A' }))).toBe(true);
    expect(isChain(business('B', { organizationIds: ['Q1'] }))).toBe(true);
    expect(isChain(business('C', { employeesAtLocation: 50 }))).toBe(true);
    expect(isChain(business('D', { employeesAtLocation: 4 }))).toBe(false);
  });

  it('por nombre repetido tres veces, ignorando acentos, mayúsculas y signos', () => {
    const first = business('Café Pérez');

    expect(isChain(first, [business('CAFE PEREZ')])).toBe(false);
    expect(isChain(first, [business('CAFE PEREZ'), business('Café-Pérez')])).toBe(true);
  });

  it.each([
    "McDonald's",
    'Banco Santander',
    'Oficina Banco Santander Empresas',
    'Santander',
    'BBVA',
    'Rodilla Moncloa',
    'Starbucks On The Go',
    'Banco Sabadell - Servicio de Caja Automatizada',
    'Deutsche Bank',
    'ING Direct',
    'Openbank',
  ])('reconoce la cadena conocida %s aunque esté sola y sin marca', (name) => {
    expect(isChain(business(name))).toBe(true);
  });

  it.each(['Gran Café Santander', 'Clínica de Rodilla y Cadera', 'Zaragoza Peluqueros', 'Ing. Juan Pérez'])(
    'no confunde %s con una cadena',
    (name) => {
      expect(isChain(business(name))).toBe(false);
    },
  );

  it('por coincidir con una marca presente en la zona', () => {
    const branded = business('Tienda', { brand: 'Panaria' });

    expect(isChain(business('Panaria Chamberí'), [branded])).toBe(true);
    expect(isChain(business('Panadería Ana'), [branded])).toBe(false);
  });
});

describe('limpieza de la zona', () => {
  it('une las fichas con el mismo nombre y teléfono, completando los datos', () => {
    const merged = mergeDuplicates([
      business('Bar Pepe', { phone: '+34 910 000 000' }),
      business('BAR PEPE', { phone: '910000000', ...withWebsite, email: 'pepe@example.com' }),
      business('Bar Pepe', { phone: '+34920000000' }),
      business('Sin teléfono'),
      business('Sin teléfono'),
    ]);

    expect(merged).toHaveLength(4);
    expect(merged[0]).toMatchObject({ name: 'Bar Pepe', email: 'pepe@example.com', website: { available: true } });
  });

  const at = (name: string, postcode: string) => business(name, { address: `Calle Mayor 1, ${postcode} Madrid` });
  const local = Array.from({ length: 30 }, (_, index) => at(`local-${index}`, '28004'));

  it('descarta las fichas con código postal de otra provincia', () => {
    const zone = [...local, at('cantabria', '39680'), business('sin-direccion')];

    expect(discardMisplaced(zone).map((item) => item.name)).toEqual([...local.map((item) => item.name), 'sin-direccion']);
  });

  it('no descarta nada cerca de un límite provincial', () => {
    const zone = [...local, ...Array.from({ length: 10 }, (_, index) => at(`vecino-${index}`, '45001'))];

    expect(discardMisplaced(zone)).toHaveLength(40);
  });

  it('no juzga con muy pocos códigos postales', () => {
    expect(discardMisplaced([at('a', '28004'), at('b', '39680')])).toHaveLength(2);
  });
});
