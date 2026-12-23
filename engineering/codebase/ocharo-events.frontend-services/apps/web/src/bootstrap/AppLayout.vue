<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import { useRunningVersion } from '@wod-sdk-beta/fe/foundation/net';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { AppFrame, type AppFrameAccount, type AppFrameSwitcher } from '@wod-sdk-beta/fe/presentation/layout';
import { AppSwitcherKind, type AccountMenuVersion, type AppSwitcherItem } from '@wod-sdk-beta/fe/presentation/nav';
import { AppErrorBoundary } from '@wod-sdk-beta/fe/router';

import { useBuildIdentity } from '../application/common/hooks/UseBuildIdentity';
import { useIdentitySession } from '../application/common/hooks/UseIdentitySession';
import { useNextPerson } from '../application/common/hooks/UseNextPerson';
import { useEventPageTitle } from '../application/events/hooks/UseEventPageTitle';
import { useOcharoApps } from '../application/common/hooks/UseOcharoApps';
import { useUiLocale } from '../application/common/hooks/UseUiLocale';
import { eventsSection, readEventsSection } from '../domain/common/EventsSections';
import { OcharoAppKind } from '../domain/common/OcharoApps';
import IdentityConnection from '../presentation/common/IdentityConnection.vue';
import EventsNav from '../presentation/frame/EventsNav.vue';
import PhoneNav from '../presentation/frame/PhoneNav.vue';
import { AppIcons } from '../presentation/frame/ShellIcons';

/** Where this browser remembers the desktop sidebar's rail choice. @internal */
const SidebarCollapsedKey = 'ocharo.events.sidebar-collapsed';

/** Events' places inside the frame every Ocharo app shares, with its sections, account and notices. */
defineOptions({ name: 'AppLayout' });
const { t, uiLocale } = useUiLocale();
const route = useRoute();
const { name: eventName, setName: setEventName } = useEventPageTitle();
// Another person gets a page of their own: nothing chosen or typed on the last one's stays.
const { placeShown } = useNextPerson(() => setEventName(null));
const { isAuthenticated, person, organization, signingOut, signOut } = useIdentitySession();
const { backendVersion, refresh: refreshBackendVersion, readRunningVersion } = useBuildIdentity();
const apps = useOcharoApps();
const section = computed(() => readEventsSection(route.meta));
const appVersion = __APP_VERSION__;
// The badge beside the app button follows the release the API serves; a local build has no release to compare.
const { version: runningVersion } = useRunningVersion(() => (appVersion === 'dev' ? null : readRunningVersion()));

const items = computed<AppSwitcherItem[]>(() =>
  apps.map((app) => ({
    key: app.key,
    label: t(app.label),
    description: t(app.summary),
    href: app.url,
    icon: AppIcons[app.key],
    kind: app.kind === OcharoAppKind.Workspace ? AppSwitcherKind.App : AppSwitcherKind.Site,
  })),
);
/** The app menu's own phrases. */
const switcher = computed<AppFrameSwitcher>(() => ({
  title: t('Ocharo apps'),
  sitesLabel: t('Public sites'),
  closeLabel: t('Close'),
  newTabLabel: t('(opens in a new tab)'),
  triggerLabel: t('Ocharo apps — {app}'),
}));
/** The section, then the place itself where its label differs: the place's label comes from its route metadata. */
const crumbs = computed(() => {
  const place = typeof route.meta.label === 'string' ? route.meta.label : null;
  const labels = [eventsSection(section.value)?.label ?? null, place].filter((label): label is string =>
    Boolean(label),
  );
  return [...new Set(labels.map((label) => t(label)))].concat(eventName.value ? [eventName.value] : []);
});
/** The switcher's second line: the session organization's name, or the suite's while none is named. */
const appSubtitle = computed(() => organization.value?.name?.trim() || 'Ocharo');

const accountOpen = ref(false);
/** Who is signed in: the name, then the email or phone number, with the sign-out. */
const accountIdentity = computed(() => {
  const signedIn = person.value;
  if (!isAuthenticated.value || !signedIn) return {};
  const name = signedIn.name?.trim() || null;
  const avatarSrc = signedIn.picture;
  const contact = signedIn.email?.trim() || signedIn.phoneNumber?.trim() || null;
  if (!name && !contact) return { description: t('Signed in to Ocharo'), avatarSrc, onSignOut: signOut };
  return {
    ...(name ? { name } : {}),
    // A person without a display name is named by their contact; it is not repeated under itself.
    ...(contact && contact !== name ? { description: contact } : {}),
    avatarSrc,
    onSignOut: signOut,
  };
});
/** The app's own version, then the API's from its status, with the commit the build carries split off. */
const versions = computed<AccountMenuVersion[]>(() => {
  const [api = '', commit] = backendVersion.value.split('+');
  return [
    { label: t('Events'), version: appVersion },
    { label: 'API', version: t(api), ...(commit ? { commit } : {}) },
  ];
});
/** The account menu: who is signed in, the versions, and sign-out while it runs. */
const account = computed<AppFrameAccount>(() => ({
  ...accountIdentity.value,
  versions: versions.value,
  isBusy: signingOut.value,
}));
watch(accountOpen, (open) => {
  if (open) void refreshBackendVersion();
});
</script>

<template>
  <AppFrame
    v-model:account-open="accountOpen"
    :locale="uiLocale"
    :version="appVersion"
    :running-version="runningVersion"
    :apps="items"
    current-app="events"
    :app-label="t('Events')"
    :app-subtitle="appSubtitle"
    :app-switcher="switcher"
    :crumbs="crumbs"
    :trail-label="t('You are here')"
    :account="account"
    :collapse-storage-key="SidebarCollapsedKey"
  >
    <template #brand><span class="oc-mark">O</span></template>
    <template #nav="{ isRail }"><EventsNav :current="section" :collapsed="isRail" /></template>
    <template #phone-nav><PhoneNav :current="section" /></template>
    <template #notice><IdentityConnection /></template>
    <AppErrorBoundary>
      <RouterView v-slot="{ Component }">
        <component :is="Component" v-if="placeShown" />
      </RouterView>
      <template #fallback="{ reset }">
        <Card
          v-bind="{ role: 'region', 'aria-labelledby': 'page-error-heading' }"
          radius="2xl"
          padding="2xl"
          class="text-center"
        >
          <h1 id="page-error-heading" class="font-editorial text-2xl">{{ t('Could not open this page') }}</h1>
          <Button tone="primary" class="mt-5" @click="reset">{{ t('Retry') }}</Button>
        </Card>
      </template>
    </AppErrorBoundary>
  </AppFrame>
</template>
