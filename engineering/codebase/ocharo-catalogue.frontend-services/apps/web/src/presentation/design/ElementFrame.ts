import { ElementBounds, type NumberBounds } from '../../domain/design/DesignBounds';
import type { DesignElement } from '../../domain/design/EditorModels';

/** Represents where an element sits on its page, in millimetres. */
export type ElementFrame = Pick<DesignElement, 'x' | 'y' | 'width' | 'height'>;

function clamp(value: number, { min, max }: NumberBounds): number {
  return Math.max(min, Math.min(max, value));
}

function toRadians(degrees = 0): number {
  return (degrees * Math.PI) / 180;
}

/** Moves a frame, holding it inside the model's range. */
export function moveFrame({ x, y, width, height }: ElementFrame, dx: number, dy: number): ElementFrame {
  return { x: clamp(x + dx, ElementBounds.x), y: clamp(y + dy, ElementBounds.y), width, height };
}

/** Turns a distance on the page into one along a rotated element's own sides. */
export function toElementDistance(dx: number, dy: number, rotation?: number): { width: number; height: number } {
  const angle = -toRadians(rotation);
  return { width: dx * Math.cos(angle) - dy * Math.sin(angle), height: dx * Math.sin(angle) + dy * Math.cos(angle) };
}

/** Resizes a frame from its bottom right corner; the opposite corner stays put, also on a rotated element. */
export function resizeFrame(
  source: ElementFrame & Pick<DesignElement, 'rotation'>,
  by: { readonly width: number; readonly height: number },
  hasFixedRatio = false,
): ElementFrame {
  const width = clamp(source.width + by.width, ElementBounds.width);
  const height = clamp(
    hasFixedRatio ? (width * source.height) / source.width : source.height + by.height,
    ElementBounds.height,
  );
  const angle = toRadians(source.rotation);
  const dw = width - source.width,
    dh = height - source.height;
  return {
    x: clamp(source.x + (dw * (Math.cos(angle) - 1) - dh * Math.sin(angle)) / 2, ElementBounds.x),
    y: clamp(source.y + (dw * Math.sin(angle) + dh * (Math.cos(angle) - 1)) / 2, ElementBounds.y),
    width,
    height,
  };
}
