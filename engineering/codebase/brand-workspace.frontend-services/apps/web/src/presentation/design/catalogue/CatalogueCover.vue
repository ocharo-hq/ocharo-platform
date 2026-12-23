<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import { readableForeground } from '@wod-sdk-beta/fe/foundation/themes';

import type { DesignSummary } from '@/domain/common/models/EditorModels';
import { commerceImage } from '@/domain/common/StoredImages';
import ThumbnailImage from '@/presentation/common/ThumbnailImage.vue';

/** A gallery card's cover: the brand photo of the catalogue's first page on its background, else its letters. */
defineOptions({ name: 'CatalogueCover' });
const props = defineProps<{ design: DesignSummary }>();
const photo = computed(() => {
  const { cover, organizationId } = props.design;
  return cover?.brandId && cover.imageSha256 ? commerceImage(organizationId, cover.brandId, cover.imageSha256) : null;
});
/** The page's own background, with letters that read on it; a card without one keeps the theme's. */
const paper = computed(() => {
  const backgroundColor = props.design.cover?.background;
  const color = readableForeground(backgroundColor);
  return backgroundColor && color ? { backgroundColor, color } : undefined;
});
const isPhotoMissing = ref(false);
watch(
  () => photo.value?.original,
  () => (isPhotoMissing.value = false),
);
</script>

<template>
  <div class="catalogue-cover" :style="paper" aria-hidden="true">
    <ThumbnailImage
      v-if="photo && !isPhotoMissing"
      class="cover-photo"
      :image="photo"
      alt=""
      @failed="isPhotoMissing = true"
    />
    <div v-else class="cover-letters">
      <span>Ocharo</span><strong>{{ design.title }}</strong
      ><small>{{ design.locale?.toUpperCase() ?? 'PDF' }}</small>
    </div>
  </div>
</template>

<style scoped>
.catalogue-cover {
  height: 270px;
  background: var(--color-muted, #e9e4d8);
  color: var(--color-foreground, #34342c);
  overflow: hidden;
}
.cover-photo {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.cover-letters {
  height: 100%;
  box-sizing: border-box;
  padding: 30px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 24px;
}
.cover-letters > span {
  font:
    24px Georgia,
    serif;
}
.cover-letters > strong {
  font:
    32px/1.1 Georgia,
    serif;
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}
.cover-letters > small {
  font-size: 12px;
}
</style>
