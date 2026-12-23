import { Temporal } from 'temporal-polyfill';

/** The zone event times are typed and listed in, whatever zone the browser is in. */
const TashkentZone = 'Asia/Tashkent';
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The Tashkent wall clock, `YYYY-MM-DDTHH:mm`, of an ISO moment. */
export function toTashkentTime(moment: string): string {
  return Temporal.Instant.from(moment)
    .toZonedDateTimeISO(TashkentZone)
    .toPlainDateTime()
    .toString({ smallestUnit: 'minute' });
}

/** The ISO moment of a Tashkent wall-clock time. */
export function fromTashkentTime(wallClock: string): string {
  return Temporal.PlainDateTime.from(wallClock).toZonedDateTime(TashkentZone).toInstant().toString();
}

/** Tashkent wall-clock label such as `28 Sep 2026 · 19:08`, the same in every browser. */
export function formatWhen(value: string | Date | null | undefined, withTime = true): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TashkentZone,
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const day = `${part('day')} ${months[Number(part('month')) - 1]} ${part('year')}`;
  return withTime ? `${day} · ${part('hour')}:${part('minute')}` : day;
}
