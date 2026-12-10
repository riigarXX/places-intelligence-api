import type { RequestHandler } from 'express';
import type { FindNearbyBusinesses } from '../../../application/use-cases/find-nearby-businesses.js';
import type { ListCategories } from '../../../application/use-cases/list-categories.js';
import { presentNearby } from '../presenters/nearby-presenter.js';
import { parseNearbyQuery } from '../schemas/nearby-query.js';

export function findNearbyController(findNearbyBusinesses: FindNearbyBusinesses): RequestHandler {
  return async (req, res) => {
    const result = await findNearbyBusinesses.execute(parseNearbyQuery(req.query));
    res.json(presentNearby(result));
  };
}

export function listCategoriesController(listCategories: ListCategories): RequestHandler {
  return (_req, res) => {
    res.json({ data: listCategories.execute() });
  };
}
