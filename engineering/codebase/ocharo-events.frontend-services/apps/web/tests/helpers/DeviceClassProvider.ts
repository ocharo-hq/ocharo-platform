import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { DeviceClass, DeviceClassKey, type DeviceClassState } from '@wow-two-beta/fe/foundation/device';

/**
 * The `global.provide` entry that serves a component below `AppRoot`'s `provideDeviceTargets` the class `effective`,
 * whatever the viewport the test stubs: how a test mounts a page or the filter card on its own and still picks the
 * served class. Pass a ref to change the class while the component is open, and `isCoarsePointer` for a touch device.
 */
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
