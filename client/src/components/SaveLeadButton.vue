<script setup lang="ts">
import { computed } from 'vue';
import { removeLeadWithConfirmation, useLeads } from '../composables/useLeads';
import type { Prospect } from '../domain/prospect';

const props = defineProps<{ prospect: Prospect; radius: number; attribution: string }>();

const leads = useLeads();
const saved = computed(() => leads.byKey.value.has(props.prospect.key));

function toggle() {
  if (saved.value) removeLeadWithConfirmation(props.prospect.key);
  else leads.save(props.prospect, props.radius, props.attribution);
}
</script>

<template>
  <button
    type="button"
    class="save-lead button"
    :class="saved ? 'save-lead--saved button--secondary' : 'button--primary'"
    @click="toggle"
  >
    {{ saved ? 'Quitar lead' : 'Guardar lead' }}
  </button>
</template>
