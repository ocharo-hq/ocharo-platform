<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, toRaw, watch } from 'vue';
import { Temporal } from 'temporal-polyfill';
import { CalendarPlus, Upload, X } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill, Card } from '@wod-sdk-beta/fe/presentation/display';
import {
  ColorInput,
  ColorPicker,
  DateTimeInput,
  Field,
  SelectPicker,
  SelectPickerContent,
  SelectPickerItem,
  SelectPickerTrigger,
  TextInput,
} from '@wod-sdk-beta/fe/presentation/forms';
import {
  AlertModal,
  AlertModalContent,
  ConfirmPopover,
  ModalDescription,
  ModalTitle,
} from '@wod-sdk-beta/fe/presentation/overlays';
import { BlockerState, useNavigationBlocker } from '@wod-sdk-beta/fe/router';
import { useBrand } from '../../application/brand';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { usePageOwner } from '../../application/common/UsePageOwner';
import { slotLabels, slots, type AppearanceInput, type BrandAppearance } from '../../domain/brand/BrandModels';
import { formatWhen, fromTashkentTime, toTashkentTime } from '../../domain/brand/BrandDates';

/** Temporary event looks: during the window, chosen logos (and an accent colour) replace the released ones. */
defineOptions({ name: 'AppearancesPage' });
/** The longest event Brand's API accepts. */
const MaximumEventDays = 92;
/** How often the badges and actions follow the clock. */
const ClockTickMs = 10_000;
interface EventForm {
  id: string | null;
  /** The revision of the saved event the form was opened from; none for a new one. */
  revision: number | null;
  name: string;
  /** Tashkent wall-clock time, `YYYY-MM-DDTHH:mm`; empty while cleared. */
  startsAt: string;
  endsAt: string;
  overrides: Record<string, string>;
  accentHex: string;
  note: string;
  linkLabel: string;
  linkUrl: string;
}
const brand = useBrand();
const { canApprove, canEdit, lacksApproval } = useIdentitySession();
const isStillOwned = usePageOwner();
const form = ref<EventForm | null>(null);
/** The open form as it was last opened or saved; typing is what differs from it. */
const baseline = ref('');
/** What waits until the person agrees to drop what they typed: another form, or none to close the open one. */
const replacement = ref<{ next: EventForm | null } | null>(null);
const saving = ref(false);
const uploadSlot = ref('on-light');
const fileInput = ref<HTMLInputElement | null>(null);
const now = ref(Date.now());
const clock = setInterval(() => (now.value = Date.now()), ClockTickMs);
onBeforeUnmount(() => clearInterval(clock));
const list = computed(() => brand.appearances.value);
const dirty = computed(() => form.value !== null && JSON.stringify(form.value) !== baseline.value);
const blocker = useNavigationBlocker(dirty);
/** The saved event the open form edits. */
const stored = computed(() => list.value.find((a) => a.id === form.value?.id) ?? null);
/** Why the form can no longer be saved over what it was opened from. */
const overtaken = computed<'changed' | 'gone' | null>(() => {
  const open = form.value;
  if (!open?.id || saving.value || !brand.draft.value) return null;
  if (!stored.value || stored.value.status === 'cancelled') return 'gone';
  return stored.value.revision > (open.revision ?? 0) ? 'changed' : null;
});
/** Who got ahead of the open form, by name when the row says. */
const overtaker = computed(() => stored.value?.updatedBy?.name ?? 'Someone else');
// An untouched form follows the saved event; a typed one stays and offers the choice.
watch(overtaken, (why) => {
  if (!why || dirty.value) return;
  if (why === 'changed') show(formOf(stored.value!));
  else form.value = null;
});
/** The date-time field's value for a form time. */
function wallClock(value: string): Temporal.PlainDateTime | null {
  return value ? Temporal.PlainDateTime.from(value) : null;
}
/** The form time for the date-time field's value. */
function fromWallClock(value: Temporal.PlainDateTime | null): string {
  return value ? value.toString({ smallestUnit: 'minute' }) : '';
}
/** Puts the saved date back over typed text the field refused, keeping the same input and its focus. */
async function redisplay(key: 'startsAt' | 'endsAt') {
  const target = form.value;
  if (!target) return;
  const saved = target[key];
  target[key] = saved ? '' : toTashkentTime(new Date().toISOString());
  await nextTick();
  target[key] = saved;
}
/** Puts `next` into the form as what typing is compared with; none closes it. */
function show(next: EventForm | null) {
  form.value = next;
  baseline.value = JSON.stringify(next);
}
/** Opens `next`, or closes the form for none, asking first when that would drop typed text. */
function openForm(next: EventForm | null) {
  if (dirty.value) replacement.value = { next };
  else show(next);
}
function startNew() {
  const today = Temporal.PlainDateTime.from(toTashkentTime(new Date().toISOString())).toPlainDate();
  const start = today.add({ days: 1 }).toPlainDateTime();
  openForm({
    id: null,
    revision: null,
    name: '',
    startsAt: fromWallClock(start),
    endsAt: fromWallClock(start.add({ days: 3 })),
    overrides: {},
    accentHex: '',
    note: '',
    linkLabel: '',
    linkUrl: '',
  });
}
/** The form of a saved event. */
function formOf(a: BrandAppearance): EventForm {
  return {
    id: a.id,
    revision: a.revision,
    name: a.name,
    startsAt: toTashkentTime(a.startsAt),
    endsAt: toTashkentTime(a.endsAt),
    overrides: { ...a.overrides },
    accentHex: a.accentHex ?? '',
    note: a.note ?? '',
    linkLabel: a.linkLabel ?? '',
    linkUrl: a.linkUrl ?? '',
  };
}
function edit(a: BrandAppearance) {
  // The event already open keeps what is typed into it.
  if (form.value?.id !== a.id) openForm(formOf(a));
}
function keepEditing() {
  replacement.value = null;
  blocker.reset();
}
/** Drops the typed form, for what waits or for the place the person was going to. */
function discard() {
  const waiting = replacement.value;
  if (!waiting) return blocker.proceed();
  replacement.value = null;
  show(waiting.next);
}
function windowProblem({ id, startsAt, endsAt }: EventForm): string | null {
  if (!startsAt || !endsAt) return null;
  const start = Date.parse(fromTashkentTime(startsAt));
  const end = Date.parse(fromTashkentTime(endsAt));
  if (end <= start) return 'The end must be after the start.';
  if (end - start > MaximumEventDays * 24 * 3600 * 1000) return `Keep an event to ${MaximumEventDays} days or less.`;
  const other = list.value.find(
    (a) => a.id !== id && a.status === 'scheduled' && Date.parse(a.startsAt) < end && start < Date.parse(a.endsAt),
  );
  if (!other) return null;
  return `Overlaps “${other.name}” (${formatWhen(other.startsAt)} — ${formatWhen(other.endsAt)}). Choose other dates.`;
}
function linkProblem({ linkLabel, linkUrl }: EventForm): string | null {
  const url = linkUrl.trim();
  if (!linkLabel.trim() !== !url) return 'An event link needs both a badge text and an address.';
  if (url && !(URL.canParse(url) && new URL(url).protocol === 'https:'))
    return 'The event link must be a full https:// address.';
  return null;
}
function lookProblem({ overrides, accentHex, linkUrl }: EventForm): string | null {
  if (Object.values(overrides).some(Boolean) || accentHex || linkUrl.trim()) return null;
  return 'Choose a logo override, an accent color or an event link.';
}
/** What Brand's API would refuse in the open form, as far as the page can tell. */
const problems = computed(() => {
  const open = form.value;
  if (!open) return [];
  return [windowProblem(open), linkProblem(open), lookProblem(open)].filter((problem) => problem !== null);
});
/** Whether the form holds an event this person may send now. */
const canSubmit = computed(
  () =>
    canApprove.value &&
    !brand.busy.value &&
    Boolean(form.value?.name.trim() && form.value.startsAt && form.value.endsAt) &&
    problems.value.length === 0,
);
const canSave = computed(() => canSubmit.value && !overtaken.value);
/** The request the form saves; a new event names no revision. */
function toInput(event: EventForm): AppearanceInput {
  return {
    id: event.id,
    ...(event.revision === null ? {} : { expectedRevision: event.revision }),
    name: event.name,
    startsAt: fromTashkentTime(event.startsAt),
    endsAt: fromTashkentTime(event.endsAt),
    overrides: Object.fromEntries(Object.entries(event.overrides).filter(([, v]) => v)),
    accentHex: event.accentHex || null,
    note: event.note || null,
    linkLabel: event.linkLabel.trim() || null,
    linkUrl: event.linkUrl.trim() || null,
  };
}
async function save() {
  const open = form.value;
  if (!open || !canSave.value) return;
  const submitted = structuredClone(toRaw(open));
  saving.value = true;
  try {
    const acknowledged = await brand.saveAppearance(toInput(submitted));
    if (!acknowledged || form.value !== open) return;
    if (JSON.stringify(open) === JSON.stringify(submitted)) {
      form.value = null;
      return;
    }
    // What was typed while the save ran stays open, as an edit of the revision just saved.
    const { id, revision } = acknowledged;
    Object.assign(open, { id, revision });
    baseline.value = JSON.stringify({ ...submitted, id, revision });
  } finally {
    saving.value = false;
  }
}
function loadSaved() {
  if (stored.value) show(formOf(stored.value));
}
async function saveOver() {
  if (!form.value || !stored.value) return;
  form.value.revision = stored.value.revision;
  await save();
}
/** Turns an event that is gone into a new one holding the same text. */
function keepAsNew() {
  if (!form.value) return;
  form.value.id = null;
  form.value.revision = null;
}
async function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  // The upload belongs to the form and slot it starts from, whatever is open or picked when it ends.
  const target = form.value;
  const slot = uploadSlot.value;
  // A file chooser answered after the page closed or changed hands uploads nothing.
  if (!file || !target || !isStillOwned()) return;
  const version = await brand.upload(slot, file, `Event: ${target.name || 'unnamed'}`);
  if (version && form.value === target) target.overrides[slot] = version.id;
  if (fileInput.value) fileInput.value.value = '';
}
function state(a: BrandAppearance) {
  if (a.status === 'cancelled') return { label: 'cancelled', variant: 'neutral' } as const;
  if (Date.parse(a.endsAt) <= now.value) return { label: 'ended', variant: 'neutral' } as const;
  if (Date.parse(a.startsAt) <= now.value) return { label: 'active', variant: 'success' } as const;
  return { label: 'scheduled', variant: 'brand' } as const;
}
/** Whether an event can still be edited or cancelled. */
const isAhead = (a: BrandAppearance) => a.status === 'scheduled' && Date.parse(a.endsAt) > now.value;
/** Who scheduled the event and who saved or cancelled it since, as far as the row says. */
function people({ scheduledBy, updatedBy, updatedAt, revision, status }: BrandAppearance): string {
  const scheduled = scheduledBy?.name ? `Scheduled by ${scheduledBy.name}` : '';
  if (revision < 2 || !updatedBy?.name) return scheduled;
  const verb = status === 'cancelled' ? 'cancelled' : 'last changed';
  const since = `${verb} by ${updatedBy.name}, ${formatWhen(updatedAt)}`;
  return scheduled ? `${scheduled} · ${since}` : since.charAt(0).toUpperCase() + since.slice(1);
}
</script>

<template>
  <section class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="sr-only">Event appearances</h1>
        <p class="max-w-3xl text-sm text-muted-foreground">
          A temporary logo for Navruz, Ramadan or a collection week. During the set window, the stable logo addresses in
          every app show this file, then switch back automatically. The main wordmark is not redrawn.
        </p>
        <p v-if="lacksApproval" class="mt-2 text-sm text-muted-foreground">
          Scheduling, changing and cancelling events needs approval access.
        </p>
      </div>
      <Button tone="primary" :is-disabled="!canApprove" @click="startNew">
        <template #leading><Icon :icon="CalendarPlus" :size="15" /></template>
        New event
      </Button>
    </div>

    <Card
      v-if="form"
      v-bind="{ role: 'region', 'aria-labelledby': 'appearance-form-heading' }"
      radius="2xl"
      padding="xl"
    >
      <div class="flex items-start justify-between">
        <h2 id="appearance-form-heading" class="font-editorial text-2xl">{{ form.id ? form.name : 'New event' }}</h2>
        <Button variant="ghost" tone="neutral" shape="square" aria-label="Close" @click="openForm(null)">
          <Icon :icon="X" :size="16" />
        </Button>
      </div>
      <div v-if="overtaken" role="alert" class="mt-3 rounded-xl border border-warning/40 p-4 text-sm">
        <template v-if="overtaken === 'changed'">
          <p>{{ overtaker }} saved a newer version of this event while you were editing. Your edits are still here.</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" tone="neutral" :is-disabled="brand.busy.value" @click="loadSaved">
              Load the saved version
            </Button>
            <Button tone="primary" :is-disabled="!canSubmit" @click="saveOver">Save mine over it</Button>
          </div>
        </template>
        <template v-else>
          <p>
            {{ stored ? `${overtaker} cancelled this event while you were editing.` : 'This event no longer exists.' }}
            Your edits are still here.
          </p>
          <Button variant="outline" tone="neutral" class="mt-3" :is-disabled="!canApprove" @click="keepAsNew">
            Keep as a new event
          </Button>
        </template>
      </div>
      <div class="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Field label="Name" class="md:col-span-2"><TextInput v-model="form.name" name="name" /></Field>
        <Field label="Starts" helper="Tashkent time (UTC+5)">
          <DateTimeInput
            :model-value="wallClock(form.startsAt)"
            @update:model-value="form.startsAt = fromWallClock($event)"
            @invalid="redisplay('startsAt')"
          />
        </Field>
        <Field label="Ends" helper="Tashkent time (UTC+5)">
          <DateTimeInput
            :model-value="wallClock(form.endsAt)"
            @update:model-value="form.endsAt = fromWallClock($event)"
            @invalid="redisplay('endsAt')"
          />
        </Field>
      </div>
      <h3 class="mt-5 text-sm font-semibold">Logo overrides</h3>
      <div class="mt-2 grid gap-3 md:grid-cols-3">
        <Field v-for="slot in slots" :key="slot" :label="slotLabels[slot]!.label">
          <SelectPicker
            :model-value="form.overrides[slot] ?? ''"
            :options="[
              { itemKey: '', value: '', label: '— the released file' },
              ...brand
                .versionsFor(slot)
                .map((version) => ({ itemKey: version.id, value: version.id, label: version.fileName })),
            ]"
            @update:model-value="form.overrides[slot] = $event ?? ''"
          >
            <SelectPickerTrigger class="w-full" />
            <SelectPickerContent variant="glass-outline" class="z-[100] max-h-80 overflow-auto">
              <SelectPickerItem item-key="" label="— the released file" />
              <SelectPickerItem
                v-for="version in brand.versionsFor(slot)"
                :key="version.id"
                :item-key="version.id"
                :label="version.fileName"
              />
            </SelectPickerContent>
          </SelectPicker>
        </Field>
      </div>
      <div class="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span class="text-muted-foreground">Upload a file for the event:</span>
        <SelectPicker
          :model-value="uploadSlot"
          :options="slots.map((slot) => ({ itemKey: slot, value: slot, label: slotLabels[slot]!.label }))"
          @update:model-value="uploadSlot = $event ?? 'on-light'"
        >
          <SelectPickerTrigger class="w-44" v-bind="{ 'aria-label': 'Slot' }" />
          <SelectPickerContent variant="glass-outline" class="z-[100] max-h-80 overflow-auto">
            <SelectPickerItem v-for="slot in slots" :key="slot" :item-key="slot" :label="slotLabels[slot]!.label" />
          </SelectPickerContent>
        </SelectPicker>
        <Button
          variant="outline"
          tone="neutral"
          :is-disabled="!canEdit || brand.busy.value"
          @click="fileInput?.click()"
        >
          <template #leading><Icon :icon="Upload" :size="14" /></template>
          File
        </Button>
        <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" class="hidden" @change="onFile" />
      </div>
      <div class="mt-4 grid gap-4 md:grid-cols-[200px_1fr]">
        <Field label="Accent color (optional)">
          <div class="flex gap-2">
            <ColorPicker
              :model-value="form.accentHex || null"
              trigger-variant="swatch"
              v-bind="{ 'aria-label': 'Pick a color' }"
              @update:model-value="form.accentHex = $event ?? ''"
            />
            <ColorInput
              :model-value="form.accentHex || null"
              class="font-mono text-xs"
              placeholder="#1f7a4d"
              @update:model-value="form.accentHex = $event ?? ''"
            />
          </div>
        </Field>
        <Field label="Note"><TextInput v-model="form.note" /></Field>
      </div>
      <p class="mt-4 text-xs text-muted-foreground">
        Event link (optional): shown on the site as a badge beside the logo; the logo itself leads to the home page.
      </p>
      <div class="mt-2 grid gap-4 md:grid-cols-[240px_1fr]">
        <Field label="Badge text">
          <TextInput v-model="form.linkLabel" maxlength="60" placeholder="New collection" />
        </Field>
        <Field label="Link (https://)">
          <TextInput v-model="form.linkUrl" class="font-mono text-xs" placeholder="https://" />
        </Field>
      </div>
      <div aria-live="polite" class="mt-4 space-y-1 text-sm text-destructive">
        <p v-for="problem in problems" :key="problem">{{ problem }}</p>
      </div>
      <div class="mt-5 flex justify-end">
        <Button tone="primary" :is-disabled="!canSave" @click="save">Save</Button>
      </div>
    </Card>

    <ul class="space-y-3">
      <li v-for="a in list" :key="a.id">
        <Card radius="2xl" padding="xl" class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="font-editorial text-xl">
              {{ a.name }}
              <InertPill :variant="state(a).variant" size="sm" class="ml-2 align-middle">{{
                state(a).label
              }}</InertPill>
            </p>
            <p class="text-sm text-muted-foreground">
              {{ formatWhen(a.startsAt) }} — {{ formatWhen(a.endsAt) }} ·
              {{
                Object.keys(a.overrides)
                  .map((s) => slotLabels[s]?.label ?? s)
                  .join(', ') || (a.accentHex ? 'color only' : 'link only')
              }}<template v-if="a.linkUrl"> · badge: {{ a.linkLabel }}</template>
            </p>
            <p v-if="people(a)" class="text-xs text-muted-foreground">{{ people(a) }}</p>
          </div>
          <div v-if="isAhead(a)" class="flex gap-2">
            <Button variant="outline" tone="neutral" :is-disabled="!canApprove" @click="edit(a)">Edit</Button>
            <ConfirmPopover
              :title="`Cancel “${a.name}”?`"
              :description="
                state(a).label === 'active' ? 'Every app goes back to the released logos.' : 'It will not run.'
              "
              confirm-label="Cancel event"
              cancel-label="Keep event"
              tone="danger"
              placement="bottom-end"
              :is-disabled="!canApprove || brand.busy.value"
              @confirm="brand.cancelAppearance(a.id, a.revision)"
            >
              <Button variant="ghost" tone="danger" :is-disabled="!canApprove || brand.busy.value">Cancel</Button>
            </ConfirmPopover>
          </div>
        </Card>
      </li>
      <li v-if="brand.draft.value && !list.length">
        <Card radius="2xl" padding="2xl" class="text-center text-sm text-muted-foreground">No events yet.</Card>
      </li>
    </ul>

    <AlertModal
      :open="replacement !== null || blocker.state === BlockerState.Blocked"
      @update:open="(open) => open || keepEditing()"
    >
      <AlertModalContent :is-blurred="true" class="w-[min(32rem,calc(100vw-2rem))]">
        <ModalTitle class="text-xl font-semibold">
          {{ replacement ? 'Discard what you typed?' : 'Leave without saving?' }}
        </ModalTitle>
        <ModalDescription class="mt-3 leading-7 text-muted-foreground">
          Your event changes are not saved and will be lost.
        </ModalDescription>
        <div class="mt-6 flex justify-end gap-3">
          <Button variant="outline" tone="neutral" autofocus @click="keepEditing">Keep editing</Button>
          <Button tone="danger" @click="discard">{{ replacement ? 'Discard' : 'Leave' }}</Button>
        </div>
      </AlertModalContent>
    </AlertModal>
  </section>
</template>
