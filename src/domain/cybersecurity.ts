/** Qué servicios de ciberseguridad delatan los registros DNS públicos de una empresa. */
import { CYBERSECURITY_SIGNATURES } from './cybersecurity-signatures.js';
import { ownEmailDomain } from './lead-scoring.js';

export const CYBERSECURITY_STATUSES = ['detected', 'not_detected', 'unknown'] as const;
export const CYBERSECURITY_PROVIDER_TYPES = ['email_security', 'web_protection', 'dmarc_monitoring'] as const;

export type CybersecurityStatus = (typeof CYBERSECURITY_STATUSES)[number];
export type CybersecurityProviderType = (typeof CYBERSECURITY_PROVIDER_TYPES)[number];

export interface CybersecurityProvider {
  name: string;
  type: CybersecurityProviderType;
  /** El registro DNS concreto del que se deduce. */
  evidence: string;
}

export interface Cybersecurity {
  /** `unknown`: no se ha podido comprobar, que no es lo mismo que no haber encontrado nada. */
  status: CybersecurityStatus;
  providers: CybersecurityProvider[];
}

export type DnsRecordKind = 'mx' | 'spf' | 'ns' | 'cname' | 'dmarc';
export type DnsRecordType = 'MX' | 'TXT' | 'NS' | 'CNAME';

export interface DnsQuery {
  record: DnsRecordKind;
  type: DnsRecordType;
  name: string;
}

export interface DnsAnswer extends DnsQuery {
  /** `null` si la consulta ha fallado; vacío si el registro no existe. */
  values: string[] | null;
}

/** Su DNS es de la plataforma o de la administración que aloja la página, no de la empresa. */
const SHARED_DOMAINS = [
  'about.me', 'blogspot.com', 'blogspot.com.es', 'business.site', 'canva.site', 'eatbu.com', 'es.tl', 'github.io',
  'godaddysites.com', 'google.com', 'jimdo.com', 'jimdofree.com', 'jimdosite.com', 'mystrikingly.com',
  'myshopify.com', 'negocio.site', 'netlify.app', 'odoo.com', 'site123.me', 'square.site', 'tumblr.com',
  'ueniweb.com', 'vercel.app', 'web.app', 'webador.es', 'webnode.com', 'webnode.es', 'webs.com', 'weebly.com',
  'wix.com', 'wixsite.com', 'wixstudio.com', 'wixstudio.io', 'wordpress.com', 'yolasite.com',
  'edu.gva.es', 'edu.xunta.es', 'edu.xunta.gal', 'educa.madrid.org', 'educa2.madrid.org', 'gobiernodecanarias.org',
  'juntadeandalucia.es', 'murciaeduca.es', 'xtec.cat',
];

/** Erratas habituales de proveedores de correo: son dominios ajenos, a menudo registrados por terceros. */
const MISSPELLED_MAIL_DOMAINS = new Set([
  'gamil.com', 'gmai.com', 'gmal.com', 'gmial.com', 'homail.com', 'hotmai.com', 'hotmal.com', 'hotmial.com',
]);

/** Segundos niveles bajo los que se registran dominios: `empresa.com.es`. */
const SECOND_LEVEL_LABELS = new Set(['ac', 'co', 'com', 'edu', 'gob', 'gov', 'net', 'nom', 'org']);

const isWithin = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
const isShared = (host: string) => SHARED_DOMAINS.some((domain) => isWithin(host, domain));
const normalizeHost = (host: string) => host.trim().toLowerCase().replace(/\.$/, '');

/** Dominio contratado al que pertenece un host (`tienda.empresa.com.es` → `empresa.com.es`). */
function registrableDomain(host: string): string {
  const labels = host.split('.');
  const hasSecondLevel = labels.at(-1)?.length === 2 && SECOND_LEVEL_LABELS.has(labels.at(-2) ?? '');
  return labels.slice(hasSecondLevel ? -3 : -2).join('.');
}

function hostOf(url: string): string | null {
  try {
    const host = normalizeHost(new URL(url).hostname);
    // Una dirección IP no tiene registros que consultar.
    return /\.\D[^.]*$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

const mailQueries = (domain: string): DnsQuery[] => [
  { record: 'mx', type: 'MX', name: domain },
  { record: 'spf', type: 'TXT', name: domain },
  { record: 'dmarc', type: 'TXT', name: `_dmarc.${domain}` },
];

/** Consultas necesarias para una empresa; ninguna si no tiene un dominio propio. */
export function dnsQueriesFor({ website, email }: { website: string; email: string }): DnsQuery[] {
  const host = hostOf(website);
  const webDomain = host && !isShared(host) ? registrableDomain(host) : null;
  const ownDomain = ownEmailDomain(email);
  const emailDomain = ownDomain && !isShared(ownDomain) && !MISSPELLED_MAIL_DOMAINS.has(ownDomain) ? ownDomain : null;

  const queries = [...new Set([webDomain, emailDomain])].flatMap((domain) => (domain ? mailQueries(domain) : []));
  if (host && webDomain) {
    queries.push({ record: 'ns', type: 'NS', name: webDomain });
    // El dominio sin más no puede tener CNAME: la web protegida suele estar en `www`.
    const hosts = host === webDomain || host === `www.${webDomain}` ? [`www.${webDomain}`] : [host];
    queries.push(...hosts.map((name): DnsQuery => ({ record: 'cname', type: 'CNAME', name })));
  }
  return queries;
}

interface Target {
  host: string;
  evidence: string;
}

/** Dominios a los que apunta un registro, cada uno con el texto que lo demuestra. */
function targetsOf({ record, name }: DnsQuery, value: string): Target[] {
  if (record === 'spf') {
    if (!/^v=spf1(\s|$)/i.test(value)) return [];
    return [...value.matchAll(/(?:^|\s)\+?(include:|redirect=)(\S+)/gi)].map(([, mechanism = '', host = '']) => ({
      host: normalizeHost(host),
      evidence: `SPF ${mechanism.toLowerCase()}${host}`,
    }));
  }
  if (record === 'dmarc') {
    if (!/^v=DMARC1\s*(;|$)/i.test(value)) return [];
    return [...value.matchAll(/(?:^|;)\s*(ru[af])\s*=([^;]*)/gi)].flatMap(([, tag = '', list = '']) =>
      [...list.matchAll(/mailto:[^\s,!]+@([^\s,!]+)/gi)].map(([address, host = '']) => ({
        host: normalizeHost(host),
        evidence: `DMARC ${tag.toLowerCase()}=${address}`,
      })),
    );
  }
  const host = normalizeHost(value);
  const evidence = record === 'cname' ? `CNAME ${name} → ${host}` : `${record.toUpperCase()} ${host}`;
  return [{ host, evidence }];
}

/** Un servicio por nombre y tipo, con la primera evidencia encontrada. */
function providersIn(answers: DnsAnswer[]): CybersecurityProvider[] {
  const found = new Map<string, CybersecurityProvider>();
  for (const answer of answers) {
    for (const { host, evidence } of (answer.values ?? []).flatMap((value) => targetsOf(answer, value))) {
      for (const { name, type, records, domains } of CYBERSECURITY_SIGNATURES) {
        const key = `${name}|${type}`;
        if (!found.has(key) && records.includes(answer.record) && domains.some((domain) => isWithin(host, domain))) {
          found.set(key, { name, type, evidence });
        }
      }
    }
  }
  return [...found.values()];
}

/** Sin hallazgos, solo se puede afirmar que no hay nada si todas las consultas han respondido. */
export function assessCybersecurity(answers: DnsAnswer[]): Cybersecurity {
  const providers = providersIn(answers);
  if (providers.length > 0) return { status: 'detected', providers };
  const complete = answers.length > 0 && answers.every((answer) => answer.values !== null);
  return { status: complete ? 'not_detected' : 'unknown', providers };
}
