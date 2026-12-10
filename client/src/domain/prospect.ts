import { businessKey, type Business } from './business';
import { scoreBusiness, type OpportunityScore } from './score';

export interface Prospect {
  key: string;
  business: Business;
  score: OpportunityScore;
}

export function toProspect(business: Business, radiusMeters: number): Prospect {
  return { key: businessKey(business), business, score: scoreBusiness(business, radiusMeters) };
}
