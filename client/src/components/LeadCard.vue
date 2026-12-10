<script setup lang="ts">
import { computed } from 'vue';
import { useCategories } from '../composables/useCategories';
import { removeLeadWithConfirmation, useLeads } from '../composables/useLeads';
import { LEAD_STATUS_COLORS } from '../config/tiers';
import { LEAD_STATUS_LABELS, LEAD_STATUSES, MAX_NOTES_LENGTH, type Lead, type LeadStatus } from '../domain/leads';
import { toProspect } from '../domain/prospect';
import QuickActions from './QuickActions.vue';
import ScoreBadge from './ScoreBadge.vue';

const props = defineProps<{ lead: Lead; selected: boolean }>();
defineEmits<{ select: [] }>();

const { setStatus, setNotes } = useLeads();
const { categoryName } = useCategories();
const prospect = computed(() => toProspect(props.lead.business, props.lead.radius));
</script>

<template>
  <li
    class="lead-card"
    :class="[`lead-card--${lead.status}`, { 'lead-card--selected': selected }]"
    :style="{ '--status-color': LEAD_STATUS_COLORS[lead.status] }"
    :aria-current="selected || undefined"
  >
    <div class="lead-card__header">
      <div class="lead-card__main">
        <h3 class="lead-card__name">
          <button type="button" class="lead-card__select" title="Ver en el mapa" @click="$emit('select')">
            {{ lead.business.name }}
          </button>
        </h3>
        <p class="lead-card__meta">
          <span class="lead-card__category">{{ categoryName(lead.business.category) }}</span>
          <span class="lead-card__saved-at">Guardado el {{ new Date(lead.savedAt).toLocaleDateString('es-ES') }}</span>
        </p>
        <p v-if="lead.business.address" class="lead-card__address">{{ lead.business.address }}</p>
      </div>
      <ScoreBadge :score="prospect.score" />
    </div>

    <label class="lead-card__field lead-card__field--status">
      <span class="lead-card__label">Estado</span>
      <select
        class="lead-card__status"
        :value="lead.status"
        @change="setStatus(lead.key, ($event.target as HTMLSelectElement).value as LeadStatus)"
      >
        <option v-for="status in LEAD_STATUSES" :key="status" :value="status">{{ LEAD_STATUS_LABELS[status] }}</option>
      </select>
    </label>
    <label class="lead-card__field lead-card__field--notes">
      <span class="lead-card__label">Notas</span>
      <textarea
        class="lead-card__notes"
        rows="2"
        :maxlength="MAX_NOTES_LENGTH"
        :value="lead.notes"
        placeholder="Persona de contacto, próxima llamada…"
        @input="setNotes(lead.key, ($event.target as HTMLTextAreaElement).value)"
      ></textarea>
    </label>

    <div class="lead-card__actions">
      <QuickActions :business="lead.business" />
      <button type="button" class="lead-card__remove button button--danger" @click="removeLeadWithConfirmation(lead.key)">
        Quitar
      </button>
    </div>
  </li>
</template>
