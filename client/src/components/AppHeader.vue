<script setup lang="ts">
import type { HealthStatus } from '../composables/useHealth';
import HealthIndicator from './HealthIndicator.vue';

defineProps<{ status: HealthStatus; provider: string | null }>();
</script>

<template>
  <header class="app-header">
    <div class="app-header__identity">
      <span class="app-header__logo" aria-hidden="true"></span>
      <div class="app-header__brand">
        <h1 class="app-header__title">Prospect <span>Radar</span></h1>
        <p class="app-header__tagline">Encuentra futuros clientes cerca de ti</p>
      </div>
    </div>
    <HealthIndicator :status="status" :provider="provider" />
  </header>
</template>
