<script setup lang="ts">
import { useErrorToast } from '@/application/common/hooks/UseFeedback';
import { CoarseHitArea } from '@wod-sdk-beta/fe/foundation/styles';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { SkeletonState } from '@wod-sdk-beta/fe/presentation/feedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { computed, ref, type Component } from 'vue';
import { RouterLink } from 'vue-router';
import { BookOpen, Contact, FileText, Images, List, Palette, SquareKanban, Workflow } from 'lucide-vue-next';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useOcharoApps } from '@/application/common/hooks/UseOcharoApps';
import { useOverviewView } from '@/application/common/hooks/UseOverviewView';
import { useDesignTotals, type WorkspaceControls, type WorkspaceRead } from '@/application/common/hooks/UseWorkspace';
import { deskSectionPath, type DeskSection } from '@/domain/common/DeskSections';
import type { OcharoAppKey } from '@/domain/common/models/OcharoApps';

import OverviewMapConnections from '../OverviewMapConnections.vue';

import './OverviewPage.css';

const { t, uiLocale } = useUiLocale();

/** Connects the organization's actual creative and preparation records in three personal views. */
defineOptions({ name: 'OverviewPage' });
const props = defineProps<{ access: AccessControls; workspace: WorkspaceControls }>();
const variations = [
  { id: 'map', label: 'Work map', number: '01', description: 'See how the pieces connect.' },
  { id: 'attention', label: 'Attention board', number: '02', description: 'Find what needs your attention.' },
  { id: 'compact', label: 'Compact dashboard', number: '03', description: 'Everything in a quieter list.' },
] as const;
type OverviewVariation = (typeof variations)[number]['id'];
/** Each view's glyph in the view picker. @internal */
const VariationIcons: Readonly<Record<OverviewVariation, Component>> = {
  map: Workflow,
  attention: SquareKanban,
  compact: List,
};
/** Each work-map node's glyph, the same one its section wears in the sidebar. @internal */
const NodeIcons: Readonly<Record<string, Component>> = {
  book: BookOpen,
  card: Contact,
  image: Images,
  content: FileText,
  brand: Palette,
};
type OverviewDestination = Extract<DeskSection, 'catalogue' | 'business-cards' | 'content' | 'media' | 'brands'>;
/** The reads Overview counts; each total stays unknown until its own read answers. @internal */
const CountedReads: readonly WorkspaceRead[] = ['drafts', 'media', 'brands'];
/** The apps Overview points to beside the sidebar's own sections; one without an address is left out. @internal */
const CompanionApps: readonly OcharoAppKey[] = ['studio', 'marketing', 'editorial'];
const { view: variation, select: selectView } = useOverviewView(
  variations.map((item) => item.id),
  'map',
);
const preferenceMessage = ref('');
const organization = computed(() => props.workspace.organization.value);
const organizationName = computed(() => organization.value?.name ?? t('Your workspace'));
const designs = useDesignTotals(props.access, () => organization.value?.id);
const catalogueCount = designs.catalogues;
const cardCount = designs.cards;
const designLoading = designs.loading;
/** The totals are being read; the known ones stay on screen meanwhile. */
const designsReading = computed(() => designs.loading.value || designs.refreshing.value);
useErrorToast(
  designs.failure,
  () => 'Saved design totals are unavailable. Content and media still show their own records.',
);
const companions = useOcharoApps().filter((app) => CompanionApps.includes(app.key));
const studio = companions.find((app) => app.key === 'studio');
/** The map view names Studio in its own card, so the footer leaves it out there. */
const footerApps = computed(() => companions.filter((app) => variation.value !== 'map' || app.key !== 'studio'));
const unavailable = computed(() => Boolean(props.workspace.pageError(CountedReads)));
const draftCount = computed(() => props.workspace.drafts.value?.length ?? null);
const mediaCount = computed(() => props.workspace.media.value?.length ?? null);
const brandCount = computed(() => props.workspace.brands.value?.length ?? null);
/** How many drafts stand at `status`; `null` while the drafts are unknown. */
const countOf = (status: 'draft' | 'in-review' | 'approved') =>
  computed(() => props.workspace.drafts.value?.filter((draft) => draft.status === status).length ?? null);
const reviewCount = countOf('in-review');
const approvedCount = countOf('approved');
const workingCount = countOf('draft');
const savedDesignCount = computed(() =>
  catalogueCount.value === null || cardCount.value === null ? null : catalogueCount.value + cardCount.value,
);
const currentVariation = computed(() => variations.find((item) => item.id === variation.value)!);
const nodes = computed(() => [
  {
    id: 'catalogue',
    title: 'Catalogue',
    eyebrow: 'The collection, presented',
    value: catalogueCount.value,
    loading: designLoading.value,
    unit: 'saved designs',
    action: 'Open catalogue',
    destination: 'catalogue' as const,
    icon: 'book',
  },
  {
    id: 'cards',
    title: 'Business cards',
    eyebrow: 'A personal introduction',
    value: cardCount.value,
    loading: designLoading.value,
    unit: 'saved designs',
    action: 'Open business cards',
    destination: 'business-cards' as const,
    icon: 'card',
  },
  {
    id: 'media',
    title: 'Media library',
    eyebrow: 'The original material',
    value: mediaCount.value,
    loading: props.workspace.isWaiting(['media']),
    unit: 'uploaded assets',
    action: 'Open media library',
    destination: 'media' as const,
    icon: 'image',
  },
  {
    id: 'content',
    title: 'Content desk',
    eyebrow: 'Words, images, review',
    value: draftCount.value,
    loading: props.workspace.isWaiting(['drafts']),
    unit: 'content drafts',
    action: 'Open content desk',
    destination: 'content' as const,
    icon: 'content',
  },
  {
    id: 'brand',
    title: 'Brand identity',
    eyebrow: 'What holds it together',
    value: brandCount.value,
    loading: props.workspace.isWaiting(['brands']),
    unit: 'brands',
    action: 'Open brands',
    destination: 'brands' as const,
    icon: 'brand',
  },
]);
const attentionItems = computed(() => {
  const items: {
    id: string;
    title: string;
    detail: string;
    destination: OverviewDestination;
    label: string;
    tone: string;
  }[] = [];
  if (reviewCount.value)
    items.push({
      id: 'review',
      title: t('{count} drafts ready for review', { count: reviewCount.value }),
      detail: 'Read the exact revision before it is approved.',
      destination: 'content',
      label: 'Review content',
      tone: 'review',
    });
  if (catalogueCount.value === 0)
    items.push({
      id: 'catalogue',
      title: 'Your first catalogue is waiting',
      detail: 'Start with a layout, bring in your products, and save an edition.',
      destination: 'catalogue',
      label: 'Explore catalogue',
      tone: 'start',
    });
  if (cardCount.value === 0)
    items.push({
      id: 'cards',
      title: 'Make an introduction to keep',
      detail: 'Choose a business-card direction and make it your own.',
      destination: 'business-cards',
      label: 'Explore business cards',
      tone: 'start',
    });
  if (brandCount.value === 0)
    items.push({
      id: 'brand',
      title: 'Give your work a brand home',
      detail: 'A brand keeps your content and its identity together.',
      destination: 'brands',
      label: 'Open brands',
      tone: 'start',
    });
  if (mediaCount.value === 0)
    items.push({
      id: 'media',
      title: 'Bring in your original images',
      detail: 'Keep source photographs and their provenance together.',
      destination: 'media',
      label: 'Open media library',
      tone: 'start',
    });
  if (workingCount.value)
    items.push({
      id: 'drafts',
      title: t('{count} drafts in the making', { count: workingCount.value }),
      detail: 'Pick up an unfinished piece when you are ready.',
      destination: 'content',
      label: 'Continue content',
      tone: 'work',
    });
  return items;
});
const leadingAttention = computed(() => attentionItems.value[0]);
const recentDrafts = computed(() =>
  [...(props.workspace.drafts.value ?? [])]
    .sort((left, right) => right.updatedAtUtc.localeCompare(left.updatedAtUtc))
    .slice(0, 4),
);

/** Remembers only the aesthetic view choice, never organization or business data. */
function selectVariation(next: OverviewVariation): void {
  preferenceMessage.value = selectView(next)
    ? ''
    : 'View changed for this visit. Your browser could not remember the preference.';
}

/** Reads the design totals and the workspace records again. */
function refresh(): void {
  void designs.reload();
  void props.workspace.refresh();
}

/** The address of a section of the open organization. */
function linkTo(section: DeskSection): string {
  return deskSectionPath(organization.value?.id ?? '', section);
}

function metric(value: number | null): string {
  return value === null ? '—' : value.toLocaleString(uiLocale.value);
}

function draftStatus(status: 'draft' | 'in-review' | 'approved'): string {
  return status === 'in-review' ? 'In review' : status === 'approved' ? 'Approved' : 'Draft';
}
</script>

<template>
  <section class="business-overview" :class="`business-overview--${variation}`" aria-labelledby="overview-title">
    <header class="overview-intro">
      <div>
        <h1 id="overview-title" class="sr-only">{{ t('Overview') }}</h1>
        <p class="overview-intro-description">
          {{ t('A place for {name} to take shape.', { name: organizationName }) }}<br />
          {{ t('From the collection to the next conversation.') }}
        </p>
      </div>
      <div class="overview-view-picker">
        <span class="overview-view-label">{{ t('Make the space yours') }}</span>
        <div class="overview-variations" role="group" :aria-label="t('Overview view')">
          <button
            v-for="item in variations"
            :key="item.id"
            type="button"
            :aria-pressed="variation === item.id"
            :title="t(item.description)"
            class="relative"
            :class="CoarseHitArea.After"
            @click="selectVariation(item.id)"
          >
            <component :is="VariationIcons[item.id]" :size="16" aria-hidden="true" />
            <span>{{ t(item.label) }}</span>
          </button>
        </div>
        <p class="overview-view-caption">
          <span>{{ currentVariation.number }}</span> {{ t(currentVariation.description) }}
        </p>
        <p v-if="preferenceMessage" class="overview-preference-message" role="status">{{ t(preferenceMessage) }}</p>
      </div>
    </header>

    <div class="overview-data-notice">
      <p v-if="unavailable" role="status">{{ t('Some totals are unavailable. Refresh to try again.') }}</p>
      <Button
        variant="outline"
        :is-disabled="designsReading || access.busy.value"
        :is-loading="designsReading"
        @click="refresh"
        >{{ t('Refresh') }}</Button
      >
    </div>

    <template v-if="variation === 'map'">
      <section class="overview-map-panel" aria-labelledby="work-map-title">
        <div class="overview-panel-heading">
          <div>
            <span class="overview-section-number">{{ t('01 / THE WORK MAP') }}</span>
            <h2 id="work-map-title">{{ t('Every piece has a place.') }}</h2>
          </div>
          <span class="overview-map-legend"><span aria-hidden="true"></span> {{ t('Your connected workflow') }}</span>
        </div>
        <div class="overview-map">
          <OverviewMapConnections />
          <div class="overview-map-hub">
            <span class="overview-hub-topline">{{ organizationName }}</span>
            <span class="overview-hub-monogram" aria-hidden="true">{{ organizationName.slice(0, 1) }}<i>·</i></span>
            <h3>{{ t('Your collection') }}</h3>
            <p>
              <SkeletonState v-if="designLoading" class="inline-block h-6 w-12" /><span v-else>{{
                metric(savedDesignCount)
              }}</span>
              {{ t('saved designs') }}
            </p>
            <span class="overview-hub-footnote">{{ t('The starting point for what comes next') }}</span>
          </div>
          <RouterLink
            v-for="node in nodes"
            :key="node.id"
            class="overview-map-node"
            :class="`overview-map-node--${node.id}`"
            :to="linkTo(node.destination)"
            :aria-label="`${t(node.action)}, ${node.value === null ? t('Total unavailable') : `${metric(node.value)} ${t(node.unit)}`}`"
          >
            <span class="overview-node-top"
              ><span class="overview-node-icon" aria-hidden="true"
                ><component :is="NodeIcons[node.icon]" :size="20" /></span
              ><span class="overview-node-arrow" aria-hidden="true">↗</span></span
            >
            <span class="overview-node-title">{{ t(node.title) }}</span>
            <span class="overview-node-description">{{ t(node.eyebrow) }}</span>
            <span class="overview-node-metric"
              ><b
                ><SkeletonState v-if="node.loading" class="inline-block h-6 w-12" /><span v-else>{{
                  metric(node.value)
                }}</span></b
              >
              {{ t(node.unit) }}</span
            >
          </RouterLink>
        </div>
        <div class="overview-map-note">
          <span aria-hidden="true">↳</span>
          {{ t('The map shows how your work fits together. Moving content between apps is intentional.') }}
        </div>
      </section>
      <div class="overview-below-map">
        <section class="overview-next-step" aria-labelledby="next-step-title">
          <span class="overview-section-number">{{ t('A LITTLE ATTENTION') }}</span>
          <h2 id="next-step-title">{{ t(leadingAttention?.title ?? 'Room for your next idea.') }}</h2>
          <p>
            {{
              t(
                leadingAttention?.detail ??
                  (draftCount === null
                    ? 'Content totals are not available yet.'
                    : 'No drafts are waiting for review. Open your collection whenever inspiration returns.'),
              )
            }}
          </p>
          <RouterLink class="overview-text-action" :to="linkTo(leadingAttention?.destination ?? 'catalogue')"
            >{{ t(leadingAttention?.label ?? 'Open catalogue') }} <span aria-hidden="true">↗</span></RouterLink
          >
        </section>
        <aside class="overview-studio" aria-labelledby="studio-title">
          <span class="overview-section-number">{{ t('THE CREATIVE COMPANION') }}</span>
          <h2 id="studio-title">
            Ocharo <em>{{ t('Studio') }}</em
            ><span aria-hidden="true">✳</span>
          </h2>
          <p>
            {{
              t(
                'Explore garments, textiles and colour. Bring a chosen design into the business as a deliberate export.',
              )
            }}
          </p>
          <div class="overview-studio-actions">
            <a v-if="studio" class="overview-text-action" :href="studio.url"
              >{{ t('Open Studio') }} <span aria-hidden="true">↗</span></a
            >
            <RouterLink class="overview-text-action" :to="linkTo('integrations')"
              >{{ t('Import a Studio package') }} <span aria-hidden="true">↗</span></RouterLink
            >
          </div>
        </aside>
      </div>
    </template>

    <template v-else-if="variation === 'attention'">
      <section class="overview-attention-summary" :aria-label="t('Content preparation status')">
        <div>
          <span class="overview-section-number">{{ t('YOUR CONTENT, RIGHT NOW') }}</span>
          <h2>{{ t('A clearer place') }}<br />{{ t('to pick up the thread.') }}</h2>
        </div>
        <dl>
          <div>
            <dt>{{ t('In the making') }}</dt>
            <dd>{{ metric(workingCount) }}</dd>
          </div>
          <div>
            <dt>{{ t('In review') }}</dt>
            <dd>{{ metric(reviewCount) }}</dd>
          </div>
          <div>
            <dt>{{ t('Approved') }}</dt>
            <dd>{{ metric(approvedCount) }}</dd>
          </div>
        </dl>
      </section>
      <section class="overview-attention-board" :aria-label="t('Things to pick up')">
        <article
          v-for="(item, index) in attentionItems"
          :key="item.id"
          class="overview-attention-card"
          :class="`overview-attention-card--${item.tone}`"
        >
          <div class="overview-attention-card-top">
            <span>{{ String(index + 1).padStart(2, '0') }}</span
            ><span>{{
              t(item.tone === 'review' ? 'Ready for review' : item.tone === 'work' ? 'In progress' : 'A place to begin')
            }}</span>
          </div>
          <h2>{{ t(item.title) }}</h2>
          <p>{{ t(item.detail) }}</p>
          <RouterLink class="overview-text-action" :to="linkTo(item.destination)"
            >{{ t(item.label) }} <span aria-hidden="true">↗</span></RouterLink
          >
        </article>
        <article v-if="attentionItems.length === 0" class="overview-attention-card overview-attention-card--quiet">
          <span class="overview-section-number">{{ t('A QUIETER MOMENT') }}</span>
          <h2>
            {{ t(draftCount === null ? 'Content totals are not available yet.' : 'Nothing waiting for review.') }}
          </h2>
          <p>{{ t('Your saved work is here whenever you want to return to it.') }}</p>
          <RouterLink class="overview-text-action" :to="linkTo('catalogue')"
            >{{ t('Open catalogue') }} <span aria-hidden="true">↗</span></RouterLink
          >
        </article>
      </section>
      <section class="overview-shortcuts" aria-labelledby="attention-shortcuts-title">
        <h2 id="attention-shortcuts-title">{{ t('Everything has its place') }}</h2>
        <div>
          <RouterLink v-for="node in nodes" :key="node.id" :to="linkTo(node.destination)"
            ><span>{{ t(node.title) }}</span
            ><span
              ><SkeletonState v-if="node.loading" class="inline-block h-6 w-12" /><span v-else>{{
                metric(node.value)
              }}</span>
              <i aria-hidden="true">↗</i></span
            ></RouterLink
          >
        </div>
      </section>
    </template>

    <template v-else>
      <div class="overview-compact-layout">
        <section class="overview-compact-panel" aria-labelledby="compact-title">
          <div class="overview-panel-heading">
            <div>
              <span class="overview-section-number">{{ t('THE ESSENTIALS') }}</span>
              <h2 id="compact-title">{{ t('Your working collection.') }}</h2>
            </div>
            <span class="overview-compact-mark" aria-hidden="true">{{ organizationName.slice(0, 1) }}·</span>
          </div>
          <RouterLink
            v-for="(node, index) in nodes"
            :key="node.id"
            class="overview-compact-row"
            :to="linkTo(node.destination)"
            ><span class="overview-row-number">{{ String(index + 1).padStart(2, '0') }}</span
            ><span class="overview-row-title"
              ><b>{{ t(node.title) }}</b
              ><span>{{ t(node.eyebrow) }}</span></span
            ><span class="overview-row-count"
              ><b
                ><SkeletonState v-if="node.loading" class="inline-block h-6 w-12" /><span v-else>{{
                  metric(node.value)
                }}</span></b
              ><span>{{ t(node.unit) }}</span></span
            ><span class="overview-row-arrow" aria-hidden="true">↗</span></RouterLink
          >
        </section>
        <aside class="overview-compact-attention">
          <span class="overview-section-number">{{ t('PICK UP THE THREAD') }}</span
          ><span class="overview-compact-symbol" aria-hidden="true">↳</span>
          <h2>{{ t(leadingAttention?.title ?? 'The next idea is yours.') }}</h2>
          <p>{{ t(leadingAttention?.detail ?? 'Open a saved design or begin a new direction.') }}</p>
          <RouterLink class="overview-text-action" :to="linkTo(leadingAttention?.destination ?? 'catalogue')"
            >{{ t(leadingAttention?.label ?? 'Open catalogue') }} <span aria-hidden="true">↗</span></RouterLink
          >
          <div class="overview-compact-status">
            <span
              >{{ t('Ready for review') }} <b>{{ metric(reviewCount) }}</b></span
            ><span
              >{{ t('Approved content') }} <b>{{ metric(approvedCount) }}</b></span
            >
          </div>
        </aside>
      </div>
    </template>

    <section v-if="recentDrafts.length" class="overview-recent" aria-labelledby="overview-recent-title">
      <div class="overview-recent-heading">
        <div>
          <span class="overview-section-number">{{ t('ON YOUR DESK') }}</span>
          <h2 id="overview-recent-title">{{ t('Recent content') }}</h2>
        </div>
        <RouterLink class="overview-text-action" :to="linkTo('content')"
          >{{ t('All content') }} <span aria-hidden="true">↗</span></RouterLink
        >
      </div>
      <ul>
        <li v-for="draft in recentDrafts" :key="draft.id">
          <RouterLink :to="`/organizations/${organization?.id}/drafts/${draft.id}`"
            ><span
              ><b>{{ draft.title || t('Untitled draft') }}</b
              ><small>{{ t('Revision') }} {{ draft.revision }}</small></span
            ><span class="overview-draft-status" :class="`overview-draft-status--${draft.status}`">{{
              t(draftStatus(draft.status))
            }}</span
            ><span aria-hidden="true">↗</span></RouterLink
          >
        </li>
      </ul>
    </section>

    <footer v-if="footerApps.length" class="overview-horizon" :aria-label="t('Other Ocharo apps')">
      <div>
        <span class="overview-section-number">{{ t('BEYOND THE WORKSPACE') }}</span>
        <p>{{ t('Work that continues in its own app.') }}</p>
      </div>
      <ul>
        <li v-for="app in footerApps" :key="app.key">
          <a :href="app.url">{{ t(app.label) }} <span aria-hidden="true">↗</span></a>
          <small>{{ t(app.summary) }}</small>
        </li>
      </ul>
    </footer>
    <span v-if="designLoading" class="sr-only" role="status">{{ t('Loading saved design totals…') }}</span>
  </section>
</template>
