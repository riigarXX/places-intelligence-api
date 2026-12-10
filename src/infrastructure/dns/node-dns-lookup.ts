import { Resolver } from 'node:dns/promises';
import type { DnsRecordType } from '../../domain/cybersecurity.js';

/** Devuelve los valores del registro, vacío si no existe; falla si no se puede saber. */
export type DnsLookup = (name: string, type: DnsRecordType) => Promise<string[]>;

/** Respuestas del servidor que significan "no existe", no que la consulta haya fallado. */
const NO_RECORD_CODES = new Set(['ENOTFOUND', 'ENODATA']);

export function createNodeDnsLookup(timeoutMs: number): DnsLookup {
  const resolver = new Resolver({ timeout: timeoutMs, tries: 2 });
  const resolve: Record<DnsRecordType, (name: string) => Promise<string[]>> = {
    MX: async (name) => (await resolver.resolveMx(name)).map((record) => record.exchange),
    TXT: async (name) => (await resolver.resolveTxt(name)).map((chunks) => chunks.join('')),
    NS: (name) => resolver.resolveNs(name),
    CNAME: (name) => resolver.resolveCname(name),
  };

  return async (name, type) => {
    try {
      return await resolve[type](name);
    } catch (error) {
      if (NO_RECORD_CODES.has((error as NodeJS.ErrnoException).code ?? '')) return [];
      throw error;
    }
  };
}
