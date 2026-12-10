import { describe, expect, it, vi } from 'vitest';
import { assessCybersecurity, dnsQueriesFor, type DnsAnswer, type DnsRecordKind } from '../src/domain/cybersecurity.js';
import { provinceOfPostcode } from '../src/domain/province.js';
import { InMemoryCache } from '../src/infrastructure/cache/in-memory-cache.js';
import { DnsCybersecurityInspector } from '../src/infrastructure/dns/dns-cybersecurity-inspector.js';
import type { DnsLookup } from '../src/infrastructure/dns/node-dns-lookup.js';

const answer = (record: DnsRecordKind, values: string[] | null, name = 'empresa.es'): DnsAnswer => ({
  record,
  type: record === 'spf' || record === 'dmarc' ? 'TXT' : record === 'mx' ? 'MX' : record === 'ns' ? 'NS' : 'CNAME',
  name,
  values,
});

const names = (website: string, email: string) =>
  dnsQueriesFor({ website, email }).map(({ type, name }) => `${type} ${name}`);

describe('provinceOfPostcode', () => {
  it.each([
    ['01001', 'Álava'],
    ['07001', 'Illes Balears'],
    ['15001', 'A Coruña'],
    ['28013', 'Madrid'],
    ['35001', 'Las Palmas'],
    ['48001', 'Bizkaia'],
    ['50001', 'Zaragoza'],
    ['51001', 'Ceuta'],
    ['52001', 'Melilla'],
  ])('%s es %s', (postcode, province) => {
    expect(provinceOfPostcode(postcode)).toBe(province);
  });

  it.each(['00123', '53000', '99999', '2801', '280133', 'ABCDE', '', null])('%s no es válido', (postcode) => {
    expect(provinceOfPostcode(postcode)).toBeNull();
  });
});

describe('dnsQueriesFor', () => {
  it('consulta el dominio de la web y, si es distinto y propio, el del email', () => {
    expect(names('https://www.empresa.es/contacto', 'info@grupo.com')).toEqual([
      'MX empresa.es',
      'TXT empresa.es',
      'TXT _dmarc.empresa.es',
      'MX grupo.com',
      'TXT grupo.com',
      'TXT _dmarc.grupo.com',
      'NS empresa.es',
      'CNAME www.empresa.es',
    ]);
  });

  it('usa el dominio registrado de un subdominio y el CNAME del propio host', () => {
    expect(names('https://tienda.empresa.com.es/', 'info@gmail.com')).toEqual([
      'MX empresa.com.es',
      'TXT empresa.com.es',
      'TXT _dmarc.empresa.com.es',
      'NS empresa.com.es',
      'CNAME tienda.empresa.com.es',
    ]);
  });

  it('no toma por propio el dominio de un email mal escrito', () => {
    expect(names('https://bar.eatbu.com/', 'bar@homail.com')).toEqual([]);
  });

  it.each([
    'https://panaderia.wixsite.com/inicio',
    'https://sites.google.com/view/panaderia',
    'https://www.juntadeandalucia.es/averroes/colegio',
    'http://192.168.1.1/',
  ])('no consulta %s, cuyo DNS no es de la empresa', (website) => {
    expect(names(website, 'info@hotmail.es')).toEqual([]);
  });
});

describe('assessCybersecurity', () => {
  it.each([
    ['mx', 'empresa-es.mail.protection.pphosted.com.', 'Proofpoint', 'email_security'],
    ['mx', 'eu-smtp-inbound-1.mimecast.com', 'Mimecast', 'email_security'],
    ['spf', 'v=spf1 include:spf.hornetsecurity.com -all', 'Hornetsecurity', 'email_security'],
    ['ns', 'ada.ns.cloudflare.com', 'Cloudflare', 'web_protection'],
    ['cname', 'abc.x.incapdns.net', 'Imperva', 'web_protection'],
    ['dmarc', 'v=DMARC1; p=none; rua=mailto:a@empresa.es,mailto:b@ag.dmarcian.com!10m', 'dmarcian', 'dmarc_monitoring'],
  ] as const)('reconoce %s %s', (record, value, name, type) => {
    const result = assessCybersecurity([answer(record, [value])]);

    expect(result.status).toBe('detected');
    expect(result.providers).toMatchObject([{ name, type }]);
  });

  it('describe el registro como evidencia, una sola vez por servicio', () => {
    expect(
      assessCybersecurity([
        answer('mx', ['mx1.empresa.pphosted.com', 'mx2.empresa.pphosted.com']),
        answer('spf', ['v=spf1 include:spf.empresa.pphosted.com ~all']),
        answer('cname', ['empresa.cdn.cloudflare.net'], 'www.empresa.es'),
      ]).providers,
    ).toEqual([
      { name: 'Proofpoint', type: 'email_security', evidence: 'MX mx1.empresa.pphosted.com' },
      { name: 'Cloudflare', type: 'web_protection', evidence: 'CNAME www.empresa.es → empresa.cdn.cloudflare.net' },
    ]);
  });

  it('no cuenta el correo ni el alojamiento corrientes, ni dominios que solo se parecen', () => {
    expect(
      assessCybersecurity([
        answer('mx', ['empresa-es.mail.protection.outlook.com', 'aspmx.l.google.com', 'route1.mx.cloudflare.net']),
        answer('mx', ['mx.falsopphosted.com', 'pphosted.com.example.net']),
        answer('spf', ['v=spf1 include:spf.protection.outlook.com include:_spf.google.com -all']),
        answer('spf', ['google-site-verification=pphosted.com']),
        answer('ns', ['ns1.dondominio.com', 'ns-1.awsdns-01.org']),
        answer('cname', ['d111.cloudfront.net', 'shops.myshopify.com']),
        answer('dmarc', ['v=DMARC1; p=reject; rua=mailto:dmarc@empresa.es']),
      ]),
    ).toEqual({ status: 'not_detected', providers: [] });
  });

  it('es unknown si alguna consulta falla sin hallazgos o no había nada que consultar', () => {
    expect(assessCybersecurity([answer('mx', []), answer('ns', null)]).status).toBe('unknown');
    expect(assessCybersecurity([]).status).toBe('unknown');
  });

  it('un hallazgo vale aunque falle otra consulta', () => {
    expect(assessCybersecurity([answer('mx', null), answer('ns', ['ada.ns.cloudflare.com'])]).status).toBe('detected');
  });
});

describe('DnsCybersecurityInspector', () => {
  const company = (domain: string) => ({ website: `https://${domain}/`, email: `info@${domain}` });
  /** Consultas que genera una empresa con web y email en el mismo dominio. */
  const QUERIES_PER_COMPANY = 5;

  function inspector(
    lookup: DnsLookup,
    options: {
      concurrency?: number;
      queryTimeoutMs?: number;
      deadlineMs?: number;
      interactiveDeadlineMs?: number;
    } = {},
    now?: () => number,
  ) {
    return new DnsCybersecurityInspector(lookup, new InMemoryCache(100, now), {
      concurrency: 10,
      queryTimeoutMs: 1000,
      deadlineMs: 1000,
      interactiveDeadlineMs: 1000,
      cacheTtlMs: 60_000,
      failureCacheTtlMs: 1000,
      ...options,
    });
  }

  it('devuelve un resultado por empresa, en orden', async () => {
    const lookup: DnsLookup = async (name, type) =>
      name === 'protegida.es' && type === 'NS' ? ['ada.ns.cloudflare.com'] : [];

    const results = await inspector(lookup).inspect([company('otra.es'), company('protegida.es')]);

    expect(results.map((result) => result.status)).toEqual(['not_detected', 'detected']);
  });

  it('no repite consultas, ni simultáneas ni ya respondidas', async () => {
    const lookup = vi.fn<DnsLookup>(async () => []);
    const subject = inspector(lookup);

    await Promise.all([subject.inspect([company('a.es'), company('a.es')]), subject.inspect([company('a.es')])]);
    await subject.inspect([company('a.es')]);

    expect(lookup).toHaveBeenCalledTimes(QUERIES_PER_COMPANY);
  });

  it('guarda los fallos muy poco tiempo, como unknown, y después vuelve a consultar', async () => {
    let now = 0;
    const lookup = vi.fn<DnsLookup>(async () => {
      throw new Error('SERVFAIL');
    });
    const subject = inspector(lookup, {}, () => now);
    const unknown = [{ status: 'unknown', providers: [] }];

    expect(await subject.inspect([company('a.es')])).toEqual(unknown);
    lookup.mockImplementation(async () => []);
    expect(await subject.inspect([company('a.es')])).toEqual(unknown);
    expect(lookup).toHaveBeenCalledTimes(QUERIES_PER_COMPANY);
    now = 1001;

    expect(await subject.inspect([company('a.es')])).toEqual([{ status: 'not_detected', providers: [] }]);
    expect(lookup).toHaveBeenCalledTimes(QUERIES_PER_COMPANY * 2);
  });

  it('respeta el límite de consultas simultáneas', async () => {
    let active = 0;
    let peak = 0;
    const lookup: DnsLookup = async () => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return [];
    };

    const results = await inspector(lookup, { concurrency: 3 }).inspect(['a.es', 'b.es', 'c.es'].map(company));

    expect(peak).toBe(3);
    expect(results.every((result) => result.status === 'not_detected')).toBe(true);
  });

  it.each([
    ['cada consulta', { queryTimeoutMs: 10 }],
    ['la inspección completa', { deadlineMs: 10 }],
  ])('si se agota el tiempo de %s responde unknown', async (_, options) => {
    const never: DnsLookup = () => new Promise(() => {});

    expect(await inspector(never, options).inspect([company('a.es')])).toEqual([{ status: 'unknown', providers: [] }]);
  });

  it('una inspección interactiva usa su propio plazo, más corto', async () => {
    const slow: DnsLookup = () => new Promise((resolve) => setTimeout(resolve, 50, []));
    const subject = inspector(slow, { interactiveDeadlineMs: 5 });

    expect(await subject.inspect([company('a.es')], { interactive: true })).toEqual([
      { status: 'unknown', providers: [] },
    ]);
    expect(await subject.inspect([company('a.es')])).toEqual([{ status: 'not_detected', providers: [] }]);
  });
});
