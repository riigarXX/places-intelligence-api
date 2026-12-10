import { computed, ref, shallowRef } from 'vue';
import {
  countByStatus,
  MAX_NOTES_LENGTH,
  parseStoredLeads,
  serializeLeads,
  type Lead,
  type LeadStatus,
} from '../domain/leads';
import type { Prospect } from '../domain/prospect';

export const LEADS_STORAGE_KEY = 'prospect-radar:leads';
export const LEADS_BACKUP_KEY = 'prospect-radar:leads:backup';

export type LeadStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function createLeadStore(storage: LeadStorage | null, now = () => new Date().toISOString()) {
  const leads = shallowRef<Lead[]>([]);
  const warning = ref<string | null>(null);

  function reload() {
    if (!storage) {
      warning.value = 'El navegador no permite guardar datos: los leads se perderán al cerrar la pestaña.';
      return;
    }
    try {
      const raw = storage.getItem(LEADS_STORAGE_KEY);
      const parsed = parseStoredLeads(raw);
      leads.value = parsed.leads;
      if (parsed.damaged && raw !== null) {
        storage.setItem(LEADS_BACKUP_KEY, raw);
        warning.value = `Algunos leads guardados estaban dañados. Hay una copia del original en localStorage (${LEADS_BACKUP_KEY}).`;
      }
    } catch {
      warning.value = 'No se han podido leer los leads guardados.';
    }
  }

  function commit(next: Lead[]) {
    leads.value = next;
    if (!storage) return;
    try {
      storage.setItem(LEADS_STORAGE_KEY, serializeLeads(next));
      warning.value = null;
    } catch {
      warning.value = 'No se han podido guardar los cambios: el almacenamiento del navegador está lleno o bloqueado.';
    }
  }

  const byKey = computed(() => new Map(leads.value.map((lead) => [lead.key, lead])));

  function update(key: string, changes: Partial<Pick<Lead, 'status' | 'notes'>>) {
    commit(leads.value.map((lead) => (lead.key === key ? { ...lead, ...changes, updatedAt: now() } : lead)));
  }

  reload();

  return {
    leads,
    warning,
    byKey,
    savedKeys: computed(() => new Set(byKey.value.keys())),
    counts: computed(() => countByStatus(leads.value)),
    reload,
    save(prospect: Prospect, radius: number, attribution: string) {
      if (byKey.value.has(prospect.key)) return;
      const date = now();
      commit([
        {
          key: prospect.key,
          business: prospect.business,
          radius,
          attribution,
          status: 'new',
          notes: '',
          savedAt: date,
          updatedAt: date,
        },
        ...leads.value,
      ]);
    },
    setStatus: (key: string, status: LeadStatus) => update(key, { status }),
    setNotes: (key: string, notes: string) => update(key, { notes: notes.slice(0, MAX_NOTES_LENGTH) }),
    remove: (key: string) => commit(leads.value.filter((lead) => lead.key !== key)),
  };
}

export type LeadStore = ReturnType<typeof createLeadStore>;
