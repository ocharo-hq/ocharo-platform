import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { Result } from '@wod-sdk-beta/fe/foundation/results';

import { formatDeskDate } from '@/domain/common/DeskDates';
import { readNewerRevision, type NewerRevision, type RevisionAuthor } from '@/domain/common/NewerRevision';
import type { TextDifference } from '@/domain/common/TextDifferences';

import type { AccessControls } from './UseAccess';
import { requestConfirmation } from './UseFeedback';
import { handOverTyping } from './UseTypingHandover';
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
  /** Nothing was changed in the text since its revision was read. */
  readonly isUntouched?: () => boolean;
  /** The text was discarded while the save waited, so it is neither asked about nor saved. */
  readonly isDiscarded?: () => boolean;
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
    return difference.onlyIn === 'text' ? t('{name}, not in revision {revision}', { name, revision }) : name;
  }
  function describeRemoval({ name, isProduct, isCollection, images, lost }: TextDifference): string {
    if (lost?.length) {
      const values = lost.map((value) => t(value));
      if (images) values.push(t('images: {count}', { count: images }));
      return `${isProduct ? name : t(name)}: ${values.join(', ')}`;
    }
    if (images)
      return isProduct
        ? t('{name}, images: {count}', { name, count: images })
        : t('Images: {count}', { count: images });
    if (isCollection) return t('{name}, a collection', { name });
    return isProduct ? name : t(name);
  }
  /** The wording of the question: of a text somebody typed, or of one still as it was read. */
  function wordingOf(revision: number, isUntouched: boolean) {
    return isUntouched
      ? {
          message: t(
            'You have not changed this draft. Save the older text on screen over revision {revision}? It replaces what was saved since.',
            { revision },
          ),
          title: t('Revision {revision} is newer than the draft on screen', { revision }),
          cancelLabel: t('Keep revision {revision}', { revision }),
          savedLabel: t('Saved since the text on screen'),
          differsLabel: t('Where revision {revision} differs from the text on screen', { revision }),
        }
      : {
          message: t('Save your text over revision {revision}? Where the two differ, your text stays.', { revision }),
          title: t('Revision {revision} is newer than your text', { revision }),
          cancelLabel: t('Keep my text unsaved'),
          savedLabel: t('Saved since your text was typed'),
          differsLabel: t('Where it differs from your text'),
        };
  }
  /** Asks about one newer revision; what the save removes is listed first, and no part is left out. */
  function ask(
    { currentRevision: revision, savedSince }: NewerRevision,
    differences: readonly TextDifference[],
    { isUntouched, isAskedAgain }: { isUntouched: boolean; isAskedAgain: boolean },
  ) {
    const { message, title, cancelLabel, savedLabel, differsLabel } = wordingOf(revision, isUntouched);
    const isRemoval = ({ onlyIn }: TextDifference) => onlyIn === 'revision';
    return requestConfirmation(message, {
      title,
      cancelLabel,
      isAskedAgain,
      confirmLabel: t('Save over revision {revision}', { revision }),
      lists: [
        {
          label: t('Removed by saving over revision {revision}', { revision }),
          items: differences.filter(isRemoval).map(describeRemoval),
          isWhole: true,
        },
        { label: savedLabel, items: savedSince.map(describeAuthor) },
        {
          label: differsLabel,
          items: differences
            .filter((difference) => !isRemoval(difference))
            .map((difference) => describeDifference(difference, revision)),
          isWhole: true,
        },
      ].filter(({ items }) => items.length > 0),
    });
  }
  /** Saves a text, asking about every newer revision first; `null` means a no, or a text discarded meanwhile. */
  async function saveOver<T>(save: TextSave<T>): Promise<Result<T, ApiFailure> | null> {
    let { revision } = save;
    let isAskedAgain = false;
    for (;;) {
      const answer = await save.send(revision);
      const newer = answer.ok ? null : readNewerRevision(answer.failure.problem);
      if (!newer) return answer;
      const newest = await save.readNewest();
      if (save.isDiscarded?.()) return null;
      if (!newest.ok) return newest;
      // Words a field still holds are part of the text asked about.
      handOverTyping();
      const differences = save.differences(newest.value);
      // A save whose answer was lost: the newest revision holds this very text.
      if (!differences.length) return newest;
      if (!(await ask(newer, differences, { isUntouched: save.isUntouched?.() ?? false, isAskedAgain }))) return null;
      isAskedAgain = true;
      revision = newer.currentRevision;
    }
  }
  return { saveOver };
}
