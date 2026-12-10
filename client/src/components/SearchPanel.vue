<script setup lang="ts">
import { computed } from 'vue';
import { ADDRESS_LENGTH, isValidAddress, type SearchFilters } from '../domain/filters';
import { formatDistance } from '../domain/format';

const filters = defineModel<SearchFilters>({ required: true });

const props = defineProps<{
  loading: boolean;
  retryInSeconds: number;
  locating: boolean;
  locationError: string | null;
  picking: boolean;
  /** Hay un punto de búsqueda dibujado en el mapa. */
  hasPoint: boolean;
}>();

const emit = defineEmits<{ search: []; locate: []; 'toggle-pick': [] }>();

const addressInvalid = computed(() => !isValidAddress(filters.value.address));

function update<K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) {
  filters.value = { ...filters.value, [key]: value };
}

function submit() {
  if (!addressInvalid.value && props.retryInSeconds === 0) emit('search');
}
</script>

<template>
  <form class="search-panel" role="search" @submit.prevent="submit">
    <div class="search-panel__field search-panel__field--address">
      <label class="search-panel__label" for="search-address">Calle, dirección o zona</label>
      <div class="search-panel__address-row">
        <div class="search-panel__input-wrap">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
          <input
            id="search-address"
            class="search-panel__input"
            type="search"
            autocomplete="off"
            placeholder="Ej.: Gran Vía 1, Madrid"
            :maxlength="ADDRESS_LENGTH.max"
            :value="filters.address"
            :aria-invalid="addressInvalid"
            aria-describedby="search-address-hint"
            @input="update('address', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <button
          type="button"
          class="search-panel__locate button button--secondary"
          :disabled="locating"
          :title="locating ? 'Localizando…' : 'Usar mi ubicación'"
          @click="emit('locate')"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="7" />
            <circle cx="12" cy="12" r="2" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
          <span class="visually-hidden">{{ locating ? 'Localizando…' : 'Usar mi ubicación' }}</span>
        </button>
      </div>
      <p
        id="search-address-hint"
        class="search-panel__hint"
        :class="{ 'search-panel__hint--important': addressInvalid || picking }"
      >
        <template v-if="picking">Haz clic en el mapa para buscar alrededor de ese punto.</template>
        <template v-else-if="addressInvalid">Escribe al menos {{ ADDRESS_LENGTH.min }} caracteres.</template>
        <template v-else-if="filters.address.trim()">Se buscará alrededor de esta dirección.</template>
        <template v-else-if="hasPoint">Se buscará alrededor del punto marcado; puedes arrastrarlo.</template>
        <template v-else>Sin dirección, se buscará alrededor del centro del mapa.</template>
      </p>
      <p v-if="locationError" class="search-panel__error" role="alert">{{ locationError }}</p>
    </div>

    <div class="search-panel__field search-panel__field--radius">
      <label class="search-panel__label" for="search-radius">
        Radio <output class="search-panel__radius-value">{{ formatDistance(filters.radius) }}</output>
      </label>
      <input
        id="search-radius"
        class="search-panel__range"
        type="range"
        min="50"
        max="5000"
        step="50"
        :value="filters.radius"
        :style="{ '--fill': `${((filters.radius - 50) / 4950) * 100}%` }"
        @input="update('radius', Number(($event.target as HTMLInputElement).value))"
      />
    </div>

    <button
      type="button"
      class="search-panel__pick button button--secondary"
      :aria-pressed="picking"
      :disabled="retryInSeconds > 0"
      @click="emit('toggle-pick')"
    >
      {{ picking ? 'Cancelar' : 'Elegir en el mapa' }}
    </button>
    <button
      type="submit"
      class="search-panel__submit button button--primary"
      :disabled="addressInvalid || retryInSeconds > 0"
    >
      <template v-if="retryInSeconds > 0">Espera {{ retryInSeconds }} s</template>
      <template v-else-if="loading">Buscando…</template>
      <template v-else>Buscar empresas</template>
    </button>
  </form>
</template>
