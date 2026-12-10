import type { Cache } from '../../application/ports/cache.js';
import type { CybersecurityInspector, InspectionTarget } from '../../application/ports/cybersecurity-inspector.js';
import { assessCybersecurity, dnsQueriesFor, type Cybersecurity, type DnsQuery } from '../../domain/cybersecurity.js';
import type { DnsLookup } from './node-dns-lookup.js';

export interface DnsInspectorOptions {
  /** Consultas simultáneas, sumando todas las peticiones. */
  concurrency: number;
  /** Tiempo máximo de cada consulta, desde que sale. */
  queryTimeoutMs: number;
  /** Tiempo máximo de una inspección completa; lo que no haya respondido queda como `unknown`. */
  deadlineMs: number;
  /** Plazo de las inspecciones interactivas, más corto. */
  interactiveDeadlineMs: number;
  cacheTtlMs: number;
  /** Breve: evita esperar en cada petición por dominios rotos sin dar el fallo por definitivo. */
  failureCacheTtlMs: number;
}

/** Deduce los servicios de ciberseguridad de cada empresa solo con consultas DNS públicas. */
export class DnsCybersecurityInspector implements CybersecurityInspector {
  /** Para que dos empresas o peticiones no repitan una consulta en curso. */
  private readonly pending = new Map<string, Promise<string[] | null>>();
  private readonly waiting: (() => void)[] = [];
  private active = 0;

  constructor(
    private readonly lookup: DnsLookup,
    private readonly cache: Cache,
    private readonly options: DnsInspectorOptions,
  ) {}

  async inspect(targets: InspectionTarget[], { interactive = false } = {}): Promise<Cybersecurity[]> {
    const { deadlineMs, interactiveDeadlineMs } = this.options;
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<null>((resolve) => {
      timer = setTimeout(resolve, interactive ? interactiveDeadlineMs : deadlineMs, null);
    });
    try {
      return await Promise.all(
        targets.map(async (target) =>
          assessCybersecurity(
            await Promise.all(
              dnsQueriesFor(target).map(async (query) => ({
                ...query,
                // Al vencer el plazo la consulta sigue su curso y queda en caché para la próxima vez.
                values: await Promise.race([this.resolve(query), deadline]),
              })),
            ),
          ),
        ),
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /** `null` si falla. */
  private resolve({ name, type }: DnsQuery): Promise<string[] | null> {
    const key = `dns:${type}:${name}`;
    const cached = this.cache.get<string[] | null>(key);
    if (cached !== undefined) return Promise.resolve(cached);

    let query = this.pending.get(key);
    if (!query) {
      query = this.limited(() => this.withTimeout(this.lookup(name, type)))
        .then(
          (values) => {
            this.cache.set(key, values, this.options.cacheTtlMs);
            return values;
          },
          () => {
            this.cache.set(key, null, this.options.failureCacheTtlMs);
            return null;
          },
        )
        .finally(() => this.pending.delete(key));
      this.pending.set(key, query);
    }
    return query;
  }

  private async limited<T>(task: () => Promise<T>): Promise<T> {
    if (this.active < this.options.concurrency) this.active++;
    // Quien termina cede su hueco al siguiente, sin liberarlo.
    else await new Promise<void>((resolve) => this.waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }

  private async withTimeout<T>(promise: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Consulta DNS sin respuesta')), this.options.queryTimeoutMs);
    });
    try {
      return await Promise.race([promise, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
