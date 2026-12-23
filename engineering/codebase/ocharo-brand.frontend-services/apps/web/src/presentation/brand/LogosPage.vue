<script setup lang="ts">
import { ref } from 'vue';
import { Check, Upload } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill, Card } from '@wod-sdk-beta/fe/presentation/display';
import { TextInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useBrand } from '../../application/brand';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { usePageOwner } from '../../application/common/UsePageOwner';
import { slotLabels, slots } from '../../domain/brand/BrandModels';
import { formatWhen } from '../../domain/brand/BrandDates';
import { imageLimitWords } from '../../domain/brand/ImageLimits';
import LogoSwatch from './LogoSwatch.vue';

/** Every logo slot: its current (draft) file, all uploaded versions, and uploads with a note. */
defineOptions({ name: 'LogosPage' });
const brand = useBrand();
const { canApprove, canEdit, lacksApproval } = useIdentitySession();
const isStillOwned = usePageOwner();
const notes = ref<Record<string, string>>({});
const inputs = ref<Record<string, HTMLInputElement | null>>({});
async function onFile(slot: string, event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  // A file chooser answered after the page closed or changed hands uploads nothing.
  if (!file || !isStillOwned()) return;
  const version = await brand.upload(slot, file, notes.value[slot]?.trim() || null);
  if (version) notes.value[slot] = '';
  const input = inputs.value[slot];
  if (input) input.value = '';
}
function size(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}
</script>

<template>
  <section class="space-y-6">
    <div>
      <h1 class="sr-only">Logos</h1>
      <p class="max-w-3xl text-sm text-muted-foreground">
        Upload a new file for each slot and press “Make current”. The change stays in the draft; when “Publish” is
        pressed on the Overview page, every app gets the new logo. PNG, JPEG and WebP only, {{ imageLimitWords }}.
      </p>
      <p v-if="lacksApproval" class="mt-2 text-sm text-muted-foreground">Approving a logo needs approval access.</p>
    </div>
    <Card
      v-for="slot in slots"
      :key="slot"
      v-bind="{ role: 'region', 'aria-labelledby': `slot-${slot}` }"
      radius="2xl"
      padding="xl"
    >
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 :id="`slot-${slot}`" class="font-editorial text-2xl">{{ slotLabels[slot]!.label }}</h2>
          <p class="text-sm text-muted-foreground">
            {{ slotLabels[slot]!.hint }} · <code class="text-xs">{{ brand.urls.logo(slot) }}</code>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <TextInput
            :model-value="notes[slot] ?? ''"
            class="w-56"
            placeholder="Note (optional)"
            :aria-label="`${slotLabels[slot]!.label} note`"
            @update:model-value="notes[slot] = $event"
          />
          <Button
            variant="outline"
            tone="neutral"
            :is-disabled="!canEdit || brand.busy.value"
            @click="inputs[slot]?.click()"
          >
            <template #leading><Icon :icon="Upload" :size="14" /></template>
            Upload
          </Button>
          <input
            :ref="(el) => (inputs[slot] = el as HTMLInputElement | null)"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            class="hidden"
            @change="onFile(slot, $event)"
          />
        </div>
      </div>
      <div v-if="brand.currentVersion(slot)" class="mt-4">
        <LogoSwatch
          :src="brand.urls.media(brand.currentVersion(slot)!.sha256, brand.currentVersion(slot)!.hasPreview)"
          :alt="slotLabels[slot]!.label"
        />
      </div>
      <p
        v-else-if="brand.draft.value"
        class="mt-4 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground"
      >
        No file is chosen for this slot{{
          slot === 'on-light' || slot === 'social'
            ? ' — the master logo is used'
            : slot === 'favicon'
              ? ' — the profile picture or the on-light logo is used'
              : ''
        }}.
      </p>
      <ul v-if="brand.versionsFor(slot).length" class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <li
          v-for="v in brand.versionsFor(slot)"
          :key="v.id"
          :class="[
            'flex min-w-0 gap-3 rounded-xl border p-3',
            brand.draft.value?.draft.currentLogos[slot] === v.id
              ? 'border-primary bg-primary-soft/30'
              : 'border-border',
          ]"
        >
          <img
            :src="brand.urls.media(v.sha256, v.hasPreview)"
            alt=""
            class="h-16 w-20 shrink-0 rounded bg-artwork-paper object-contain p-1"
            loading="lazy"
          />
          <div class="min-w-0 flex-1 text-xs">
            <p class="truncate font-semibold">{{ v.fileName }}</p>
            <p class="text-muted-foreground">{{ v.width }}×{{ v.height }} · {{ size(v.byteLength) }}</p>
            <p v-if="v.note" class="mt-1 line-clamp-2 text-muted-foreground">{{ v.note }}</p>
            <p v-if="v.status === 'approved' && v.approvedBy?.name" class="mt-1 text-muted-foreground">
              Approved by {{ v.approvedBy.name }} · {{ formatWhen(v.approvedAt) }}
            </p>
            <div class="mt-2 flex flex-wrap items-center gap-1">
              <InertPill :variant="v.status === 'approved' ? 'success' : 'neutral'" size="sm">
                {{ v.status === 'approved' ? 'approved' : 'draft' }}
              </InertPill>
              <Button
                v-if="brand.draft.value?.draft.currentLogos[slot] !== v.id"
                tone="primary"
                size="xs"
                :is-disabled="!canEdit || brand.busy.value"
                @click="brand.setCurrent(slot, v.id)"
              >
                Make current
              </Button>
              <InertPill v-else variant="brand" size="sm" class="ps-[5.5px]">
                <template #leading><Icon :icon="Check" :size="11" /></template>
                current
              </InertPill>
              <Button
                tone="neutral"
                size="xs"
                :is-disabled="!(v.status === 'approved' ? canEdit : canApprove) || brand.busy.value"
                @click="brand.setStatus(v.id, v.status === 'approved' ? 'draft' : 'approved')"
              >
                {{ v.status === 'approved' ? 'Remove approval' : 'Approve' }}
              </Button>
            </div>
          </div>
        </li>
      </ul>
    </Card>
  </section>
</template>
