<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';
import { AuthProvider, AuthStatus } from '@wow-two-beta/fe/auth';
import { DeviceClass, provideDeviceTargets, TailwindBreakpoints } from '@wow-two-beta/fe/foundation/device';
import { provideLocale } from '@wow-two-beta/fe/foundation/i18n';
import { ColorModeProvider } from '@wow-two-beta/fe/foundation/primitives';
import { SplashScreen } from '@wow-two-beta/fe/presentation/feedback';
import { RouteAnnouncer } from '@wow-two-beta/fe/router';

import { provideEventPageTitle } from '../application/events/UseEventPageTitle';
import { useUiLocale } from '../application/shared/UseUiLocale';
import { identityBridge, identityStrategy } from '../integration/common/IdentitySession';
import { BootStageCount, SplashLogo } from './BootSplash';
import FeedbackHost from '../presentation/common/FeedbackHost.vue';
import { DocumentTitleSuffix } from './EventsRouter';
import { ThemeStorageKey } from './theme';

/**
 * Composes the colour mode, the device class, the SDK copy in the interface language, the Ocharo session, app feedback
 * and the operator frame's routes, under the first-load splash that takes over from the static one in `index.html`.
 */
defineOptions({ name: 'AppRoot' });
const route = useRoute();
const router = useRouter();
const { t, uiLocale } = useUiLocale();
const { name: eventName } = provideEventPageTitle();
// The design spec's screens: desktop (primary) and phone, no tablet. A 768-1023px tablet is served the phone layout, and
// the frame follows the class provided here.
provideDeviceTargets([DeviceClass.Desktop, DeviceClass.Phone], TailwindBreakpoints);
provideLocale(
  uiLocale,
  computed(() => ({
    'AppShell.skipToContent': t('Skip to content'),
    'AppFrame.collapseLabel': t('Collapse sidebar'),
    'AppFrame.expandLabel': t('Expand sidebar'),
    'AppFrame.openNavigationLabel': t('Open navigation'),
    'AppFrame.navigationLabel': t('Navigation'),
    'VersionBadge.label': t('Version {version}'),
    'VersionBadge.updateLabel': t('Version {running} is live; this tab runs {version}. Reload to update.'),
    'AccountMenu.menuLabel': t('Account'),
    'AccountMenu.triggerLabel': t('Account menu for {name}'),
    'AccountMenu.anonymousTriggerLabel': t('Account menu'),
    'AccountMenu.appearanceLabel': t('Appearance'),
    'AccountMenu.systemModeLabel': t('System'),
    'AccountMenu.lightModeLabel': t('Light'),
    'AccountMenu.darkModeLabel': t('Dark'),
    'AccountMenu.languageLabel': t('Interface language'),
    'AccountMenu.organizationLabel': t('Organization'),
    'AccountMenu.versionsLabel': t('Versions'),
    'AccountMenu.signOutLabel': t('Sign out'),
    'MenuItem.newTabLabel': t('(opens in a new tab)'),
    'OverlayCloseButton.close': t('Close'),
    'SelectPickerContent.searchPlaceholder': t('Search…'),
    'SelectPickerContent.noResultsLabel': t('No results'),
    'Toast.closeLabel': t('Close'),
    'Toast.deleteLabel': t('Delete notification'),
    'ToastHost.notifications': t('Notifications'),
    'NotificationItem.deleteNotification': t('Delete notification'),
    'NotificationCenterGroup.notifications': t('Notifications'),
    'NotificationCenterGroup.closeNotifications': t('Close notifications'),
    'Alert.closeLabel': t('Close'),
    'Banner.closeLabel': t('Close'),
    'Tag.closeLabel': t('Remove'),
    'Spinner.label': t('Loading…'),
    'SplashScreen.label': t('Loading…'),
    'EventCalendarViewer.today': t('Today'),
    'EventCalendarViewer.previous': t('Previous'),
    'EventCalendarViewer.next': t('Next'),
    'EventCalendarViewer.view': t('View'),
    'EventCalendarViewer.month': t('Month'),
    'EventCalendarViewer.week': t('Week'),
    'EventCalendarViewer.day': t('Day'),
    'EventCalendarViewer.agenda': t('Agenda'),
    'EventCalendarViewer.year': t('Year'),
    'EventCalendarViewer.allDay': t('All day'),
    'EventCalendarViewer.untitled': t('(no title)'),
    'EventCalendarViewer.slotAt': t('{date} at {time}'),
    'EventCalendarViewer.eventAt': t('{title} at {time}'),
    'EventCalendarViewer.upcomingFrom': t('Upcoming from {date}'),
    'AgendaView.noUpcomingEvents': t('No upcoming events.'),
    'MonthView.more': t('+{count} more'),
  })),
);
// The router names the route first. A loaded event supplies the name for that exact route.
watch(
  [uiLocale, eventName, () => route.path],
  () => {
    const label = eventName.value ?? (typeof route.meta.label === 'string' ? t(route.meta.label) : null);
    document.title = label ? `${label} · ${DocumentTitleSuffix}` : DocumentTitleSuffix;
  },
  { flush: 'post' },
);

// Boot stages: the shell is mounting (the static splash's third), the session settled, the first place resolved. The
// splash lifts once both later stages land and never returns; while sign-in redirects, the place never resolves.
const sessionSettled = ref(false);
const routeReady = ref(false);
const stopSession = identityBridge.subscribeSession(({ status }) => {
  if (status === AuthStatus.Authenticated || status === AuthStatus.Anonymous) sessionSettled.value = true;
});
onBeforeUnmount(stopSession);
void router.isReady().then(() => {
  routeReady.value = true;
});
const bootStage = computed(() => 1 + Number(sessionSettled.value) + Number(routeReady.value));
const booting = computed(() => bootStage.value < BootStageCount);
</script>

<template>
  <ColorModeProvider :storage-key="ThemeStorageKey">
    <AuthProvider :strategy="identityStrategy" :bridge="identityBridge">
      <FeedbackHost />
      <RouterView />
      <RouteAnnouncer />
      <SplashScreen is-overlay :is-open="booting" :value="bootStage" :max="BootStageCount">
        <template #logo>
          <img
            :src="SplashLogo.ink"
            alt="Ocharo"
            :width="SplashLogo.width"
            :height="SplashLogo.height"
            class="dark:hidden"
          />
          <img
            :src="SplashLogo.reverse"
            alt="Ocharo"
            :width="SplashLogo.width"
            :height="SplashLogo.height"
            class="hidden dark:block"
          />
        </template>
      </SplashScreen>
    </AuthProvider>
  </ColorModeProvider>
</template>
