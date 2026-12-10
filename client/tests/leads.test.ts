import { describe, expect, it } from 'vitest';
import { createLeadStore, LEADS_BACKUP_KEY, LEADS_STORAGE_KEY } from '../src/composables/leadStore';
import { parseStoredLeads } from '../src/domain/leads';
import { toProspect } from '../src/domain/prospect';
import { business } from './fixtures';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const prospect = toProspect(business(), 500);

describe('parseStoredLeads', () => {
  it.each(['{no es json', 'null', '[]', '{"version":99,"leads":[]}', '{"version":1,"leads":{}}'])(
    'tolera el contenido corrupto %j',
    (raw) => expect(parseStoredLeads(raw)).toEqual({ leads: [], damaged: true }),
  );

  it('conserva los leads válidos y corrige campos dañados', () => {
    const raw = JSON.stringify({
      version: 1,
      leads: [null, { business: { name: 'sin coordenadas' } }, { business: business(), status: 'raro', notes: 7 }],
    });
    const { leads, damaged } = parseStoredLeads(raw);
    expect(damaged).toBe(true);
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ key: prospect.key, status: 'new', notes: '', radius: 500 });
  });
});

describe('createLeadStore', () => {
  it('guarda, actualiza y recupera leads', () => {
    const storage = memoryStorage();
    const store = createLeadStore(storage);
    store.save(prospect, 500, 'Overture');
    store.save(prospect, 500, 'Overture');
    store.setStatus(prospect.key, 'interested');
    store.setNotes(prospect.key, 'Llamar el lunes');

    const reloaded = createLeadStore(storage);
    expect(reloaded.leads.value).toHaveLength(1);
    expect(reloaded.leads.value[0]).toMatchObject({ status: 'interested', notes: 'Llamar el lunes' });
    expect(reloaded.counts.value).toMatchObject({ interested: 1, new: 0 });

    reloaded.remove(prospect.key);
    expect(createLeadStore(storage).leads.value).toEqual([]);
  });

  it('respalda los datos corruptos antes de que se sobrescriban', () => {
    const storage = memoryStorage({ [LEADS_STORAGE_KEY]: '{roto' });
    const store = createLeadStore(storage);
    expect(store.warning.value).not.toBeNull();
    store.save(prospect, 500, '');
    expect(storage.data.get(LEADS_BACKUP_KEY)).toBe('{roto');
  });

  it('sigue funcionando en memoria si no se puede escribir', () => {
    const store = createLeadStore({
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    store.save(prospect, 500, '');
    expect(store.leads.value).toHaveLength(1);
    expect(store.warning.value).toContain('No se han podido guardar');
  });
});
