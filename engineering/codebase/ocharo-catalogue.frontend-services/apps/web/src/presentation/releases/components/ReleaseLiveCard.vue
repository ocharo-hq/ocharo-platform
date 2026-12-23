<script setup lang="ts">
import { nextTick, shallowRef, useTemplateRef, watch } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card, InertPill } from '@wod-sdk-beta/fe/presentation/display';
import { useRecordText } from '../../../application/common/UseRecordText';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { ProductRelease } from '../../../domain/releases/ProductReleases';
import { useFocusReturn } from '../../common/UseFocusReturn';
import ReleaseNoteForm from './ReleaseNoteForm.vue';

/** Defines props for what the public sites show now. */
interface ReleaseLiveCardProps {
  readonly release: ProductRelease | null;
  /** The newest release when it was withdrawn, which is why nothing is live. */
  readonly withdrawn: ProductRelease | null;
  /** Whether this page may withdraw at all. */
  readonly canWithdraw: boolean;
  /** Whether the session cannot withdraw now. */
  readonly isBlocked: boolean;
  readonly isWithdrawing: boolean;
  /** Whether another write or a read holds the page. */
  readonly isDisabled: boolean;
  /** Withdraws the live release with a reason and answers whether it happened. */
  readonly withdraw: (release: ProductRelease, reason: string) => Promise<boolean>;
}

/** Renders the live release with who published it and why, and withdraws it with a reason. */
defineOptions({ name: 'ReleaseLiveCard' });
const props = defineProps<ReleaseLiveCardProps>();
const { t } = useUiLocale();
const text = useRecordText();
const heading = useTemplateRef<HTMLHeadingElement>('heading');
const opener = useTemplateRef<InstanceType<typeof Button>>('opener');
const form = useTemplateRef<InstanceType<typeof ReleaseNoteForm>>('form');
const isAsking = shallowRef(false);
const reason = shallowRef('');
// The question is about the release on screen, never about the one that took its place.
watch(
  () => props.release?.id,
  async () => {
    const isAnswering = form.value?.$el.contains(document.activeElement);
    close();
    await nextTick();
    if (isAnswering && !props.isWithdrawing) heading.value?.focus();
  },
);
// A withdrawal takes its own form away.
useFocusReturn(
  () => props.isWithdrawing,
  () => heading.value,
);
const submit = (text: string) => (props.release ? props.withdraw(props.release, text) : Promise.resolve(false));

function close(): void {
  isAsking.value = false;
  reason.value = '';
}
/** Opens the question, where the reason is typed next. */
async function ask(): Promise<void> {
  isAsking.value = true;
  await nextTick();
  form.value?.focus();
}
/** Closes the question and goes back to the button that opened it. */
async function cancel(): Promise<void> {
  close();
  await nextTick();
  opener.value?.el?.focus();
}
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-labelledby': 'release-live-heading' }" radius="2xl" padding="xl">
    <h2
      id="release-live-heading"
      ref="heading"
      tabindex="-1"
      class="rounded font-editorial text-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {{ t('Live now') }}
    </h2>
    <template v-if="props.release">
      <div class="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0 flex-1 basis-72">
          <p class="flex flex-wrap items-center gap-2 font-semibold">
            {{ t('Release {revision}', { revision: props.release.revision }) }}
            <InertPill variant="success" size="sm">{{ t('Live') }}</InertPill>
          </p>
          <p class="mt-1 wrap-anywhere">{{ props.release.note }}</p>
          <p class="mt-1 text-sm text-muted-foreground">
            {{
              t('Published {time} by {person}', {
                time: text.when(props.release.publishedAtUtc),
                person: text.who(props.release.publishedBy, props.release.isMadeBySystem),
              })
            }}
          </p>
          <p class="text-sm text-muted-foreground">
            {{ t('Products: {count}', { count: props.release.productCount }) }} ·
            {{ t('Collections: {count}', { count: props.release.collectionCount }) }}
          </p>
        </div>
        <Button
          v-if="props.canWithdraw && !isAsking"
          ref="opener"
          variant="outline"
          tone="danger"
          class="min-h-11"
          :is-disabled="props.isDisabled || props.isBlocked"
          @click="ask"
        >
          {{ t('Withdraw') }}
        </Button>
      </div>
      <div v-if="props.canWithdraw && isAsking" class="mt-5 grid gap-4 border-t border-border pt-5">
        <p class="max-w-2xl text-sm">
          {{
            t(
              'After this the public feed lists no product: the Blog shows none, and Marketing takes no new posts from the products. Posts already queued in Marketing still go out; cancel them there. No earlier release comes back by itself. To take out single products, archive them and publish instead.',
            )
          }}
        </p>
        <ReleaseNoteForm
          ref="form"
          v-model="reason"
          :label="t('Why is it withdrawn?')"
          :submit-label="t('Withdraw release {revision}', { revision: props.release.revision })"
          tone="danger"
          :is-sending="props.isWithdrawing"
          :is-disabled="props.isDisabled"
          :is-blocked="props.isBlocked"
          :send="submit"
        >
          <Button variant="outline" tone="neutral" class="min-h-11" :is-disabled="props.isWithdrawing" @click="cancel">
            {{ t('Cancel') }}
          </Button>
        </ReleaseNoteForm>
      </div>
    </template>
    <template v-else>
      <p class="mt-3">{{ t('The public feed lists no product now.') }}</p>
      <p v-if="props.withdrawn?.withdrawnAtUtc" class="mt-1 text-sm text-muted-foreground wrap-anywhere">
        {{
          t('Release {revision} was withdrawn {time} by {person}: {reason}', {
            revision: props.withdrawn.revision,
            time: text.when(props.withdrawn.withdrawnAtUtc),
            person: text.who(props.withdrawn.withdrawnBy),
            reason: props.withdrawn.withdrawalReason ?? '—',
          })
        }}
      </p>
    </template>
  </Card>
</template>
