<script setup lang="ts">
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { useAuth } from '@wod-sdk-beta/fe/auth';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { Session } from '@/domain/common/models/Workspace';

import LoginPage from './LoginPage.vue';

const { t } = useUiLocale();

/** Shows a skeleton until the first session answer, sign-in while signed out, and the private view while signed in. */
defineOptions({ name: 'SessionGate' });
defineProps<{ access: AccessControls }>();
defineSlots<{ default(): unknown }>();
const auth = useAuth<Session>();
</script>

<template>
  <main v-if="auth.isPending || access.invalidated.value" class="mx-auto max-w-xl px-6 py-24" aria-busy="true">
    <ContentSkeleton :label="t('Checking your session…')" :cards="1" />
  </main>
  <main v-else-if="!auth.isAuthenticated && access.sessionError.value" class="mx-auto max-w-xl px-6 py-24">
    <h1 class="text-2xl font-semibold">{{ t('Session unavailable') }}</h1>
    <Button class="mt-6" @click="auth.refresh">{{ t('Retry session') }}</Button>
  </main>
  <LoginPage v-else-if="!auth.isAuthenticated" :access="access" />
  <slot v-else />
</template>
