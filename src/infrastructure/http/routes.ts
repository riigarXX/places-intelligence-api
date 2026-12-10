import { Router } from 'express';
import type { FindNearbyBusinesses } from '../../application/use-cases/find-nearby-businesses.js';
import type { ListCategories } from '../../application/use-cases/list-categories.js';
import { findNearbyController, listCategoriesController } from './controllers/businesses-controller.js';

export interface UseCases {
  findNearbyBusinesses: FindNearbyBusinesses;
  listCategories: ListCategories;
}

export function apiRoutes({ findNearbyBusinesses, listCategories }: UseCases): Router {
  const router = Router();
  router.get('/businesses/nearby', findNearbyController(findNearbyBusinesses));
  router.get('/categories', listCategoriesController(listCategories));
  return router;
}
