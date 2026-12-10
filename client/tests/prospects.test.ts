import { describe, expect, it } from 'vitest';
import { businessKey } from '../src/domain/business';
import { isValidAddress } from '../src/domain/filters';
import { circleRing, searchBounds } from '../src/domain/geo';

describe('businessKey', () => {
  it('es estable ante mayúsculas, espacios y cambios mínimos de coordenadas', () => {
    expect(businessKey({ name: ' Bar  SOL ', coordinates: { lat: 40.416801, lng: -3.703801 } })).toBe(
      businessKey({ name: 'bar sol', coordinates: { lat: 40.4168, lng: -3.7038 } }),
    );
  });
});

describe('búsqueda', () => {
  const center = { lat: 40.4168, lng: -3.7038 };

  it('exige 3 caracteres en la dirección', () => {
    expect([isValidAddress(''), isValidAddress('ab'), isValidAddress('abc')]).toEqual([true, false, true]);
  });

  it('dibuja un círculo cerrado con el radio pedido', () => {
    const ring = circleRing(center, 1000);
    expect(ring[0]).toEqual(ring.at(-1));
    const [[, south], [, north]] = searchBounds(center, 1000);
    expect((north - south) * 111_195).toBeCloseTo(2000, -1);
  });
});
