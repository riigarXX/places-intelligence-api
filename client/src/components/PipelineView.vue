<script setup lang="ts">
import { computed, watch, type ComponentPublicInstance } from 'vue';
import { useCategories } from '../composables/useCategories';
import { useLeads } from '../composables/useLeads';
import { useScrollToSelected } from '../composables/useScrollToSelected';
import { LEAD_STATUS_COLORS } from '../config/tiers';
import { leadsToCsv } from '../domain/csv';
import { LEAD_STATUS_LABELS, LEAD_STATUSES, type LeadStatus } from '../domain/leads';
import type { Selection } from '../domain/selection';
import { downloadCsv } from '../utils/download';
import LeadCard from './LeadCard.vue';

const statusFilter = defineModel<LeadStatus | 'all'>('statusFilter', { required: true });
const props = defineProps<{ selection: Selection | null }>();
defineEmits<{ select: [key: string] }>();

const { leads, counts, byKey } = useLeads();
const { categoryName } = useCategories();

// Un lead elegido en el mapa debe verse aunque el filtro lo ocultara. Va antes del desplazamiento.
watch(
  () => props.selection,
  (selection) => {
    if (selection?.source !== 'map') return;
    const lead = byKey.value.get(selection.key);
    if (lead && statusFilter.value !== 'all' && lead.status !== statusFilter.value) statusFilter.value = 'all';
  },
);

const { register } = useScrollToSelected(() => props.selection);

const visibleLeads = computed(() =>
  statusFilter.value === 'all' ? leads.value : leads.value.filter((lead) => lead.status === statusFilter.value),
);

function exportLeads() {
  downloadCsv('leads', leadsToCsv(leads.value, categoryName));
}
</script>

<template>
  <section class="pipeline-view" aria-label="Pipeline de leads">
    <ul class="pipeline-counts">
      <li class="pipeline-counts__item">
        <button
          type="button"
          class="pipeline-counts__button pipeline-counts__button--all"
          :class="{ 'pipeline-counts__button--active': statusFilter === 'all' }"
          :aria-pressed="statusFilter === 'all'"
          @click="statusFilter = 'all'"
        >
          <span class="pipeline-counts__label">Todos</span>
          <span class="pipeline-counts__value"> {{ leads.length }}</span>
        </button>
      </li>
      <li v-for="status in LEAD_STATUSES" :key="status" class="pipeline-counts__item">
        <button
          type="button"
          class="pipeline-counts__button"
          :class="[`pipeline-counts__button--${status}`, { 'pipeline-counts__button--active': statusFilter === status }]"
          :style="{ '--status-color': LEAD_STATUS_COLORS[status] }"
          :aria-pressed="statusFilter === status"
          @click="statusFilter = status"
        >
          <span class="pipeline-counts__label">{{ LEAD_STATUS_LABELS[status] }}</span>
          <span class="pipeline-counts__value"> {{ counts[status] }}</span>
        </button>
      </li>
    </ul>

    <button
      type="button"
      class="pipeline-view__export button button--secondary"
      :disabled="leads.length === 0"
      @click="exportLeads"
    >
      Exportar todos los leads (CSV)
    </button>

    <p v-if="leads.length === 0" class="pipeline-view__empty">
      Todavía no tienes leads. Guarda negocios desde la lista de empresas para hacerles seguimiento.
    </p>
    <p v-else-if="visibleLeads.length === 0" class="pipeline-view__empty">No hay leads en este estado.</p>
    <ul v-else class="pipeline-list">
      <LeadCard
        v-for="lead in visibleLeads"
        :key="lead.key"
        :ref="(instance) => register(lead.key, instance as ComponentPublicInstance | null)"
        :lead="lead"
        :selected="selection?.key === lead.key"
        @select="$emit('select', lead.key)"
      />
    </ul>
  </section>
</template>
