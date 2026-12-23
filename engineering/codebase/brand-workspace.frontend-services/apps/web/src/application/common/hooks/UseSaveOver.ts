import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { Result } from '@wod-sdk-beta/fe/foundation/results';

import { formatDeskDate } from '@/domain/common/DeskDates';
import { readNewerRevision, type NewerRevision, type RevisionAuthor } from '@/domain/common/NewerRevision';
import type { TextDifference } from '@/domain/common/TextDifferences';

import type { AccessControls } from './UseAccess';
import { requestConfirmation } from './UseFeedback';
import { useUiLocale } from './UseUiLocale';

/** One save of a text over a record that others save too. */
export interface TextSave<T> {
  /** The revision the text was typed over; `null` when the record was not saved yet. */
  readonly revision: number | null;
  /** Saves the text as the revision after the one named. */
  readonly send: (revision: number | null) => Promise<Result<T, ApiFailure>>;
  readonly readNewest: () => Promise<Result<T, ApiFailure>>;
  /** What saving the text changes in the newest revision. */
  readonly differences: (newest: T) => readonly TextDifference[];
}

/** Saves texts over newer revisions, once the person who typed them agrees to each. */
export function useSaveOver(access: AccessControls) {
  const { t, uiLocale } = useUiLocale();

  function describeAuthor({ personId, person, revisions, lastRevision, lastSavedAtUtc }: RevisionAuthor): string {
    const name = personId === access.session.value?.user?.id ? t('You') : (person ?? t('Somebody'));
    const saves =
      revisions > 1
        ? t('{count} revisions, the last one {revision}', { count: revisions, revision: lastRevision })
        : t('revision {revision}', { revision: lastRevision });
    return `${name} · ${saves} · ${formatDeskDate(lastSavedAtUtc, uiLocale.value)}`;
  }
  function describeDifference(difference: TextDifference, revision: number): string {
    const name = difference.isProduct ? difference.name : t(difference.name);
    if (difference.onlyIn === 'text') return t('{name}, not in revision {revision}', { name, revision });
    if (difference.onlyIn === 'revision') return t('{name}, only in revision {revision}', { name, revision });
    return name;
  }
  function ask({ currentRevision, savedSince }: NewerRevision, differences: readonly TextDifference[]) {
    const revision = currentRevision;
    return requestConfirmation(
      t('Save your text over revision {revision}? Where the two differ, your text stays.', { revision }),
      {
        title: t('Revision {revision} is newer than your text', { revision }),
        confirmLabel: t('Save over revision {revision}', { revision }),
        cancelLabel: t('Keep my text unsaved'),
        lists: [
          { label: t('Saved since your text was typed'), items: savedSince.map(describeAuthor) },
          {
            label: t('Where it differs from your text'),
            items: differences.map((difference) => describeDifference(difference, revision)),
          },
        ].filter(({ items }) => items.length > 0),
      },
    );
  }
  /** Saves a text; every newer revision it was not typed over is asked about first, and `null` means a no. */
  async function saveOver<T>(save: TextSave<T>): Promise<Result<T, ApiFailure> | null> {
    let { revision } = save;
    for (;;) {
      const answer = await save.send(revision);
      const newer = answer.ok ? null : readNewerRevision(answer.failure.problem);
      if (!newer) return answer;
      const newest = await save.readNewest();
      if (!newest.ok) return newest;
      const differences = save.differences(newest.value);
      // A save whose answer was lost: the newest revision holds this very text.
      if (!differences.length) return newest;
      if (!(await ask(newer, differences))) return null;
      revision = newer.currentRevision;
    }
  }
  return { saveOver };
}
