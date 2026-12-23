import { Temporal } from 'temporal-polyfill';
import type { EventModel, TrackedEventModel } from '@wod-sdk-beta/fe-events/contracts';
import {
  eventHarvestedAt,
  eventTitle,
  isEventWhenValue,
  readEventWhen,
  regionOfCountry,
  type EventWhenParts,
  type EventsLocale,
} from '@wod-sdk-beta/fe-events/kit';

import { readQueryText } from '@/domain/events/parsers/EventFilterQuery';
import { ocharoClosedStages, type EventStatus } from '@/domain/common/OcharoWorkflow';
import { ocharoRegions } from '@/domain/events/models/Events';

/** The views the calendar viewer offers, the same names as the fe sdk's `EventCalendarViewerView`. */
export const calendarViews = ['month', 'week', 'day', 'year', 'agenda'] as const;
export type CalendarView = (typeof calendarViews)[number];

/** The address keys of the calendar's view and focused day. */
export const calendarPlaceKeys: readonly string[] = ['view', 'day'];

/** The view and day an address names: the month view where it names none, no day where it names none. */
export function readCalendarPlace(query: Readonly<Record<string, unknown>>): {
  readonly view: CalendarView;
  readonly day: string | null;
} {
  const view = readQueryText(query.view);
  const day = readQueryText(query.day);
  return {
    view: calendarViews.find((known) => known === view) ?? 'month',
    day: isEventWhenValue(day, 'day') ? day : null,
  };
}

/** The query values of a view and day; the month view and today are the defaults and are left out. */
export function writeCalendarPlace(
  view: CalendarView,
  day: Temporal.PlainDate,
  today: Temporal.PlainDate,
): Readonly<Record<string, string | undefined>> {
  return { view: view === 'month' ? undefined : view, day: day.equals(today) ? undefined : day.toString() };
}

/** The occurrence, publication or first capture shown on the calendar. */
export type CalendarDateSort = 'starts' | 'added' | 'harvested';

/** The days one read covers, inclusive, as `YYYY-MM-DD`. */
export interface CalendarWindow {
  readonly from: string;
  readonly to: string;
}

/** Selects one date axis for an inclusive Calendar window. */
export interface CalendarDateFilter {
  readonly type: CalendarDateSort;
  readonly start: string;
  readonly end: string;
}

/** The days a view needs around the focused day; day, week and month all read the month's whole grid. */
export function calendarWindow(view: string, focus: Temporal.PlainDate): CalendarWindow {
  if (view === 'year')
    return {
      from: Temporal.PlainDate.from({ year: focus.year, month: 1, day: 1 }).toString(),
      to: Temporal.PlainDate.from({ year: focus.year, month: 12, day: 31 }).toString(),
    };
  if (view === 'agenda') return { from: focus.toString(), to: focus.add({ days: 31 }).toString() };
  const first = focus.with({ day: 1 });
  const last = focus.with({ day: focus.daysInMonth });
  return { from: first.subtract({ days: 7 }).toString(), to: last.add({ days: 14 }).toString() };
}

/** How the calendar sets an event apart by where Ocharo stands with it. */
export type CalendarTone = 'pursuing' | 'participating' | 'neutral';

/** Each stage as a tone: pursued, taken part in, or neutral. */
export const calendarTones: Readonly<Record<EventStatus, CalendarTone>> = {
  candidate: 'neutral',
  shortlisted: 'pursuing',
  applying: 'pursuing',
  applied: 'pursuing',
  confirmed: 'participating',
  attended: 'participating',
  skipped: 'neutral',
  rejected: 'neutral',
};

/** The background of each tone, from theme variables only, one the page's text reads on in both colour modes. */
export const calendarToneColors: Readonly<Record<CalendarTone, string>> = {
  pursuing: 'color-mix(in srgb, var(--color-primary) 55%, var(--color-card))',
  participating: 'var(--color-success-soft)',
  neutral: 'color-mix(in srgb, var(--color-info) 35%, var(--color-card))',
};

/** The stage an event without tracking reads as. */
export const untrackedStage: EventStatus = 'candidate';

/** The tone of a stage; a stage the table does not know (a workflow stored with others) reads as neutral. */
export function calendarTone(stage: string | null | undefined): CalendarTone {
  return calendarTones[(stage ?? untrackedStage) as EventStatus] ?? 'neutral';
}

/** One block on the calendar, shaped as the fe sdk's `EventCalendarViewerEvent`. */
export interface EventsCalendarEntry {
  readonly id: string;
  /** The title in the reader's language; absent for an event with none, which the calendar names itself. */
  readonly title: string | undefined;
  readonly start: Temporal.ZonedDateTime;
  /** Exclusive for an all-day entry: midnight after its last day. */
  readonly end: Temporal.ZonedDateTime;
  readonly isAllDay: boolean;
  readonly color: string;
}

/** How to place the events: the reader's language and the time zone the calendar shows. */
export interface EventsCalendarOptions {
  readonly locale: EventsLocale;
  /** The browser's IANA time zone. */
  readonly zone: string;
  readonly sort?: CalendarDateSort;
}

/** The instant used by the tracking feed's publication and harvest sort, in the displayed zone. */
export function calendarReportTime(
  event: EventModel,
  sort: Exclude<CalendarDateSort, 'starts'>,
  zone: string,
): Temporal.ZonedDateTime | null {
  const time = sort === 'added' ? Date.parse(event.publishedAtUtc ?? '') : (eventHarvestedAt(event)?.getTime() ?? NaN);
  return Number.isFinite(time) ? Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(zone) : null;
}

const plainDate = (parts: EventWhenParts) =>
  Temporal.PlainDate.from({ year: parts.year, month: (parts.month ?? 0) + 1, day: parts.day ?? 1 });
const plainDateTime = (parts: EventWhenParts) =>
  Temporal.PlainDateTime.from({
    year: parts.year,
    month: (parts.month ?? 0) + 1,
    day: parts.day ?? 1,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
  });

/** The event's own zone when the browser knows it, else the zone shown. */
function eventZone(named: string | null | undefined, shown: string): string {
  if (!named?.trim()) return shown;
  try {
    Temporal.Now.zonedDateTimeISO(named.trim());
    return named.trim();
  } catch {
    return shown;
  }
}

/** Places an event on the days or times it names; `null` for one known only to its month or year. */
function place(
  event: TrackedEventModel['event'],
  zone: string,
): Pick<EventsCalendarEntry, 'start' | 'end' | 'isAllDay'> | null {
  const start = readEventWhen(event.facts.starts);
  if (!start || start.day === undefined) return null;
  const end = readEventWhen(event.facts.ends);
  const endsOnADay = end !== null && end.day !== undefined;
  if (start.precision === 'minute') {
    const inZone = eventZone(event.facts.timeZone, zone);
    const from = plainDateTime(start).toZonedDateTime(inZone);
    let to = from;
    if (end && endsOnADay) {
      const closes =
        end.precision === 'minute'
          ? plainDateTime(end).toZonedDateTime(inZone)
          : plainDate(end).add({ days: 1 }).toZonedDateTime(inZone);
      if (Temporal.ZonedDateTime.compare(closes, from) > 0) to = closes;
    }
    return { start: from.withTimeZone(zone), end: to.withTimeZone(zone), isAllDay: false };
  }
  const first = plainDate(start);
  let last = first;
  if (end && endsOnADay && Temporal.PlainDate.compare(plainDate(end), first) > 0) last = plainDate(end);
  return {
    start: first.toZonedDateTime(zone),
    end: last.add({ days: 1 }).toZonedDateTime(zone),
    isAllDay: true,
  };
}

/** One tracked event as a block, coloured by its stage; `null` for a closed stage or no known day. */
export function ocharoCalendarEntry(
  item: TrackedEventModel,
  options: EventsCalendarOptions,
): EventsCalendarEntry | null {
  const stage = item.tracking?.stage ?? untrackedStage;
  if ((ocharoClosedStages as readonly string[]).includes(stage)) return null;
  const sort = options.sort ?? 'starts';
  const reported = sort === 'starts' ? null : calendarReportTime(item.event, sort, options.zone);
  const placed =
    sort === 'starts'
      ? place(item.event, options.zone)
      : reported && { start: reported, end: reported, isAllDay: false };
  if (!placed) return null;
  return {
    id: item.event.id,
    title: eventTitle(item.event.facts, options.locale) || undefined,
    ...placed,
    color: calendarToneColors[calendarTone(stage)],
  };
}

const regions = ocharoRegions();

/** The key of the region an event's country belongs to; `null` for an event with no country. */
export function calendarScope(item: TrackedEventModel): string | null {
  return regionOfCountry(item.event.facts.place?.country, regions)?.key ?? null;
}
