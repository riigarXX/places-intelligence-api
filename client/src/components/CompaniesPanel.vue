<script setup lang="ts">
import { computed, type ComponentPublicInstance } from 'vue';
import type { ApiError } from '../api/client';
import { useCategories } from '../composables/useCategories';
import type { CompaniesResult } from '../composables/useCompanies';
import { useScrollToSelected } from '../composables/useScrollToSelected';
import type { NationalCompany } from '../domain/company';
import { companiesToCsv } from '../domain/csv';
import type { Selection } from '../domain/selection';
import { describeZone, type Zone } from '../domain/zone';
import { downloadCsv } from '../utils/download';
import NationalCard from './NationalCard.vue';
import SearchStatus from './SearchStatus.vue';

const category = defineModel<string>('category', { required: true });
const textFilter = defineModel<string>('textFilter', { required: true });

const props = defineProps<{
  result: CompaniesResult | null;
  /** Empresas ya filtradas por texto. */
  companies: NationalCompany[];
  /** Zona pedida, que puede no haber llegado todavía. */
  zone: Zone;
  loading: boolean;
  error: ApiError | null;
  retryInSeconds: number;
  selection: Selection | null;
}>();

defineEmits<{ select: [key: string]; retry: []; 'show-spain': [] }>();

const { categories, categoryName } = useCategories();
const { register } = useScrollToSelected(() => props.selection);

const shownZone = computed(
  () => props.result && describeZone(props.result.request.zone, props.result.meta.location?.address),
);

const emptyMessage = computed(() => {
  switch (props.result?.request.zone.kind) {
    case 'viewport':
      return 'No hay empresas en la zona visible. Aleja el mapa o muévelo a otro sitio.';
    case 'point':
      return 'No hay empresas en este radio. Amplíalo o busca en otro sitio.';
    default:
      return 'No hay empresas en esta categoría. Prueba con otra.';
  }
});

function exportCompanies() {
  if (!props.result) return;
  downloadCsv('empresas', companiesToCsv(props.companies, categoryName, props.result.meta.attribution));
}
</script>

<template>
  <section class="results-panel national-panel" aria-label="Empresas">
    <div class="national-panel__scope">
      <label class="results-toolbar__field national-panel__category">
        <span class="results-toolbar__label visually-hidden">Categoría</span>
        <select v-model="category" class="results-toolbar__select">
          <option value="">Todas las categorías</option>
          <option v-for="option in categories" :key="option.id" :value="option.id">{{ option.name }}</option>
        </select>
      </label>
      <button
        v-if="zone.kind !== 'spain'"
        type="button"
        class="national-panel__spain button button--secondary"
        @click="$emit('show-spain')"
      >
        Toda España
      </button>
    </div>

    <div v-if="error?.code === 'NATIONAL_DATA_UNAVAILABLE'" class="search-status__error" role="alert">
      <h2 class="search-status__title">Datos nacionales no disponibles</h2>
      <p class="search-status__detail">
        Ejecuta en la carpeta de la API
        <code class="national-panel__command">npm run data:download -- espana</code>
        y reinicia el servidor.
      </p>
      <button type="button" class="search-status__retry button button--secondary" @click="$emit('retry')">
        Reintentar
      </button>
    </div>

    <!-- El esqueleto solo en la primera carga: después se mantienen los datos anteriores. -->
    <SearchStatus
      v-else
      :loading="loading && !result"
      :error="error"
      :retry-in-seconds="retryInSeconds"
      @retry="$emit('retry')"
    />

    <template v-if="result">
      <p class="results-panel__location national-panel__count" aria-live="polite">
        {{ result.meta.returned.toLocaleString('es-ES') }} de {{ result.meta.total.toLocaleString('es-ES') }} empresas
        {{ shownZone }}
        <template v-if="textFilter.trim()">· {{ companies.length }} con el filtro</template>
        <span v-if="loading" class="national-panel__updating" role="status">Actualizando…</span>
      </p>

      <p v-if="result.companies.length === 0" class="results-panel__empty">{{ emptyMessage }}</p>

      <template v-else>
        <div class="results-toolbar national-panel__toolbar">
          <label class="results-toolbar__field results-toolbar__field--filter">
            <span class="results-toolbar__label visually-hidden">Filtrar empresas</span>
            <input v-model="textFilter" class="results-toolbar__input" type="search" placeholder="Nombre, provincia, proveedor…" />
          </label>
          <button
            type="button"
            class="results-toolbar__export button button--secondary"
            :disabled="companies.length === 0"
            @click="exportCompanies"
          >
            Exportar CSV
          </button>
        </div>

        <p v-if="companies.length === 0" class="results-panel__empty">Ninguna empresa coincide con el filtro.</p>
        <ul v-else class="results-list">
          <NationalCard
            v-for="company in companies"
            :key="company.prospect.key"
            :ref="(instance) => register(company.prospect.key, instance as ComponentPublicInstance | null)"
            :company="company"
            :attribution="result.meta.attribution"
            :selected="selection?.key === company.prospect.key"
            @select="$emit('select', company.prospect.key)"
          />
        </ul>
      </template>
    </template>
  </section>
</template>
