<script setup lang="ts">
import { computed, reactive } from 'vue';
import { Check, ChevronDown } from 'lucide-vue-next';
import { useLocaleFormatters } from '@wod-sdk-beta/fe/foundation/i18n';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import {
  CollapsibleGroup,
  CollapsibleGroupTrigger,
  CollapsibleGroupContent,
} from '@wod-sdk-beta/fe/presentation/display';
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from '@wod-sdk-beta/fe/presentation/overlays';
import { EventsConstants } from '@wod-sdk-beta/fe-events/contracts';
import type { EventsChoiceFacet } from '@wod-sdk-beta/fe-events/kit';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import {
  eventSourceTypeLabels,
  readSourceChannelKey,
  type EventSourceType,
} from '@/domain/events/models/EventSourceLinks';

import EventSourceIcon from '../icons/EventSourceIcon.vue';
import EventSourcePill from '../cards/EventSourcePill.vue';
import EventFilterSelection from './EventFilterSelection.vue';

interface SourceChoice {
  readonly value: string;
  readonly platform?: EventSourceType;
  readonly count?: number;
}

interface SourceGroup {
  readonly value: string;
  readonly label: string;
  readonly choices: SourceChoice[];
}

const props = defineProps<{ facet: EventsChoiceFacet; placeholder: string }>();
const selected = defineModel<readonly string[]>({ required: true });
const expanded = reactive(new Set<string>());
const formatters = useLocaleFormatters();
const { t } = useUiLocale();

const groups = computed(() => {
  const publishers = new Map<string, SourceGroup>();
  for (const option of props.facet.options) {
    if (readSourceChannelKey(option.value)) continue;
    // A channel's count shows only while its source is counted.
    const counted = option.count !== undefined;
    const choices = (option.sourceChannels ?? []).flatMap((channel): SourceChoice[] => {
      const key = readSourceChannelKey(channel.value);
      if (!key) return [];
      return [{ value: channel.value, platform: key.platform, ...(counted ? { count: channel.count } : {}) }];
    });
    publishers.set(option.value, { value: option.value, label: option.label, choices });
  }
  // The SDK keeps selected choices when narrowed counts no longer include their publisher or channel.
  for (const option of props.facet.options) {
    const channel = readSourceChannelKey(option.value);
    if (!channel) continue;
    const publisher = publishers.get(channel.publisher) ?? {
      value: channel.publisher,
      label: channel.publisher,
      choices: [],
    };
    publisher.choices.push({
      value: option.value,
      platform: channel.platform,
      ...(option.count !== undefined ? { count: option.count } : {}),
    });
    publishers.set(channel.publisher, publisher);
  }
  return [...publishers.values()].map((group) => {
    if (group.choices.length > 0) return group;
    const count = props.facet.options.find((option) => option.value === group.value)?.count;
    return { ...group, choices: [{ value: group.value, ...(count !== undefined ? { count } : {}) }] };
  });
});

const selectedPills = computed(() =>
  selected.value.map((value) => {
    const channel = readSourceChannelKey(value);
    const publisher = channel?.publisher ?? value;
    const name = groups.value.find((group) => group.value === publisher)?.label ?? publisher;
    return { name, platform: channel?.platform, showInitial: value !== EventsConstants.curatedSource };
  }),
);
const selectedLabels = computed(() =>
  selectedPills.value.map(({ name, platform }) =>
    platform ? `${name} · ${t(eventSourceTypeLabels[platform])}` : name,
  ),
);

function isOpen(group: SourceGroup): boolean {
  return group.choices.length < 2 || expanded.has(group.value);
}

function setOpen(value: string, open: boolean): void {
  if (open) expanded.add(value);
  else expanded.delete(value);
}

function isChecked(group: SourceGroup, choice: SourceChoice): boolean {
  return selected.value.includes(group.value) || selected.value.includes(choice.value);
}

function toggle(group: SourceGroup, choice: SourceChoice): void {
  const next = new Set(selected.value);
  const checked = isChecked(group, choice);
  if (choice.value !== group.value && next.delete(group.value)) {
    for (const child of group.choices) next.add(child.value);
  }
  if (checked) next.delete(choice.value);
  else next.add(choice.value);
  selected.value = [...next];
}

function channelName(choice: SourceChoice): string {
  return choice.platform ? t(eventSourceTypeLabels[choice.platform]) : '';
}
</script>

<template>
  <Popover placement="bottom-start">
    <PopoverTrigger as-child>
      <Button
        variant="outline"
        tone="neutral"
        class="h-10 min-w-0 justify-between rounded-md border-input bg-field px-3 phone:h-11 phone:text-base pointer-coarse:h-11 pointer-coarse:text-base [&>span]:flex-1"
        :is-disabled="facet.options.length === 0"
        v-bind="{ 'aria-label': facet.label, 'aria-description': selectedLabels.join(', ') || placeholder }"
        data-test="event-filter-picker"
      >
        <EventFilterSelection :labels="selectedLabels" :placeholder="placeholder">
          <template #pill="{ index }">
            <EventSourcePill v-bind="selectedPills[index]!" />
          </template>
        </EventFilterSelection>
        <ChevronDown :size="14" class="shrink-0 text-muted-foreground" aria-hidden="true" />
      </Button>
    </PopoverTrigger>
    <PopoverContent
      class="max-h-72 w-(--anchor-width) min-w-44 overflow-y-auto p-1"
      v-bind="{ 'aria-label': facet.label }"
      data-test="event-source-options"
    >
      <ul class="grid gap-0.5">
        <li v-for="group in groups" :key="group.value">
          <CollapsibleGroup :open="isOpen(group)" @update:open="setOpen(group.value, $event)">
            <Tooltip v-if="group.choices.length > 1">
              <CollapsibleGroupTrigger as-child>
                <Button
                  variant="ghost"
                  class="h-9 w-full justify-between rounded-md px-2 phone:h-11 pointer-coarse:h-11"
                  :aria-label="group.label"
                  data-test="event-source-group"
                >
                  <EventSourceIcon :name="group.label" show-initial />
                  <ChevronDown
                    :size="14"
                    class="motion-safe:transition-transform motion-safe:duration-(--duration-base) motion-safe:ease-(--ease-out)"
                    :class="{ 'rotate-180': isOpen(group) }"
                    aria-hidden="true"
                  />
                </Button>
              </CollapsibleGroupTrigger>
              <template #content>{{ group.label }}</template>
            </Tooltip>
            <CollapsibleGroupContent is-force-mounted>
              <ul :class="group.choices.length > 1 ? 'ms-2 border-s border-border ps-1' : undefined">
                <li v-for="choice in group.choices" :key="choice.value">
                  <Button
                    variant="ghost"
                    role="checkbox"
                    :aria-checked="isChecked(group, choice)"
                    :aria-label="[group.label, channelName(choice)].filter(Boolean).join(' · ')"
                    class="h-9 w-full justify-start gap-2 rounded-md px-2 phone:h-11 pointer-coarse:h-11"
                    data-test="event-source-option"
                    :data-value="choice.value"
                    @click="toggle(group, choice)"
                  >
                    <span
                      class="grid size-4 shrink-0 place-items-center rounded border border-input"
                      aria-hidden="true"
                    >
                      <Check v-if="isChecked(group, choice)" :size="12" />
                    </span>
                    <EventSourceIcon
                      :name="group.label"
                      :platform="choice.platform"
                      :channel-only="group.choices.length > 1"
                    />
                    <span class="min-w-0 flex-1 truncate text-start">
                      {{ group.choices.length > 1 ? channelName(choice) : group.label }}
                    </span>
                    <span v-if="choice.count !== undefined" class="tabular-nums text-muted-foreground">
                      {{ formatters.number(choice.count) }}
                    </span>
                  </Button>
                </li>
              </ul>
            </CollapsibleGroupContent>
          </CollapsibleGroup>
        </li>
      </ul>
    </PopoverContent>
  </Popover>
</template>
