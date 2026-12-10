import { describe, expect, it } from 'vitest';
import { csvCell, leadsToCsv, toCsv } from '../src/domain/csv';
import type { Lead } from '../src/domain/leads';
import { business } from './fixtures';

describe('csvCell', () => {
  it.each(['=1+1', '+34 910', '-2', '@SUM(A1)', '\t=1', '\r=1', '  =1', '\n=1', '＝1'])(
    'neutraliza la fórmula %j',
    (value) => expect(csvCell(value).startsWith(`"'`)).toBe(true),
  );

  it('no altera textos normales ni números negativos', () => {
    expect(csvCell('Bar Sol')).toBe('"Bar Sol"');
    expect(csvCell(-3.7038)).toBe('-3.7038');
    expect(csvCell(null)).toBe('');
  });

  it('escapa comillas y conserva separadores y saltos de línea dentro de la celda', () => {
    expect(csvCell('El "Rincón"; 2\nplanta')).toBe('"El ""Rincón""; 2\nplanta"');
  });
});

describe('exportación', () => {
  it('empieza con BOM y separa filas con CRLF', () => {
    expect(toCsv(['a', 'b'], [[1, 'x']])).toBe('\uFEFF"a";"b"\r\n1;"x"\r\n');
  });

  it('exporta leads con estado y notas', () => {
    const lead: Lead = {
      key: 'k',
      business: business({ name: '=HYPERLINK("x")' }),
      radius: 500,
      attribution: 'Overture',
      status: 'contacted',
      notes: '=2+2',
      savedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const csv = leadsToCsv([lead], (id) => id);
    expect(csv).toContain(`"'=HYPERLINK(""x"")";"bakery"`);
    expect(csv).toContain(`"Contactado";"'=2+2"`);
    expect(csv).toContain(';"Overture"\r\n');
  });
});
