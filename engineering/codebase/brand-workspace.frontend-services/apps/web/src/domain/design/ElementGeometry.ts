import type { DesignElement } from '../common/models/EditorModels';

/** The millimetres an element may sit at and measure; the smallest size keeps it easy to grab. */
export const ElementLimits = { minPosition: -1000, maxPosition: 1000, minSize: 0.5, maxSize: 2000 } as const;

const within = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const position = (value: number) => within(value, ElementLimits.minPosition, ElementLimits.maxPosition);
const size = (value: number) => within(value, ElementLimits.minSize, ElementLimits.maxSize);

/** Moves an element by page millimetres. */
export function moveElement(element: DesignElement, dx: number, dy: number): DesignElement {
  return { ...element, x: position(element.x + dx), y: position(element.y + dy) };
}
/** Resizes an element along its own axes; its first corner stays where it is, rotated or not. */
export function resizeElement(
  element: DesignElement,
  dWidth: number,
  dHeight: number,
  keepProportions = false,
): DesignElement {
  const width = size(element.width + dWidth),
    height = size(keepProportions ? (width * element.height) / element.width : element.height + dHeight),
    angle = ((element.rotation ?? 0) * Math.PI) / 180,
    dw = width - element.width,
    dh = height - element.height;
  return {
    ...element,
    width,
    height,
    x: position(element.x + (dw * (Math.cos(angle) - 1) - dh * Math.sin(angle)) / 2),
    y: position(element.y + (dw * Math.sin(angle) + dh * (Math.cos(angle) - 1)) / 2),
  };
}
