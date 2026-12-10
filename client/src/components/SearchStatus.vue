<script setup lang="ts">
import type { ApiError } from "../api/client";

defineProps<{
  loading: boolean;
  error: ApiError | null;
  retryInSeconds: number;
}>();
defineEmits<{ retry: [] }>();

const TITLES: Record<ApiError["kind"], string> = {
  problem: "No se ha podido completar la búsqueda",
  "rate-limit": "Demasiadas búsquedas seguidas",
  unreachable: "API no disponible",
  "invalid-response": "Respuesta no válida",
};
</script>

<template>
  <div class="search-status" aria-live="polite">
    <template v-if="loading">
      <p class="search-status__loading">
        Cargando empresas… Una zona nueva puede tardar unos segundos.
      </p>
      <div class="search-status__skeleton" aria-hidden="true">
        <div v-for="card in 3" :key="card" class="skeleton-card">
          <span></span><span></span><span></span><span></span>
        </div>
      </div>
    </template>
    <div
      v-else-if="error"
      class="search-status__error"
      :class="`search-status__error--${error.kind}`"
      role="alert"
    >
      <h2 class="search-status__title">{{ TITLES[error.kind] }}</h2>
      <p class="search-status__detail">{{ error.message }}</p>
      <ul v-if="error.fieldErrors.length" class="search-status__fields">
        <li
          v-for="fieldError in error.fieldErrors"
          :key="`${fieldError.field}:${fieldError.message}`"
        >
          <strong>{{ fieldError.field }}</strong>: {{ fieldError.message }}
        </li>
      </ul>
      <p v-if="retryInSeconds > 0" class="search-status__retry-after">
        Podrás volver a buscar en {{ retryInSeconds }} s.
      </p>
      <button
        v-else
        type="button"
        class="search-status__retry button button--secondary"
        @click="$emit('retry')"
      >
        Reintentar
      </button>
      <p v-if="error.requestId" class="search-status__request-id">
        Referencia: {{ error.requestId }}
      </p>
    </div>
  </div>
</template>
