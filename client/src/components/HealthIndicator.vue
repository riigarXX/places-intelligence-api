<script setup lang="ts">
import type { HealthStatus } from '../composables/useHealth';

defineProps<{ status: HealthStatus; provider: string | null }>();

const LABELS: Record<HealthStatus, string> = {
  checking: 'Comprobando API…',
  online: 'API conectada',
  offline: 'API sin conexión',
};
</script>

<template>
  <p class="health-indicator" :class="`health-indicator--${status}`" role="status">
    <span class="health-indicator__dot" aria-hidden="true"></span>
    <span class="health-indicator__label">{{ LABELS[status] }}</span>
    <span v-if="provider" class="health-indicator__provider"> · Proveedor: {{ provider }}</span>
  </p>
</template>
