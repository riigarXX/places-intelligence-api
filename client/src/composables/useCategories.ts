import { shallowRef } from 'vue';
import { fetchCategories } from '../api/client';
import type { Category } from '../api/types';

const categories = shallowRef<Category[]>([]);
let pending: Promise<void> | null = null;

function load(): Promise<void> {
  if (categories.value.length > 0) return Promise.resolve();
  // Un fallo no bloquea la búsqueda; se reintenta cuando la API vuelve a responder.
  pending ??= fetchCategories()
    .then((list) => {
      categories.value = list;
    })
    .catch(() => {})
    .finally(() => {
      pending = null;
    });
  return pending;
}

function categoryName(id: string): string {
  if (id === 'other') return 'Otros';
  return categories.value.find((category) => category.id === id)?.name ?? id;
}

export function useCategories() {
  return { categories, load, categoryName };
}
