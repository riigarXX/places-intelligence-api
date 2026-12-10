import type { CybersecurityProviderType, DnsRecordKind } from './cybersecurity.js';

export interface CybersecuritySignature {
  name: string;
  type: CybersecurityProviderType;
  /** Registros en los que la firma es significativa. */
  records: readonly DnsRecordKind[];
  /** El destino del registro debe ser uno de estos dominios o un subdominio suyo. */
  domains: readonly string[];
}

const email = (name: string, domains: string[]): CybersecuritySignature => ({
  name,
  type: 'email_security',
  records: ['mx', 'spf'],
  domains,
});

const web = (name: string, records: DnsRecordKind[], domains: string[]): CybersecuritySignature => ({
  name,
  type: 'web_protection',
  records,
  domains,
});

const dmarc = (name: string, domains: string[]): CybersecuritySignature => ({
  name,
  type: 'dmarc_monitoring',
  records: ['dmarc'],
  domains,
});

/**
 * Solo servicios de seguridad. El correo y el alojamiento corrientes (Google Workspace, Microsoft 365,
 * Amazon, CDN genéricas, reenvío de correo de Cloudflare…) quedan fuera a propósito.
 */
export const CYBERSECURITY_SIGNATURES: readonly CybersecuritySignature[] = [
  email('Proofpoint', ['pphosted.com', 'ppe-hosted.com']),
  email('Mimecast', ['mimecast.com', 'mimecast.co.za', 'mimecast-offshore.com']),
  email('Barracuda', ['barracudanetworks.com']),
  email('Sophos', ['hydra.sophos.com', 'reflexion.net']),
  email('Trend Micro', ['trendmicro.com', 'trendmicro.eu']),
  email('Cisco', ['iphmx.com']),
  email('Fortinet', ['fortimail.com', 'fortimailcloud.com']),
  email('Hornetsecurity', ['hornetsecurity.com', 'antispameurope.com']),
  email('Symantec (Broadcom)', ['messagelabs.com']),
  email('Forcepoint', ['mailcontrol.com']),
  email('Trellix', ['fireeyecloud.com']),
  email('Check Point', ['cpmails.com', 'checkpointcloudsec.com']),
  email('AppRiver', ['arsmtp.com']),

  web('Cloudflare', ['ns'], ['ns.cloudflare.com']),
  web('Cloudflare', ['cname'], ['cdn.cloudflare.net']),
  web('Imperva', ['ns', 'cname'], ['incapdns.net', 'impervadns.net']),
  web('Akamai', ['ns'], ['akam.net']),
  web('Akamai', ['cname'], ['edgekey.net', 'edgesuite.net', 'akamaiedge.net']),
  web('Sucuri', ['ns', 'cname'], ['sucuridns.com', 'sucuri.net']),
  web('F5', ['cname'], ['vh.ves.io']),
  web('Radware', ['cname'], ['radwarecloud.net']),

  dmarc('dmarcian', ['dmarcian.com', 'dmarcian-eu.com']),
  dmarc('Valimail', ['vali.email']),
  dmarc('Agari', ['agari.com']),
  dmarc('Proofpoint', ['emaildefense.proofpoint.com']),
  dmarc('Red Sift OnDMARC', ['ondmarc.com', 'ondmarc.co.uk']),
  dmarc('EasyDMARC', ['easydmarc.com', 'easydmarc.eu', 'easydmarc.us']),
  dmarc('DMARC Analyzer (Mimecast)', ['dmarcanalyzer.com']),
  dmarc('PowerDMARC', ['powerdmarc.com']),
  dmarc('Sendmarc', ['sendmarc.com']),
  dmarc('URIports', ['uriports.com']),
  dmarc('Postmark DMARC', ['dmarc.postmarkapp.com']),
  dmarc('Cloudflare DMARC', ['dmarc-reports.cloudflare.net']),
];
