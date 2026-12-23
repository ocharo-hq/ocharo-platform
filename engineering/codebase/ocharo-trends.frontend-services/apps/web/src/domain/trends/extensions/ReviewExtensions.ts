import type { ReviewDraft, VideoReview } from '../Trends';

/** Extends a saved review with the unsaved edit over it; described in the workspace doc, § Saving a review. */
export const ReviewExtensions = {
  /** The saved review with the draft's fields over it: what a card shows and a save sends. */
  merge(saved: VideoReview, draft?: ReviewDraft): VideoReview {
    return { status: draft?.status ?? saved.status, note: draft?.note ?? saved.note };
  },

  /** The draft after an edit; `undefined` once nothing differs from the saved review. */
  edit(saved: VideoReview, draft: ReviewDraft | undefined, patch: Partial<VideoReview>): ReviewDraft | undefined {
    const status = patch.status ?? draft?.status;
    const note = patch.note ?? draft?.note;
    const changes = {
      ...(status !== undefined && status !== saved.status ? { status } : {}),
      ...(note !== undefined && note !== saved.note ? { note } : {}),
    };
    if (!('status' in changes) && !('note' in changes)) return undefined;
    // The base follows the saved note until the person first types their own.
    return { ...changes, noteBase: draft?.note === undefined ? saved.note : draft.noteBase };
  },

  /** Whether the draft holds something a save would write. */
  isChanged(saved: VideoReview, draft: ReviewDraft | undefined): boolean {
    const next = this.merge(saved, draft);
    return next.status !== saved.status || next.note !== saved.note;
  },

  /** Whether a save would replace a note someone else saved after this note was typed. */
  overwritesNote(saved: VideoReview, draft: ReviewDraft): boolean {
    return draft.note !== undefined && saved.note !== draft.noteBase && saved.note !== draft.note;
  },

  /** Whether someone else's newer note stays, because the draft never edited the note. */
  keepsNewerNote(saved: VideoReview, draft: ReviewDraft): boolean {
    return draft.note === undefined && saved.note !== draft.noteBase;
  },
} as const;
