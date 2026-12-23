<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch, type CSSProperties } from 'vue';
import { Key } from '@wod-sdk-beta/fe/foundation/dom';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { isSameContent, type DesignElement, type DesignPage } from '../../domain/design/EditorModels';
import { moveFrame, resizeFrame, toElementDistance, type ElementFrame } from './ElementFrame';
import { ElementTypeLabels } from './UsePageElements';

/** Defines props for the canvas of one page. */
interface DesignCanvasProps {
  readonly page: DesignPage;
  readonly selectedId?: string | null;
  /** Whether elements can be changed now; they can be selected either way. */
  readonly editable?: boolean;
  readonly scale?: number;
}
type GestureMode = 'move' | 'resize';
/** Represents the one pointer that moves or resizes an element. */
interface Gesture {
  readonly pointer: number;
  readonly target: HTMLElement;
  readonly page: DesignPage;
  readonly x: number;
  readonly y: number;
  readonly mmX: number;
  readonly mmY: number;
  readonly original: DesignElement;
  readonly mode: GestureMode;
  changed: boolean;
}

/** Renders a page whose elements are selected, moved, resized, layered and removed by pointer or by keyboard. */
defineOptions({ name: 'DesignCanvas' });
/** How far one arrow key press goes, plain and with Shift (mm). @internal */
const KeyboardStepMm = { fine: 0.5, coarse: 5 };
/** How far a pointer travels before it counts as a drag (mm). @internal */
const DragThresholdMm = 0.05;
/** How much of a text element's copy its spoken name reads. @internal */
const SpokenTextLength = 80;
/** The direction of each arrow key. @internal */
const ArrowDirections: Readonly<Record<string, readonly [x: number, y: number]>> = {
  [Key.ArrowLeft]: [-1, 0],
  [Key.ArrowRight]: [1, 0],
  [Key.ArrowUp]: [0, -1],
  [Key.ArrowDown]: [0, 1],
};
/** The layer step of each bracket key, by its place on the keyboard. @internal */
const LayerSteps: Readonly<Record<string, number>> = { BracketRight: 1, BracketLeft: -1 };
const props = withDefaults(defineProps<DesignCanvasProps>(), { selectedId: null, editable: false, scale: 1 });
const emit = defineEmits<{
  select: [id: string | null];
  /** A finished drag, or one key press; presses sharing a `field` belong to one undo step. */
  change: [id: string, frame: ElementFrame, field?: string];
  remove: [id: string];
  reorder: [id: string, delta: number];
}>();
const { t } = useUiLocale();
const surface = useTemplateRef<HTMLElement>('surface');
const preview = shallowRef<DesignElement | null>(null);
const dimensions = ref<Record<string, { width: number; height: number }>>({});
const elements = computed(() =>
  props.page.elements.map((element) => (element.id === preview.value?.id ? preview.value : element)),
);
const selected = computed(() => elements.value.find((element) => element.id === props.selectedId));
/** The one element Tab stops at; the keys below reach the others. */
const tabStopId = computed(() => selected.value?.id ?? elements.value[0]?.id);
let gesture: Gesture | undefined;
watch(
  () => [props.page, props.editable],
  () => {
    if (!canContinue()) cancel();
  },
);
defineExpose({ focusElement });

function frame(element: DesignElement): CSSProperties {
  return {
    left: `${(element.x / props.page.width) * 100}%`,
    top: `${(element.y / props.page.height) * 100}%`,
    width: `${(element.width / props.page.width) * 100}%`,
    height: `${(element.height / props.page.height) * 100}%`,
    transform: `rotate(${element.rotation ?? 0}deg)`,
    opacity: element.opacity ?? 1,
    pointerEvents: element.opacity === 0 ? 'none' : undefined,
    borderRadius: `${((element.radius ?? 0) / props.page.width) * 100}cqw`,
    background: element.background ?? (element.type === 'shape' ? (element.color ?? '#FFFFFF') : undefined),
    color: element.color ?? '#292922',
    '--element-border': element.borderWidth
      ? `inset 0 0 0 ${(element.borderWidth / props.page.width) * 100}cqw ${element.borderColor ?? '#000000'}`
      : 'none',
  };
}
function typography(element: DesignElement): CSSProperties {
  return {
    fontFamily: element.fontFamily === 'serif' ? 'Georgia, Times New Roman, serif' : 'Arial, sans-serif',
    fontSize: `${((element.fontSize ?? 3) / props.page.width) * 100}cqw`,
    fontWeight: element.fontWeight ?? 'normal',
    lineHeight: element.lineHeight ?? 1.2,
    letterSpacing: `${((element.letterSpacing ?? 0) / props.page.width) * 100}cqw`,
    textAlign: element.align ?? (element.direction === 'rtl' ? 'right' : 'left'),
    direction: element.direction ?? 'ltr',
  };
}
function imageStyle(element: DesignElement): CSSProperties {
  const natural = dimensions.value[element.src ?? ''];
  if (!natural)
    return {
      width: '100%',
      height: '100%',
      objectFit: element.fit ?? 'cover',
      objectPosition: `${element.cropX ?? 50}% ${element.cropY ?? 50}%`,
    };
  const factor =
    (element.fit === 'contain' ? Math.min : Math.max)(element.width / natural.width, element.height / natural.height) *
    (element.zoom ?? 1);
  const width = natural.width * factor,
    height = natural.height * factor;
  return {
    width: `${(width / element.width) * 100}%`,
    height: `${(height / element.height) * 100}%`,
    left: `${((element.width - width) * (element.cropX ?? 50)) / element.width}%`,
    top: `${((element.height - height) * (element.cropY ?? 50)) / element.height}%`,
  };
}
function loaded(event: Event, source?: string): void {
  const image = event.target as HTMLImageElement;
  if (source && image.naturalWidth)
    dimensions.value[source] = { width: image.naturalWidth, height: image.naturalHeight };
}
function spokenName(element: DesignElement): string {
  const name = `${element.label}, ${t(ElementTypeLabels[element.type])}`;
  const text = element.text ? `: ${element.text.slice(0, SpokenTextLength)}` : '';
  return `${name}${text}${element.locked ? `, ${t('locked')}` : ''}`;
}

/** Focuses an element, which also selects it. */
function focusElement(id: string, options?: Parameters<HTMLElement['focus']>[0]): void {
  const nodes = surface.value?.querySelectorAll<HTMLElement>('[data-element-id]') ?? [];
  [...nodes].find((node) => node.dataset.elementId === id)?.focus(options);
}
function select(id: string | null): void {
  if (id !== props.selectedId) emit('select', id);
}

// ── Pointer ──

/** Selects the pressed element and starts the one gesture; other pointers are ignored until it ends. */
function start(event: PointerEvent, element: DesignElement, mode: GestureMode): void {
  if (gesture || event.button !== 0 || !surface.value) return;
  // A finger on an element that is not selected scrolls the page, or selects by the tap's click.
  if (event.pointerType === 'touch' && element.id !== props.selectedId) return;
  // The focus moves first, so a field being edited commits to its own element.
  focusElement(element.id, { preventScroll: true });
  select(element.id);
  if (!props.editable || element.locked) return;
  event.preventDefault();
  const bounds = surface.value.getBoundingClientRect();
  const target = event.currentTarget as HTMLElement;
  gesture = {
    pointer: event.pointerId,
    target,
    page: props.page,
    x: event.clientX,
    y: event.clientY,
    mmX: props.page.width / bounds.width,
    mmY: props.page.height / bounds.height,
    original: element,
    mode,
    changed: false,
  };
  target.setPointerCapture(event.pointerId);
}
function move(event: PointerEvent): void {
  if (gesture?.pointer !== event.pointerId) return;
  const { original, mode } = gesture;
  const dx = (event.clientX - gesture.x) * gesture.mmX,
    dy = (event.clientY - gesture.y) * gesture.mmY;
  const frame =
    mode === 'move'
      ? moveFrame(original, dx, dy)
      : resizeFrame(original, toElementDistance(dx, dy, original.rotation), event.shiftKey);
  preview.value = { ...original, ...frame };
  gesture.changed = Math.abs(dx) + Math.abs(dy) > DragThresholdMm;
}
/** Whether the gesture still fits the page: another field's edit may land while it runs, its own element's may not. */
function canContinue(): boolean {
  if (!gesture || !props.editable) return false;
  const { page, original } = gesture;
  const { id, width, height, elements: current } = props.page;
  return (
    id === page.id &&
    width === page.width &&
    height === page.height &&
    isSameContent(
      current.find((element) => element.id === original.id),
      original,
    )
  );
}
/** Drops the running gesture and what it shows. */
function cancel(): void {
  const current = gesture;
  gesture = undefined;
  preview.value = null;
  if (current?.target.hasPointerCapture(current.pointer)) current.target.releasePointerCapture(current.pointer);
}
function finish(event: PointerEvent): void {
  if (gesture?.pointer !== event.pointerId) return;
  const { changed } = gesture;
  const result = preview.value;
  cancel();
  if (!changed || !result) return;
  const { id, x, y, width, height } = result;
  emit('change', id, { x, y, width, height });
}
function abort(event: PointerEvent): void {
  if (gesture?.pointer === event.pointerId) cancel();
}
/** Clears the selection on the empty page; a finger clears it with the tap's click, since a press may be a scroll. */
function clear(event: Event): void {
  const isTouchPress = event.type === 'pointerdown' && (event as PointerEvent).pointerType === 'touch';
  if (gesture || isTouchPress) return;
  // The focus moves first, so a field being edited commits before the selection takes it away.
  surface.value?.focus({ preventScroll: true });
  select(null);
}

// ── Keyboard ──

/** Focuses the element a navigation key leads to; answers whether the key was one. */
function navigate(key: string): boolean {
  const list = elements.value;
  const index = list.findIndex((element) => element.id === props.selectedId);
  const targets: Readonly<Record<string, number>> = {
    [Key.PageDown]: Math.min(index + 1, list.length - 1),
    [Key.PageUp]: Math.max(index - 1, 0),
    [Key.Home]: 0,
    [Key.End]: list.length - 1,
  };
  const target = targets[key];
  if (target === undefined) return false;
  const next = list[target];
  if (next) focusElement(next.id);
  return true;
}
async function remove(id: string): Promise<void> {
  emit('remove', id);
  await nextTick();
  if (!elements.value.some((element) => element.id === id)) surface.value?.focus({ preventScroll: true });
}
async function reorder(id: string, delta: number): Promise<void> {
  emit('reorder', id, delta);
  await nextTick();
  focusElement(id, { preventScroll: true });
}
/** Changes the selected element with a key; answers whether the key does so. */
function edit(event: KeyboardEvent, element: DesignElement): boolean {
  const direction = ArrowDirections[event.key];
  if (direction) {
    const step = event.shiftKey ? KeyboardStepMm.coarse : KeyboardStepMm.fine;
    const dx = direction[0] * step,
      dy = direction[1] * step;
    const { id } = element;
    if (event.altKey) emit('change', id, resizeFrame(element, { width: dx, height: dy }), 'size');
    else emit('change', id, moveFrame(element, dx, dy), 'position');
    return true;
  }
  if (event.altKey) return false;
  if (event.key === Key.Delete || event.key === Key.Backspace) {
    void remove(element.id);
    return true;
  }
  const layerStep = LayerSteps[event.code];
  if (layerStep) void reorder(element.id, layerStep);
  return !!layerStep;
}
function keyboard(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey) return;
  if (event.key === Key.Escape) {
    if (gesture) return cancel();
    if (!selected.value) return;
    surface.value?.focus({ preventScroll: true });
    select(null);
    return;
  }
  const element = selected.value;
  const isHandled =
    (!event.altKey && navigate(event.key)) ||
    (!!element && !element.locked && !gesture && props.editable && edit(event, element));
  if (isHandled) event.preventDefault();
}
</script>

<template>
  <div
    ref="surface"
    class="design-canvas"
    :style="{
      width: `${props.scale * 100}%`,
      aspectRatio: `${props.page.width} / ${props.page.height}`,
      background: props.page.background,
    }"
    tabindex="-1"
    role="group"
    :aria-label="t('{title} design canvas', { title: props.page.title })"
    @pointerdown.self="clear"
    @click.self="clear"
    @pointermove="move"
    @pointerup="finish"
    @pointercancel="abort"
    @keydown="keyboard"
  >
    <div class="design-canvas-clip" @pointerdown.self="clear" @click.self="clear">
      <div
        v-for="element in elements"
        :key="element.id"
        class="design-element"
        :class="{
          'is-text': element.type === 'text',
          'is-image': element.type === 'image',
          'is-locked': element.locked,
          'is-selected': element.id === props.selectedId,
        }"
        :style="[frame(element), element.type === 'text' ? typography(element) : {}]"
        v-bind="{ 'data-element-id': element.id }"
        :tabindex="element.id === tabStopId ? 0 : -1"
        role="button"
        :aria-pressed="element.id === props.selectedId"
        :aria-label="spokenName(element)"
        :title="element.label"
        @focus="select(element.id)"
        @click="select(element.id)"
        @pointerdown="start($event, element, 'move')"
      >
        <img
          v-if="element.type === 'image'"
          :src="element.src"
          :style="imageStyle(element)"
          alt=""
          draggable="false"
          @load="loaded($event, element.src)"
        />
        <template v-else-if="element.type === 'text'">{{ element.text }}</template>
      </div>
    </div>
    <div
      v-if="selected"
      class="design-selection"
      :style="{ ...frame(selected), opacity: 1, background: 'transparent', boxShadow: undefined }"
      aria-hidden="true"
    >
      <span class="design-selection-label">{{ selected.label }}</span>
      <!-- A pointer's handle only: the keyboard resizes from the element itself. -->
      <span
        v-if="props.editable && !selected.locked"
        class="design-resize"
        @pointerdown="start($event, selected, 'resize')"
      />
    </div>
  </div>
</template>

<style scoped>
.design-canvas {
  container-type: inline-size;
  position: relative;
  flex-shrink: 0;
  max-width: 100%;
  box-shadow: 0 12px 36px #21180e26;
  outline: none;
}
.design-canvas:focus-visible {
  outline: 3px solid var(--color-ring);
  outline-offset: 3px;
}
.design-canvas-clip {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.design-element {
  position: absolute;
  box-sizing: border-box;
  transform-origin: center;
  cursor: move;
  user-select: none;
  outline: none;
}
.design-element.is-locked {
  cursor: default;
}
/* Only the selected element keeps a finger's drag; anywhere else on the page it scrolls. */
.design-element.is-selected:not(.is-locked) {
  touch-action: none;
}
.design-element::after {
  content: '';
  position: absolute;
  inset: 0;
  box-shadow: var(--element-border);
  border-radius: inherit;
  pointer-events: none;
}
.design-element.is-image {
  overflow: hidden;
}
.design-element img {
  position: absolute;
  display: block;
  max-width: none;
  user-select: none;
  pointer-events: none;
}
.design-element.is-text {
  white-space: pre-wrap;
  overflow-wrap: normal;
  overflow: hidden;
}
.design-selection {
  position: absolute;
  outline: 1.5px solid #756b50;
  pointer-events: none;
  z-index: 1;
}
/* The ring is drawn here because the page clips the element's own. */
.design-canvas-clip:has(.design-element:focus-visible) ~ .design-selection {
  outline: 3px solid var(--color-ring);
  outline-offset: 2px;
  box-shadow: 0 0 0 2px #fff;
}
.design-selection-label {
  position: absolute;
  left: -1px;
  bottom: 100%;
  margin-bottom: 4px;
  max-width: 210px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 3px 6px;
  border-radius: 3px;
  color: white;
  background: #514a37;
  font:
    10px/1.3 Arial,
    sans-serif;
}
.design-resize {
  position: absolute;
  width: 24px;
  height: 24px;
  right: -12px;
  bottom: -12px;
  pointer-events: auto;
  cursor: nwse-resize;
  touch-action: none;
}
.design-resize::before {
  content: '';
  position: absolute;
  top: 6px;
  left: 6px;
  width: 12px;
  height: 12px;
  box-sizing: border-box;
  background: #fff;
  border: 2px solid #756b50;
  border-radius: 2px;
}
/* A finger's target reaches 44 px outwards, so a small element can still be dragged by its body. */
@media (any-pointer: coarse) {
  .design-resize {
    width: 44px;
    height: 44px;
    right: -38px;
    bottom: -38px;
  }
  .design-resize::before {
    top: 0;
    left: 0;
  }
}
</style>
