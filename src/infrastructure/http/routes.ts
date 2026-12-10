import { Router } from 'express';
import type { FindLeads } from '../../application/use-cases/find-leads.js';
import type { FindNearbyBusinesses } from '../../application/use-cases/find-nearby-businesses.js';
import type { ListCategories } from '../../application/use-cases/list-categories.js';
import type { ListNationalCompanies } from '../../application/use-cases/list-national-companies.js';
import {
  findLeadsController,
  findNearbyController,
  listCategoriesController,
  listNationalCompaniesController,
} from './controllers/businesses-controller.js';

export interface UseCases {
  findNearbyBusinesses: FindNearbyBusinesses;
  findLeads: FindLeads;
  listNationalCompanies: ListNationalCompanies;
  listCategories: ListCategories;
}

export function apiRoutes(useCases: UseCases): Router {
  const { findNearbyBusinesses, findLeads, listNationalCompanies, listCategories } = useCases;
  const router = Router();
  router.get('/businesses/nearby', findNearbyController(findNearbyBusinesses));
  router.get('/leads', findLeadsController(findLeads));
  router.get('/national', listNationalCompaniesController(listNationalCompanies));
  router.get('/categories', listCategoriesController(listCategories));
  return router;
}
