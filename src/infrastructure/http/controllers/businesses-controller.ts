import type { RequestHandler } from 'express';
import type { FindLeads } from '../../../application/use-cases/find-leads.js';
import type { FindNearbyBusinesses } from '../../../application/use-cases/find-nearby-businesses.js';
import type { ListCategories } from '../../../application/use-cases/list-categories.js';
import { presentLeads } from '../presenters/leads-presenter.js';
import { presentNearby } from '../presenters/nearby-presenter.js';
import { parseLeadsQuery, parseNearbyQuery } from '../schemas/nearby-query.js';

export function findNearbyController(findNearbyBusinesses: FindNearbyBusinesses): RequestHandler {
  return async (req, res) => {
    const result = await findNearbyBusinesses.execute(parseNearbyQuery(req.query));
    res.json(presentNearby(result));
  };
}

export function findLeadsController(findLeads: FindLeads): RequestHandler {
  return async (req, res) => {
    const result = await findLeads.execute(parseLeadsQuery(req.query));
    res.json(presentLeads(result));
  };
}

export function listCategoriesController(listCategories: ListCategories): RequestHandler {
  return (_req, res) => {
    res.json({ data: listCategories.execute() });
  };
}
