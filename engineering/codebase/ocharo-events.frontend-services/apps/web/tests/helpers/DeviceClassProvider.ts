import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { DeviceClass, DeviceClassKey, type DeviceClassState } from '@wod-sdk-beta/fe/foundation/device';

/** The `global.provide` entry that serves the class `effective`, whatever viewport the test stubs. */
export function provideDeviceClass(
  effective: MaybeRefOrGetter<DeviceClass>,
  isCoarsePointer = false,
): Record<symbol, DeviceClassState> {
  const state: DeviceClassState = {
    detected: computed(() => toValue(effective)),
    effective: computed(() => toValue(effective)),
    isShortHeight: computed(() => false),
    isCoarsePointer: computed(() => isCoarsePointer),
  };
  return { [DeviceClassKey as symbol]: state };
}
