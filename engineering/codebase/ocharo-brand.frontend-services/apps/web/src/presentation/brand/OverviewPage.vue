<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { Send } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill, Card } from '@wod-sdk-beta/fe/presentation/display';
import { TextInput } from '@wod-sdk-beta/fe/presentation/forms';
import { ConfirmPopover } from '@wod-sdk-beta/fe/presentation/overlays';
import { useBrand, useOlderRows } from '../../application/brand';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { slotLabels, slots } from '../../domain/brand/BrandModels';
import { formatWhen } from '../../domain/brand/BrandDates';
import LogoSwatch from './LogoSwatch.vue';

/** Where the brand stands: the published kit apps read, what is waiting to publish, and which apps follow along. */
defineOptions({ name: 'OverviewPage' });
const brand = useBrand();
const { canApprove, lacksApproval } = useIdentitySession();
const note = ref('');
const releases = useOlderRows(
  () => brand.releases.value,
  (release) => release.version,
  brand.olderReleases,
);
const history = useOlderRows(
  () => brand.history.value,
  (saved) => saved.revision,
  brand.olderHistory,
);
/** Nothing to publish, no right to, or a command or read is running. */
const publishBlocked = computed(
  () =>
    !canApprove.value ||
    brand.busy.value ||
    !brand.draft.value ||
    (brand.draft.value.latestRelease !== undefined && brand.pending.value.length === 0),
);
function when(value: string) {
  return formatWhen(value);
}
async function publish() {
  if (await brand.publish(note.value.trim() || null)) note.value = '';
}
/** A slot's stable address stamped with what it serves now, so a cached file never outlives a release or an event. */
function liveLogo(slot: string): string {
  const { release, appearance, logos } = brand.kit.value!;
  const query = new URLSearchParams({ preview: 'true', release: String(release), file: logos[slot]!.sha256 });
  if (appearance) query.set('event', appearance.id);
  return `${brand.urls.logo(slot)}?${query}`;
}
</script>

<template>
  <section class="space-y-6">
    <div>
      <h1 class="sr-only">Brand hub</h1>
      <p class="max-w-3xl text-sm text-muted-foreground">
        The logo, colors and links change here once. When you publish, Catalogue, Marketing, Blog and the other apps get
        the new brand through stable addresses. Printed and exported copies do not change.
      </p>
    </div>

    <Card v-bind="{ role: 'region', 'aria-labelledby': 'pending-heading' }" radius="2xl" padding="xl">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="pending-heading" class="font-editorial text-2xl">Changes ready to publish</h2>
          <p class="mt-1 text-sm text-muted-foreground">
            Current release:
            {{
              brand.kit.value
                ? `${brand.kit.value.release} · ${when(brand.kit.value.publishedAt)}`
                : brand.draft.value
                  ? 'none yet'
                  : '—'
            }}
          </p>
          <p v-if="brand.draft.value" class="text-sm text-muted-foreground">
            Draft saved {{ when(brand.draft.value.updatedAt)
            }}<template v-if="brand.draft.value.updatedBy?.name"> by {{ brand.draft.value.updatedBy.name }}</template>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <TextInput v-model="note" class="w-64" placeholder="Release note (optional)" aria-label="Release note" />
          <ConfirmPopover
            title="Publish these changes?"
            description="Every app shows the new brand at its stable addresses."
            confirm-label="Publish release"
            cancel-label="Not yet"
            placement="bottom-end"
            :is-disabled="publishBlocked"
            @confirm="publish"
          >
            <Button tone="primary" :is-disabled="publishBlocked">
              <template #leading><Icon :icon="Send" :size="15" /></template>
              Publish
            </Button>
          </ConfirmPopover>
        </div>
      </div>
      <p v-if="lacksApproval" class="mt-3 text-sm text-muted-foreground">Publishing needs approval access.</p>
      <template v-if="brand.draft.value">
        <ul v-if="brand.pending.value.length" class="mt-4 flex flex-wrap gap-2">
          <li v-for="change in brand.pending.value" :key="change">
            <InertPill variant="warning" size="sm">{{ change }}</InertPill>
          </li>
        </ul>
        <p v-else class="mt-4 text-sm text-success">Everything is published — the apps see the latest brand.</p>
      </template>
    </Card>

    <Card v-if="brand.kit.value?.appearance" radius="2xl" padding="xl" class="border-primary/40 bg-primary-soft/40">
      <p class="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Active event appearance</p>
      <p class="mt-1 font-editorial text-2xl">{{ brand.kit.value.appearance.name }}</p>
      <p class="text-sm text-muted-foreground">
        {{ when(brand.kit.value.appearance.startsAt) }} — {{ when(brand.kit.value.appearance.endsAt) }}
      </p>
    </Card>

    <Card
      v-if="brand.kit.value"
      v-bind="{ role: 'region', 'aria-labelledby': 'live-heading' }"
      radius="2xl"
      padding="xl"
    >
      <div class="flex items-center justify-between">
        <h2 id="live-heading" class="font-editorial text-2xl">Logos the apps see now</h2>
        <Button as-child variant="outline" tone="neutral">
          <RouterLink to="/logos">Manage logos</RouterLink>
        </Button>
      </div>
      <div class="mt-4 grid gap-5 lg:grid-cols-2">
        <div v-for="slot in slots.filter((s) => brand.kit.value!.logos[s])" :key="slot">
          <p class="mb-2 text-sm font-semibold">
            {{ slotLabels[slot]!.label }}
            <InertPill v-if="brand.kit.value.logos[slot]!.fromAppearance" variant="brand" size="sm" class="ml-1">
              event
            </InertPill>
          </p>
          <LogoSwatch :src="liveLogo(slot)" :alt="slotLabels[slot]!.label" />
        </div>
      </div>
      <div class="mt-5 flex flex-wrap gap-2">
        <span
          v-for="color in brand.kit.value.palette"
          :key="color.key"
          class="flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs"
        >
          <span class="h-4 w-4 rounded-full border border-border" :style="{ background: color.hex }"></span
          >{{ color.name }} · {{ color.hex }}
        </span>
      </div>
    </Card>

    <Card v-bind="{ role: 'region', 'aria-labelledby': 'consumers-heading' }" radius="2xl" padding="xl">
      <h2 id="consumers-heading" class="font-editorial text-2xl">Apps reading the brand</h2>
      <p v-if="brand.draft.value && !brand.consumers.value.length" class="mt-2 text-sm text-muted-foreground">
        No app has identified itself yet. Apps ask with the <code>X-Ocharo-App</code> header or <code>?app=</code>.
      </p>
      <ul class="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <li v-for="c in brand.consumers.value" :key="c.app" class="rounded-xl border border-border p-3 text-sm">
          <p class="font-semibold">{{ c.app }}</p>
          <p class="text-xs text-muted-foreground">{{ when(c.lastSeenAt) }} · release {{ c.lastRelease }}</p>
          <InertPill :variant="c.current ? 'success' : 'warning'" size="sm" class="mt-1">
            {{ c.current ? 'latest' : 'older release' }}
          </InertPill>
        </li>
      </ul>
    </Card>

    <Card
      v-if="releases.rows.value.length"
      v-bind="{ role: 'region', 'aria-labelledby': 'releases-heading' }"
      radius="2xl"
      padding="xl"
    >
      <h2 id="releases-heading" class="font-editorial text-2xl">Release history</h2>
      <ol class="mt-3 space-y-2 text-sm">
        <li v-for="r in releases.rows.value" :key="r.version" class="rounded-lg border border-border px-3 py-2">
          <p class="font-semibold">
            Release {{ r.version }} · {{ when(r.publishedAt)
            }}<template v-if="r.publishedBy?.name"> · by {{ r.publishedBy.name }}</template>
          </p>
          <p class="text-xs text-muted-foreground">{{ r.note }}</p>
          <p class="mt-1 text-xs">{{ r.changes.join(' · ') }}</p>
        </li>
      </ol>
      <Button
        v-if="releases.hasMore.value"
        variant="outline"
        tone="neutral"
        class="mt-3"
        aria-label="Show more releases"
        :is-loading="releases.isLoading.value"
        @click="releases.showMore"
      >
        Show more
      </Button>
    </Card>

    <Card
      v-if="history.rows.value.length"
      v-bind="{ role: 'region', 'aria-labelledby': 'history-heading' }"
      radius="2xl"
      padding="xl"
    >
      <h2 id="history-heading" class="font-editorial text-2xl">Draft history</h2>
      <ol class="mt-3 space-y-2 text-sm">
        <li v-for="h in history.rows.value" :key="h.revision" class="rounded-lg border border-border px-3 py-2">
          <p class="font-semibold">
            Revision {{ h.revision }} · {{ when(h.savedAt)
            }}<template v-if="h.savedBy?.name"> · by {{ h.savedBy.name }}</template>
          </p>
          <p class="mt-1 text-xs break-words">{{ h.summary }}</p>
        </li>
      </ol>
      <Button
        v-if="history.hasMore.value"
        variant="outline"
        tone="neutral"
        class="mt-3"
        aria-label="Show more saved versions"
        :is-loading="history.isLoading.value"
        @click="history.showMore"
      >
        Show more
      </Button>
    </Card>
  </section>
</template>
