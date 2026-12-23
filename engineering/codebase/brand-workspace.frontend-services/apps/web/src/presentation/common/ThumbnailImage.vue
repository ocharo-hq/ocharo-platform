<script setup lang="ts">
import { ref, watch } from 'vue';

import type { StoredImage } from '@/domain/common/StoredImages';

/** Shows a stored image small; the original stands in where no thumbnail answers, then `failed` is said. */
defineOptions({ name: 'ThumbnailImage' });
const props = defineProps<{ image: StoredImage; alt: string }>();
const emit = defineEmits<{ failed: [] }>();
const isOriginal = ref(false);
watch(
  () => props.image.thumbnail,
  () => (isOriginal.value = false),
);
function fail(): void {
  if (isOriginal.value) emit('failed');
  else isOriginal.value = true;
}
</script>

<template>
  <img :src="isOriginal ? image.original : image.thumbnail" :alt="alt" loading="lazy" decoding="async" @error="fail" />
</template>
