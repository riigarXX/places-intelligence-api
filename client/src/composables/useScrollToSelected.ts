import { nextTick, watch, type ComponentPublicInstance } from 'vue';
import type { Selection } from '../domain/selection';

/** Desplaza la lista hasta el elemento seleccionado en el mapa. */
export function useScrollToSelected(selection: () => Selection | null) {
  const elements = new Map<string, Element>();

  function register(key: string, instance: ComponentPublicInstance | null) {
    const element: unknown = instance?.$el;
    if (element instanceof Element) elements.set(key, element);
    else elements.delete(key);
  }

  watch(selection, async (current) => {
    if (current?.source !== 'map') return;
    await nextTick();
    elements.get(current.key)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  return { register };
}
