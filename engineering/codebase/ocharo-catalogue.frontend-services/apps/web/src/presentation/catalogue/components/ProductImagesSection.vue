<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';
import { ArrowDown, ArrowUp, ImagePlus, Trash2, Upload } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { CheckboxField, Field, TextAreaInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useCatalogueStore } from '../../../application/catalogue';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import { CatalogueLimits } from '../../../domain/catalogue/CatalogueLimits';
import type { MediaRole, MediaView, ProductInput, ProductStatus } from '../../../domain/catalogue/CatalogueModels';
import { roleLabels } from '../../../domain/catalogue/CatalogueRules';
import { MediaGroup, mediaGroupOf } from '../../../domain/catalogue/MediaGroups';
import CatalogueSelect from '../../common/CatalogueSelect.vue';

type ImageEntry = NonNullable<ProductInput['media']>[number];

interface ProductImagesSectionProps {
  /** The product's images in their order; the first is the primary one. */
  readonly media: readonly ImageEntry[];
  /** The stored files behind the images, removed ones included. */
  readonly views: readonly MediaView[];
  readonly status: ProductStatus;
  /** Whether the product is saved, so it can take files. */
  readonly canUpload: boolean;
  readonly uploading: boolean;
}

/** Renders the product's images: upload, order, role, group, alt text and which are shown. */
defineOptions({ name: 'ProductImagesSection' });
const props = defineProps<ProductImagesSectionProps>();
const emit = defineEmits<{
  update: [media: ImageEntry[]];
  upload: [files: File[], role: MediaRole];
}>();
const roles = Object.keys(roleLabels) as MediaRole[];
const mediaNames: Record<MediaRole, string> = {
  cutout: 'Cutout',
  model: 'Model photo',
  reference: 'Reference',
  photo: 'Product photo',
  detail: 'Detail photo',
  fabric: 'Fabric',
};
const groupNames: Record<MediaGroup, string> = {
  [MediaGroup.Product]: 'Product images',
  [MediaGroup.Model]: 'Model images',
  [MediaGroup.Detail]: 'Detail images',
  [MediaGroup.Fabric]: 'Fabric',
};
const { t } = useUiLocale();
const store = useCatalogueStore();
const fileInput = useTemplateRef<HTMLInputElement>('fileInput');
const uploadRole = ref<MediaRole>('cutout');
const roleOptions = computed(() => roles.map((value) => ({ value, label: t(mediaNames[value]) })));
const groupOptions = computed(() => Object.values(MediaGroup).map((value) => ({ value, label: t(groupNames[value]) })));
const viewById = computed(() => new Map(props.views.map((view) => [view.media.id, view])));
const detached = computed(() => props.views.filter((view) => !props.media.some((x) => x.id === view.media.id)));
const free = computed(() => Math.max(0, CatalogueLimits.Images - props.media.length));
const activeImages = computed(() => props.media.filter((media) => media.isActive !== false).length);

function write(index: number, fields: Partial<ImageEntry>) {
  emit(
    'update',
    props.media.map((item, at) => (at === index ? { ...item, ...fields } : item)),
  );
}
/** Removes an image or turns it on or off; an active product keeps at least one active image. */
function change(index: number, remove = false) {
  const item = props.media[index];
  if (!item) return;
  if (item.isActive !== false && activeImages.value <= 1 && props.status === 'active') {
    store.fail(t('An active product needs at least one active image.'));
    return;
  }
  if (remove)
    emit(
      'update',
      props.media.filter((_, at) => at !== index),
    );
  else write(index, { isActive: item.isActive === false });
}
function move(index: number, delta: number) {
  const list = [...props.media];
  const target = index + delta;
  if (target < 0 || target >= list.length) return;
  const [item] = list.splice(index, 1);
  if (item) list.splice(target, 0, item);
  emit('update', list);
}
function reattach({ media }: MediaView) {
  if (!free.value) return;
  emit('update', [
    ...props.media,
    { id: media.id, role: media.role, alt: media.alt, isActive: media.isActive ?? true, group: media.group },
  ]);
}
function pick(event: Event) {
  const input = event.target as HTMLInputElement;
  // The list is copied first: clearing the input, so the same file can be picked again, empties it.
  const files = Array.from(input.files ?? []);
  input.value = '';
  const left = files.slice(free.value).map((file) => file.name);
  if (left.length)
    store.fail(
      t('A product holds up to {count} images. Not added: {files}.', {
        count: CatalogueLimits.Images,
        files: left.join(', '),
      }),
    );
  if (files.length > left.length) emit('upload', files.slice(0, free.value), uploadRole.value);
}
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-labelledby': 'images-heading' }" radius="2xl" padding="xl">
    <div class="flex items-center justify-between gap-3">
      <h2 id="images-heading" class="font-editorial text-2xl">{{ t('Images') }}</h2>
      <div class="flex items-center gap-2">
        <CatalogueSelect
          :model-value="uploadRole"
          :label="t('Image type')"
          width="8rem"
          :options="roleOptions"
          @update:model-value="uploadRole = $event as MediaRole"
        />
        <Button
          variant="outline"
          tone="neutral"
          :is-disabled="!props.canUpload || !free"
          :is-loading="props.uploading"
          @click="fileInput?.click()"
        >
          <template #leading><Icon :icon="props.uploading ? Upload : ImagePlus" :size="15" /></template>
          {{ props.uploading ? t('Uploading…') : t('Add') }}
        </Button>
        <input
          ref="fileInput"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          class="hidden"
          @change="pick"
        />
      </div>
    </div>
    <p v-if="!props.canUpload" class="mt-3 text-sm text-muted-foreground">
      {{ t('Save the product before adding images.') }}
    </p>
    <p v-if="!free" role="status" class="mt-3 text-sm text-muted-foreground">
      {{ t('A product holds up to {count} images.', { count: CatalogueLimits.Images }) }}
    </p>
    <ul class="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-4">
      <li
        v-for="(item, index) in props.media"
        :key="item.id"
        class="min-w-0 rounded-xl border border-border bg-background p-3"
      >
        <div
          class="flex aspect-[3/4] items-center justify-center rounded-lg bg-[radial-gradient(circle_at_50%_35%,#fffdf8,#ece7dc)]"
        >
          <img
            v-if="viewById.get(item.id)"
            :src="viewById.get(item.id)!.previewUrl ?? viewById.get(item.id)!.url"
            :alt="item.alt ?? item.role"
            class="h-full w-full object-contain p-2"
            loading="lazy"
          />
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-1">
          <CatalogueSelect
            :model-value="item.role"
            :label="t('Image type')"
            :options="roleOptions"
            class="min-w-0 flex-1"
            @update:model-value="write(index, { role: $event as MediaRole })"
          />
          <Button
            variant="ghost"
            tone="neutral"
            shape="square"
            size="sm"
            :aria-label="t('Move earlier')"
            :is-disabled="index === 0"
            @click="move(index, -1)"
          >
            <Icon :icon="ArrowUp" :size="13" />
          </Button>
          <Button
            variant="ghost"
            tone="neutral"
            shape="square"
            size="sm"
            :aria-label="t('Move later')"
            :is-disabled="index === props.media.length - 1"
            @click="move(index, 1)"
          >
            <Icon :icon="ArrowDown" :size="13" />
          </Button>
          <Button
            variant="ghost"
            tone="danger"
            shape="square"
            size="sm"
            :aria-label="t('Remove image')"
            @click="change(index, true)"
          >
            <Icon :icon="Trash2" :size="13" />
          </Button>
        </div>
        <CheckboxField
          :model-value="item.isActive !== false"
          size="sm"
          :is-disabled="item.isActive !== false && activeImages <= 1 && props.status === 'active'"
          :label="t('Active image')"
          wrapper-class-name="mt-2 text-xs"
          @update:model-value="change(index)"
        />
        <CatalogueSelect
          :model-value="mediaGroupOf(item)"
          :options="groupOptions"
          :label="t('Image group')"
          class="mt-2"
          @update:model-value="write(index, { group: $event })"
        />
        <Field :label="t('Alt text')" class="mt-3">
          <TextAreaInput
            :rows="2"
            :model-value="item.alt ?? ''"
            :maxlength="CatalogueLimits.AltLength"
            class="resize-y"
            :placeholder="t('Describe the product and view shown')"
            @update:model-value="write(index, { alt: $event })"
          />
        </Field>
        <p
          v-if="index === 0"
          class="mt-1 text-[10px] font-semibold uppercase tracking-wider text-primary-soft-foreground"
        >
          {{ t('Primary image') }}
        </p>
      </li>
    </ul>
    <div
      v-if="detached.length"
      class="mt-4 rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground"
    >
      <p>{{ t('Removed images leave the product list when saved; their files remain stored.') }}</p>
      <div class="mt-2 flex flex-wrap gap-2">
        <Button
          v-for="view in detached"
          :key="view.media.id"
          variant="soft"
          tone="neutral"
          size="xs"
          class="rounded-full"
          :is-disabled="!free"
          @click="reattach(view)"
        >
          ↺ {{ view.media.fileName }}
        </Button>
      </div>
    </div>
  </Card>
</template>
