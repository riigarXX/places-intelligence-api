<script setup lang="ts">
import { computed } from 'vue';
import { useCategories } from '../composables/useCategories';
import { useLeads } from '../composables/useLeads';
import { NATIONAL_MARKER_COLOR, SAVED_MARKER_COLOR } from '../config/tiers';
import { SOCIAL_NETWORKS, type NationalCompany, type SocialNetwork } from '../domain/company';
import { LEAD_STATUS_LABELS } from '../domain/leads';
import { safeWebUrl } from '../domain/links';
import CybersecurityInfo from './CybersecurityInfo.vue';
import QuickActions from './QuickActions.vue';
import SaveLeadButton from './SaveLeadButton.vue';

const props = defineProps<{ company: NationalCompany; attribution: string; selected: boolean }>();
defineEmits<{ select: [] }>();

const { categoryName } = useCategories();
const { byKey } = useLeads();
const lead = computed(() => byKey.value.get(props.company.prospect.key));

const contacts = computed(() => {
  const { phone, email, website } = props.company.business;
  return [
    { id: 'province', label: 'Provincia', value: props.company.province },
    { id: 'phone', label: 'Teléfono', value: phone },
    { id: 'email', label: 'Email', value: email },
    { id: 'website', label: 'Web', value: website },
  ].filter((contact) => contact.value !== null);
});

const socialLinks = computed(() =>
  (Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]).flatMap((id) => {
    const href = safeWebUrl(props.company.socialMedia[id] ?? null);
    return href ? [{ id, label: SOCIAL_NETWORKS[id], href }] : [];
  }),
);
</script>

<template>
  <li
    class="business-card national-card"
    :class="{ 'business-card--selected': selected, 'business-card--saved': lead }"
    :style="{ '--tier-color': NATIONAL_MARKER_COLOR, '--saved-color': SAVED_MARKER_COLOR }"
    :aria-current="selected || undefined"
    @click="$emit('select')"
  >
    <div class="business-card__header national-card__header">
      <span class="national-card__rank"><span class="visually-hidden">Puesto </span>{{ company.rank }}</span>
      <div class="business-card__main">
        <h3 class="business-card__name">
          <!-- Sin manejador propio: el clic sube a la tarjeta. Da acceso por teclado. -->
          <button type="button" class="business-card__select">{{ company.business.name }}</button>
        </h3>
        <p class="business-card__meta">
          <span class="business-card__category">{{ categoryName(company.business.category) }}</span>
          <span v-if="lead" class="business-card__tag business-card__tag--saved">
            Lead: {{ LEAD_STATUS_LABELS[lead.status] }}
          </span>
        </p>
        <p v-if="company.business.address" class="business-card__address">{{ company.business.address }}</p>
      </div>
    </div>
    <dl class="national-card__contacts">
      <div
        v-for="contact in contacts"
        :key="contact.id"
        class="national-card__contact"
        :class="`national-card__contact--${contact.id}`"
      >
        <dt class="national-card__label">{{ contact.label }}</dt>
        <dd class="national-card__value" :title="contact.value ?? undefined">{{ contact.value }}</dd>
      </div>
    </dl>
    <CybersecurityInfo :cybersecurity="company.cybersecurity" />
    <ul v-if="socialLinks.length" class="national-card__social" aria-label="Redes sociales" @click.stop>
      <li v-for="link in socialLinks" :key="link.id">
        <a class="national-card__social-link" :href="link.href" target="_blank" rel="noopener noreferrer">
          {{ link.label }}
        </a>
      </li>
    </ul>
    <div class="business-card__actions" @click.stop>
      <QuickActions :business="company.business" />
      <SaveLeadButton :prospect="company.prospect" :radius="0" :attribution="attribution" />
    </div>
  </li>
</template>
