<script setup lang="ts">
import { SECURITY_PROVIDER_TYPES, SECURITY_STATUS_LABELS, type Cybersecurity } from '../domain/company';

defineProps<{ cybersecurity: Cybersecurity }>();
</script>

<template>
  <div class="national-card__contacts cybersecurity">
    <p class="national-card__label">Ciberseguridad</p>
    <ul
      v-if="cybersecurity.status === 'detected'"
      class="cybersecurity__providers"
      aria-label="Proveedores de ciberseguridad detectados"
    >
      <li
        v-for="provider in cybersecurity.providers"
        :key="`${provider.type}-${provider.name}`"
        class="national-card__value"
        :title="provider.evidence || undefined"
      >
        {{ provider.name }} · {{ SECURITY_PROVIDER_TYPES[provider.type] }}
      </li>
    </ul>
    <p v-else class="national-card__value">{{ SECURITY_STATUS_LABELS[cybersecurity.status] }}</p>
  </div>
</template>
