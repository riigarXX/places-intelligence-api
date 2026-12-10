import { describe, expect, it } from 'vitest';
import { describeZone, SPAIN, SPAIN_BOUNDS, toBoundingBox, zoneForViewport } from '../src/domain/zone';

describe('toBoundingBox', () => {
  it('conserva unos límites normales, redondeados', () => {
    expect(toBoundingBox(-3.7212345678, 40.41, -3.69, 40.43)).toEqual({
      minLng: -3.72123,
      minLat: 40.41,
      maxLng: -3.69,
      maxLat: 40.43,
    });
  });

  it('recorta lo que se sale del mundo', () => {
    expect(toBoundingBox(-200, -95, 20, 95)).toEqual({ minLng: -180, minLat: -90, maxLng: 20, maxLat: 90 });
  });

  it('devuelve al rango las copias del mundo de MapLibre', () => {
    expect(toBoundingBox(356, 40, 357, 41)).toEqual({ minLng: -4, minLat: 40, maxLng: -3, maxLat: 41 });
    expect(toBoundingBox(-364, 40, -363, 41)).toEqual({ minLng: -4, minLat: 40, maxLng: -3, maxLat: 41 });
  });

  it('una vista de más de una vuelta es el mundo entero', () => {
    expect(toBoundingBox(-300, -60, 300, 70)).toMatchObject({ minLng: -180, maxLng: 180 });
  });

  it('descarta límites vacíos o no numéricos', () => {
    expect(toBoundingBox(-3, 40, -3, 41)).toBeNull();
    expect(toBoundingBox(Number.NaN, 40, -3, 41)).toBeNull();
  });
});

describe('zoneForViewport', () => {
  const [[west, south], [east, north]] = SPAIN_BOUNDS;

  it('si cabe toda la península y Baleares, es el listado nacional', () => {
    expect(zoneForViewport(west, south, east, north)).toBe(SPAIN);
    expect(zoneForViewport(-30, 20, 20, 60)).toBe(SPAIN);
  });

  it('si se ve solo una parte, es la zona visible', () => {
    expect(zoneForViewport(-4, 40, -3, 41)).toMatchObject({ kind: 'viewport' });
    expect(zoneForViewport(west + 1, south, east, north)).toMatchObject({ kind: 'viewport' });
  });
});

describe('describeZone', () => {
  it('describe cada zona', () => {
    expect(describeZone(SPAIN)).toBe('en España');
    expect(describeZone({ kind: 'viewport', bbox: toBoundingBox(-4, 40, -3, 41)! })).toBe('en la zona visible');
    const point = { kind: 'point', location: { lat: 40, lng: -3 }, radius: 500 } as const;
    expect(describeZone(point)).toBe('a menos de 500 m del punto elegido');
    expect(describeZone(point, 'Gran Vía, Madrid')).toBe('a menos de 500 m de Gran Vía, Madrid');
  });
});
