<script setup lang="ts">
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import BuildIdentity from '../common/BuildIdentity.vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { KeptOutcome } from '@/application/common/hooks/UseTypedCopy';

const { t } = useUiLocale();

/** Sends operators to sign in at Ocharo's Identity; a failed return and work that was not saved name themselves. */
defineOptions({ name: 'LoginPage' });
defineProps<{ access: AccessControls }>();
/** @internal What this tab holds of the work that was not saved, once the session ended. */
const unsavedWorkTexts: Record<KeptOutcome, string> = {
  kept: 'Your session ended. What you had not saved is kept in this tab. Sign in again to get it back.',
  partly:
    'Your session ended, and this tab had no room for your last edits. Sign in again to get back what it kept before them.',
  lost: 'Your session ended, and this page could not keep what you had not saved.',
};
const signInFailed = new URLSearchParams(window.location.search).has('signInError');
</script>

<template>
  <main class="mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-6 py-12 md:grid-cols-2 md:px-12">
    <div>
      <div class="mb-10 flex items-center gap-3">
        <span class="brand-mark" aria-hidden="true">O</span><b>{{ t('Ocharo workspace') }}</b
        ><BuildIdentity />
      </div>
      <p class="eyebrow">{{ t('Your creative business') }}</p>
      <h1 class="mt-4 text-4xl font-medium leading-tight tracking-tight sm:text-5xl">
        {{ t('Your collection.') }}<br />{{ t('Your next chapter.') }}
      </h1>
      <p class="mt-6 max-w-md text-lg leading-8 text-muted-foreground">
        {{ t('Design your catalogue, refine your business card, and bring your brand’s work together.') }}
      </p>
      <p class="mt-8 text-sm text-muted-foreground">
        {{ t('Prepare and export manually. Social publishing is not connected.') }}
      </p>
    </div>
    <section class="workspace-card p-7 sm:p-10" aria-labelledby="signin-title">
      <h2 id="signin-title" class="text-2xl font-semibold">{{ t('Operator sign-in') }}</h2>
      <p class="mt-5 leading-7 text-muted-foreground">
        {{ t('Sign in with your phone; the code arrives in Telegram.') }}
      </p>
      <p v-if="access.unsavedWork.value" role="status" class="mt-4 rounded-lg bg-muted p-3 text-sm">
        {{ t(unsavedWorkTexts[access.unsavedWork.value]) }}
      </p>
      <p v-if="signInFailed" role="alert" class="mt-4 text-sm text-destructive">
        {{ t('Sign-in was not completed. Try again.') }}
      </p>
      <Button class="mt-6" :is-disabled="access.busy.value" is-full-width @click="access.signIn()">{{
        t('Sign in')
      }}</Button>
      <p class="mt-4 text-xs leading-5 text-muted-foreground">
        {{ t('New to Ocharo? Ask an owner or admin for an invite.') }}
      </p>
    </section>
  </main>
</template>
