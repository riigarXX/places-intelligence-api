import type { Company } from '../../domain/company.js';
import type { CompanyDirectory, CompanyQuery } from '../ports/company-directory.js';

export type RankedCompany = Company & { rank: number };

export interface ListNationalCompaniesResult {
  total: number;
  attribution: string;
  companies: RankedCompany[];
}

export class ListNationalCompanies {
  constructor(private readonly deps: { companyDirectory: CompanyDirectory }) {}

  async execute(query: CompanyQuery): Promise<ListNationalCompaniesResult> {
    const { total, companies } = await this.deps.companyDirectory.find(query);
    return {
      total,
      attribution: this.deps.companyDirectory.attribution,
      companies: companies.map((company, index) => ({ rank: index + 1, ...company })),
    };
  }
}
