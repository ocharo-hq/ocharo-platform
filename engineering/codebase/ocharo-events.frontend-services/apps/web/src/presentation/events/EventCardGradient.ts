import type { EventModel } from '@wow-two-beta/fe-events/contracts';

const highlightTones = ['primary', 'primary', 'info', 'accent', 'warning'] as const;

/** Vary the brand washes by event so edits and reordering keep the same artwork. */
export function eventDateTileBackground(event: Pick<EventModel, 'id'>): string {
  let seed = 2166136261;
  for (const character of event.id) {
    seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  }

  const tone = highlightTones[(seed >>> 0) % highlightTones.length] ?? 'primary';
  const angle = (seed >>> 16) % 360;
  const x = (seed & 1 ? 72 : 8) + ((seed >>> 2) % 21);
  const y = 8 + ((seed >>> 9) % 46);
  const highlight = `color-mix(in oklab, var(--color-${tone}) 24%, var(--color-${tone}-soft))`;
  const base = 'color-mix(in oklab, var(--color-primary) 10%, var(--color-primary-soft))';

  return [
    `radial-gradient(ellipse 72% 62% at ${x}% ${y}%, ${highlight}, transparent 80%)`,
    `linear-gradient(${angle}deg, ${base}, var(--color-muted))`,
  ].join(', ');
}
