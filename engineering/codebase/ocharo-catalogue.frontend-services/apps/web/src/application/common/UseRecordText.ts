import { formatWhen } from '../../domain/catalogue/UzDates';
import type { CataloguePerson } from '../../domain/shared/CataloguePerson';
import { useUiLocale } from '../shared/UseUiLocale';

/** Provides access to the wording of who saved or published something, and when, for every history. */
export function useRecordText() {
  const { t, uiLocale } = useUiLocale();

  return {
    /** Names the person of a record, or the host; a record from before people were kept says that nobody is known. */
    who(person: CataloguePerson | null, isMadeBySystem = false): string {
      if (isMadeBySystem) return t('the system');
      if (!person) return t('unknown');
      return person.name ?? t('a member without a name');
    },

    /** Formats a stored time on Tashkent's clock, as the operators read it. */
    when(value: string): string {
      if (uiLocale.value === 'uz') return formatWhen(value);
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) return '—';
      return new Intl.DateTimeFormat(uiLocale.value === 'ru' ? 'ru-RU' : 'en-GB', {
        timeZone: 'Asia/Tashkent',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(date);
    },
  };
}
