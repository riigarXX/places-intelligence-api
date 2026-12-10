<script setup lang="ts">
import { TIERS } from '../config/tiers';
import type { OpportunityScore } from '../domain/score';

defineProps<{ score: OpportunityScore }>();
</script>

<template>
  <span
    class="score-badge"
    :class="`score-badge--${score.tier}`"
    :style="{ '--tier-color': TIERS[score.tier].color, '--score': score.value }"
    :title="`Oportunidad ${TIERS[score.tier].label.toLowerCase()}: ${score.value} de 100`"
  >
    <span class="score-badge__value">{{ score.value }}</span>
    <span class="score-badge__label"> {{ TIERS[score.tier].label }}</span>
  </span>
</template>
