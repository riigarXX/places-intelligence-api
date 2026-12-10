import { describe, expect, it } from 'vitest';
import { scoreBusiness, tierFor } from '../src/domain/score';
import { business } from './fixtures';

describe('scoreBusiness', () => {
  it('da 100 a un negocio sin web, contactable y en el centro', () => {
    const score = scoreBusiness(business({ distanceMeters: 0 }), 500);
    expect(score.value).toBe(100);
    expect(score.tier).toBe('high');
  });

  it('da 0 a un negocio con web, sin contacto y en el borde del radio', () => {
    const score = scoreBusiness(
      business({ website: 'https://example.com/', phone: null, email: null, distanceMeters: 500 }),
      500,
    );
    expect(score.value).toBe(0);
    expect(score.tier).toBe('low');
  });

  it('desglosa la puntuación en motivos que suman el total', () => {
    const score = scoreBusiness(business({ email: null, distanceMeters: 250 }), 500);
    expect(score.reasons.map((reason) => [reason.id, reason.points])).toEqual([
      ['website', 50],
      ['phone', 20],
      ['email', 0],
      ['proximity', 8],
    ]);
    expect(score.value).toBe(78);
  });

  it('no puntúa contactos inutilizables', () => {
    const score = scoreBusiness(business({ phone: 'llamar luego', email: 'no-es-un-email' }), 500);
    expect(score.reasons.find((reason) => reason.id === 'phone')?.points).toBe(0);
    expect(score.reasons.find((reason) => reason.id === 'email')?.points).toBe(0);
  });

  it('se mantiene entre 0 y 100 con distancias fuera de rango', () => {
    expect(scoreBusiness(business({ distanceMeters: -10 }), 500).value).toBe(100);
    expect(scoreBusiness(business({ distanceMeters: 9000 }), 500).value).toBe(85);
    expect(scoreBusiness(business({ distanceMeters: 10 }), 0).value).toBe(85);
  });

  it('aplica los umbrales de cada nivel', () => {
    expect([tierFor(70), tierFor(69), tierFor(40), tierFor(39)]).toEqual(['high', 'medium', 'medium', 'low']);
  });
});
