import { onScopeDispose, readonly, ref, watch } from 'vue';

import { mediaKind, type SourcingMedia } from '@/domain/sourcing/models/Sourcing';

import type { SourcingControls } from './UseSourcing';

/** Whether an opened file can be shown: its store may be off for now, its bytes gone, or its format unreadable. */
export type FileState = 'ready' | 'unavailable' | 'missing' | 'unreadable';

/** Tells why an opened file does not show; a browser reports only that a picture or a video failed. */
export function useFileState(sourcing: SourcingControls, media: () => SourcingMedia | undefined) {
  const state = ref<FileState>('ready');
  const checking = ref(false);
  let controller = new AbortController();
  onScopeDispose(() => controller.abort());

  /** Asks the server about the file; `readable` is what an answer that has the file makes of it. */
  async function check(readable: FileState): Promise<void> {
    const file = media();
    if (!file) return;
    controller.abort();
    const { signal } = (controller = new AbortController());
    checking.value = true;
    const answer = await sourcing.checkMedia(file.id, signal);
    if (signal.aborted) return;
    checking.value = false;
    state.value = answer.ok ? readable : answer.failure.status === 404 ? 'missing' : 'unavailable';
  }
  watch(
    () => media()?.id,
    () => {
      controller.abort();
      checking.value = false;
      state.value = 'ready';
      // A document opens in its own tab, where a failed answer would be all the operator sees.
      const file = media();
      if (file && !['image', 'video'].includes(mediaKind(file.contentType))) void check('ready');
    },
    { immediate: true },
  );
  return {
    state: readonly(state),
    checking: readonly(checking),
    /** The browser could not show the picture or the video. */
    failed: () => check('unreadable'),
    retry: () => check('ready'),
  };
}
