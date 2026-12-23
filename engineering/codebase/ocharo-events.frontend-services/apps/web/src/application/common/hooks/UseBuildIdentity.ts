import { onBeforeUnmount, ref } from 'vue';
import { readBuildIdentity } from '@/integration/common/BuildIdentityApi';

/** Manages the API's version: read on request, cancelled when the view closes. */
export function useBuildIdentity() {
  const backendVersion = ref('Not checked');
  const controller = new AbortController();
  let generation = 0;
  onBeforeUnmount(() => controller.abort());
  async function refresh(): Promise<void> {
    const current = ++generation;
    backendVersion.value = 'Checking…';
    const version = await readBuildIdentity(controller.signal);
    if (controller.signal.aborted || current !== generation) return;
    backendVersion.value = version.ok ? version.value : 'Unavailable';
  }
  /** The API's version for the frame's badge; a failed read answers nothing, so the badge keeps its last answer. */
  async function readRunningVersion(): Promise<string | null> {
    const version = await readBuildIdentity(controller.signal);
    return version.ok ? version.value : null;
  }
  return { backendVersion, refresh, readRunningVersion };
}
