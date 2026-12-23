import { EventsRoutes, type EventImage, type EventModel } from '@wod-sdk-beta/fe-events/contracts';

import { eventsApiPrefix } from '../models/Events';

/** The route that redirects to the stored copy of one image of an event, under the Events mirror's prefix. */
export function eventImagePath(apiPrefix: string, event: Pick<EventModel, 'id' | 'catalog'>, index: number): string {
  return `${apiPrefix}/${EventsRoutes.event(event.catalog, event.id)}/images/${index}`;
}

const hasStoredCopy = (image: EventImage): boolean => typeof image.fileRef === 'string' && image.fileRef.trim() !== '';

/** The kit's `imageSrc` resolver: the absolute route of an image's stored copy, `null` for one without. */
export function storedImageSrc(
  organizationId: string,
  origin: string = window.location.origin,
): (event: EventModel, image: EventImage, index: number) => string | null {
  const prefix = eventsApiPrefix(organizationId);
  return (event, image, index) =>
    hasStoredCopy(image) ? new URL(eventImagePath(prefix, event, index), origin).href : null;
}
