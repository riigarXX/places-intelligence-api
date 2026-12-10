import { describe, expect, it } from 'vitest';
import { AddressNotFoundError, LocationRequiredError } from '../src/domain/errors.js';
import { candidate, CENTER, fakes, withWebsite } from './helpers.js';

const input = { location: { coordinates: CENTER }, radiusMeters: 500, limit: 20 };

describe('FindNearbyBusinesses', () => {
  it('ordena por distancia y descarta lo que queda fuera del radio', async () => {
    const { useCase } = fakes([candidate('far', 300), candidate('outside', 900), candidate('near', 50)]);

    const result = await useCase.execute(input);

    expect(result.businesses.map((business) => business.id)).toEqual(['near', 'far']);
    expect(result.total).toBe(2);
    expect(result.businesses[0]?.distanceMeters).toBeGreaterThanOrEqual(49);
    expect(result.businesses[0]?.distanceMeters).toBeLessThanOrEqual(51);
  });

  it('aplica el filtro hasWebsite y el orden antes del límite', async () => {
    const { useCase } = fakes([
      candidate('a', 10),
      candidate('b', 400, withWebsite),
      candidate('c', 20),
      candidate('d', 200, withWebsite),
    ]);

    const result = await useCase.execute({ ...input, hasWebsite: true, limit: 1 });

    expect(result.businesses.map((business) => business.id)).toEqual(['d']);
    expect(result.total).toBe(2);
  });

  it('con hasWebsite=false devuelve solo los negocios sin web', async () => {
    const { useCase } = fakes([candidate('a', 10, withWebsite), candidate('b', 20)]);

    const result = await useCase.execute({ ...input, hasWebsite: false });

    expect(result.businesses.map((business) => business.id)).toEqual(['b']);
  });

  it('geocodifica la dirección y usa sus coordenadas', async () => {
    const { useCase, geocode, search } = fakes();

    const result = await useCase.execute({ ...input, location: { address: 'Sol, Madrid' } });

    expect(geocode).toHaveBeenCalledWith('Sol, Madrid');
    expect(search).toHaveBeenCalledWith({ center: CENTER, radiusMeters: 500, category: undefined, hasWebsite: undefined, limit: 20 });
    expect(result.resolvedAddress).toBe('Puerta del Sol, Madrid');
  });

  it('lanza AddressNotFoundError si la dirección no existe', async () => {
    const { useCase, geocode } = fakes();
    geocode.mockResolvedValue(null);

    await expect(useCase.execute({ ...input, location: { address: 'xyz' } })).rejects.toBeInstanceOf(
      AddressNotFoundError,
    );
  });

  it('lanza LocationRequiredError sin ubicación', async () => {
    const { useCase } = fakes();

    await expect(useCase.execute({ radiusMeters: 500, limit: 20 })).rejects.toBeInstanceOf(LocationRequiredError);
  });

  it('prioriza el dato del local y consulta Wikidata en un solo lote', async () => {
    const { useCase, findEmployeeCounts } = fakes([
      candidate('local', 10, { employeesAtLocation: 4, organizationIds: ['Q1'] }),
      candidate('chain', 20, { organizationIds: ['Q2', 'Q3'] }),
      candidate('same-chain', 30, { organizationIds: ['Q3'] }),
      candidate('unknown', 40),
    ]);
    findEmployeeCounts.mockResolvedValue(new Map([['Q3', 5000]]));

    const { businesses } = await useCase.execute(input);

    expect(findEmployeeCounts).toHaveBeenCalledTimes(1);
    expect(findEmployeeCounts).toHaveBeenCalledWith(['Q2', 'Q3']);
    expect(businesses.map((business) => business.employees)).toEqual([
      { known: true, count: 4, scope: 'location', source: 'openstreetmap' },
      { known: true, count: 5000, scope: 'organization', source: 'wikidata' },
      { known: true, count: 5000, scope: 'organization', source: 'wikidata' },
      { known: false, count: null, scope: null, source: null },
    ]);
    expect(businesses[0]).not.toHaveProperty('organizationIds');
    expect(businesses[0]).not.toHaveProperty('employeesAtLocation');
  });

  it('solo consulta los empleados de los negocios que se devuelven', async () => {
    const { useCase, findEmployeeCounts } = fakes([
      candidate('a', 10, { organizationIds: ['Q1'] }),
      candidate('b', 20, { organizationIds: ['Q2'] }),
    ]);

    await useCase.execute({ ...input, limit: 1 });

    expect(findEmployeeCounts).toHaveBeenCalledWith(['Q1']);
  });

  it('responde con empleados desconocidos si Wikidata falla', async () => {
    const { useCase, findEmployeeCounts, onEmployeeLookupError } = fakes([
      candidate('a', 10, { organizationIds: ['Q1'] }),
    ]);
    findEmployeeCounts.mockRejectedValue(new Error('caído'));

    const { businesses } = await useCase.execute(input);

    expect(businesses[0]?.employees.known).toBe(false);
    expect(onEmployeeLookupError).toHaveBeenCalledOnce();
  });
});
