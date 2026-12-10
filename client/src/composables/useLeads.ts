import { createLeadStore, LEADS_STORAGE_KEY, type LeadStore } from './leadStore';

let store: LeadStore | null = null;

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function useLeads(): LeadStore {
  if (!store) {
    const created = createLeadStore(browserStorage());
    // Sin esto, dos pestañas abiertas se sobrescribirían los cambios.
    window.addEventListener('storage', (event) => {
      if (event.key === LEADS_STORAGE_KEY) created.reload();
    });
    store = created;
  }
  return store;
}

/** Quitar un lead con notas o ya trabajado pide confirmación, porque no se puede deshacer. */
export function removeLeadWithConfirmation(key: string) {
  const leads = useLeads();
  const lead = leads.byKey.value.get(key);
  if (!lead) return;
  const worked = lead.notes.trim() !== '' || lead.status !== 'new';
  if (!worked || window.confirm(`¿Quitar "${lead.business.name}" de tus leads? Se perderán su estado y sus notas.`)) {
    leads.remove(key);
  }
}
