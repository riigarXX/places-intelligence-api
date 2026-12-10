<script setup lang="ts">
import { computed } from 'vue';
import type { Business } from '../domain/business';
import { mailtoHref, safeWebUrl, telHref } from '../domain/links';

const props = defineProps<{ business: Business }>();

const ICONS: Record<string, string> = {
  call: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2Z',
  email: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm-.5 1.5L12 13l8.5-6.5',
  web: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z',
  map: 'M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5',
};

const actions = computed(() => {
  const { phone, email, website, mapUrl } = props.business;
  return [
    { id: 'call', label: 'Llamar', href: telHref(phone), title: phone, external: false },
    { id: 'email', label: 'Email', href: mailtoHref(email), title: email, external: false },
    { id: 'web', label: 'Web', href: safeWebUrl(website), title: website, external: true },
    { id: 'map', label: 'Ver ficha', href: safeWebUrl(mapUrl), title: 'Abrir en un mapa externo', external: true },
  ].flatMap((action) => (action.href ? [{ ...action, href: action.href }] : []));
});
</script>

<template>
  <ul v-if="actions.length" class="quick-actions">
    <li v-for="action in actions" :key="action.id" class="quick-actions__item">
      <a
        class="quick-actions__link"
        :class="`quick-actions__link--${action.id}`"
        :href="action.href"
        :title="action.title ?? undefined"
        :target="action.external ? '_blank' : undefined"
        :rel="action.external ? 'noopener noreferrer' : undefined"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="ICONS[action.id]" /></svg>
        {{ action.label }}
      </a>
    </li>
  </ul>
</template>
