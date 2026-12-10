<script setup lang="ts">
defineProps<{ attributions: string[] }>();
</script>

<template>
  <footer class="attribution-footer">
    <p v-for="attribution in attributions" :key="attribution" class="attribution-footer__text">{{ attribution }}</p>
    <p v-if="attributions.length === 0" class="attribution-footer__text">
      La atribución de los datos aparecerá con los resultados.
    </p>
  </footer>
</template>
