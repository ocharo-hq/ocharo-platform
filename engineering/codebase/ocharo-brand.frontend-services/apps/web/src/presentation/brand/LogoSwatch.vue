<script setup lang="ts">
/** A logo on paper, ink and checkered surfaces, fixed artwork tones, so contrast problems show before publishing. */
defineOptions({ name: 'LogoSwatch' });
const props = defineProps<{ src: string; alt: string }>();
</script>

<template>
  <div class="grid grid-cols-3 gap-2">
    <div class="flex aspect-[4/3] items-center justify-center rounded-lg border border-border bg-artwork-paper p-3">
      <img
        :src="props.src"
        :alt="`${props.alt} — on light background`"
        class="max-h-full max-w-full object-contain"
        loading="lazy"
      />
    </div>
    <div class="flex aspect-[4/3] items-center justify-center rounded-lg bg-artwork-ink p-3">
      <img
        :src="props.src"
        :alt="`${props.alt} — on dark background`"
        class="max-h-full max-w-full object-contain"
        loading="lazy"
      />
    </div>
    <div class="artwork-check flex aspect-[4/3] items-center justify-center rounded-lg p-3">
      <img
        :src="props.src"
        :alt="`${props.alt} — transparency`"
        class="max-h-full max-w-full object-contain"
        loading="lazy"
      />
    </div>
  </div>
</template>
