import type {
  BusinessCandidate,
  BusinessProvider,
  BusinessSearchQuery,
} from '../../application/ports/business-provider.js';

export interface RegionalBusinessProvider extends BusinessProvider {
  covers(query: BusinessSearchQuery): boolean;
}

/** Usa el proveedor regional dentro de su cobertura y el de respaldo fuera de ella. */
export class CoverageFallbackProvider implements BusinessProvider {
  constructor(
    private readonly regional: RegionalBusinessProvider,
    private readonly fallback: BusinessProvider,
  ) {}

  get name() {
    return this.regional.name;
  }

  get attribution() {
    return this.regional.attribution;
  }

  providerFor(query: BusinessSearchQuery): BusinessProvider {
    return this.regional.covers(query) ? this.regional : this.fallback;
  }

  search(query: BusinessSearchQuery): Promise<BusinessCandidate[]> {
    return this.providerFor(query).search(query);
  }
}
