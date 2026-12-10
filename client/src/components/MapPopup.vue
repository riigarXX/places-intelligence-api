<script setup lang="ts">
import { useCategories } from '../composables/useCategories';
import type { NationalCompany } from '../domain/company';
import { formatDistance } from '../domain/format';
import type { Prospect } from '../domain/prospect';
import CybersecurityInfo from './CybersecurityInfo.vue';
import QuickActions from './QuickActions.vue';
import SaveLeadButton from './SaveLeadButton.vue';
import ScoreBadge from './ScoreBadge.vue';

/** Con `company` (vista «Empresas») se muestran provincia y ciberseguridad en lugar de la oportunidad. */
defineProps<{ prospect: Prospect; radius: number; attribution: string; company?: NationalCompany }>();

const { categoryName } = useCategories();
</script>

<template>
  <article class="map-popup" :class="{ 'map-popup--national': company }">
    <h3 class="map-popup__name">{{ prospect.business.name }}</h3>
    <p class="map-popup__meta">
      <span class="map-popup__category">{{ categoryName(prospect.business.category) }}</span>
      <template v-if="prospect.business.distanceMeters !== null">
        ·
        <span class="map-popup__distance">{{ formatDistance(prospect.business.distanceMeters) }}</span>
      </template>
    </p>
    <ScoreBadge v-if="!company" :score="prospect.score" />
    <p v-if="prospect.business.address" class="map-popup__address">{{ prospect.business.address }}</p>
    <p v-if="company?.province" class="map-popup__province">Provincia: {{ company.province }}</p>
    <CybersecurityInfo v-if="company" :cybersecurity="company.cybersecurity" />
    <QuickActions :business="prospect.business" />
    <SaveLeadButton :prospect="prospect" :radius="radius" :attribution="attribution" />
  </article>
</template>
