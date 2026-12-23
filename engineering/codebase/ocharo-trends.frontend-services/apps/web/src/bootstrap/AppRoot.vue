<script setup lang="ts">
import { RouterView } from 'vue-router';
import { AuthProvider } from '@wod-sdk-beta/fe/auth';
import { ColorModeProvider } from '@wod-sdk-beta/fe/foundation/primitives';
import { FeedbackToastHost } from '@wod-sdk-beta/fe/presentation/feedback';
import { RouteAnnouncer } from '@wod-sdk-beta/fe/router';

import { feedbackBus } from '../application/common/UseFeedback';
import { provideReviewBoard } from '../application/trends';
import { identityBridge, identityStrategy } from '../integration/trends/TrendsApi';

/** Composes the colour mode, the Ocharo session, the review board, app feedback and the routes. */
defineOptions({ name: 'AppRoot' });
provideReviewBoard();
</script>

<template>
  <ColorModeProvider storage-key="ocharo.trends.color-mode">
    <AuthProvider :strategy="identityStrategy" :bridge="identityBridge">
      <FeedbackToastHost :bus="feedbackBus" />
      <RouterView />
      <RouteAnnouncer />
    </AuthProvider>
  </ColorModeProvider>
</template>
