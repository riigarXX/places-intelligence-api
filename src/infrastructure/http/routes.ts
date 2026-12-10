import { Router } from 'express';
import type { FindLeads } from '../../application/use-cases/find-leads.js';
import type { FindNearbyBusinesses } from '../../application/use-cases/find-nearby-businesses.js';
import type { ListCategories } from '../../application/use-cases/list-categories.js';
import {
  findLeadsController,
  findNearbyController,
  listCategoriesController,
} from './controllers/businesses-controller.js';

export interface UseCases {
  findNearbyBusinesses: FindNearbyBusinesses;
  findLeads: FindLeads;
  listCategories: ListCategories;
}

export function apiRoutes({ findNearbyBusinesses, findLeads, listCategories }: UseCases): Router {
  const router = Router();
  router.get('/businesses/nearby', findNearbyController(findNearbyBusinesses));
  router.get('/leads', findLeadsController(findLeads));
  router.get('/categories', listCategoriesController(listCategories));
  return router;
}
