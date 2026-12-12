<script setup lang="ts">
import { RouterView } from 'vue-router';
import { AuthProvider } from '@wod-sdk-beta/fe/auth';
import { ColorModeProvider } from '@wod-sdk-beta/fe/foundation/primitives';
import { RouteAnnouncer } from '@wod-sdk-beta/fe/router';
import { identityBridge, identityStrategy } from '../integration/trends/TrendsApi';
</script>

<template>
  <ColorModeProvider storage-key="ocharo.trends.color-mode">
    <AuthProvider :strategy="identityStrategy" :bridge="identityBridge">
      <RouterView />
      <RouteAnnouncer />
    </AuthProvider>
  </ColorModeProvider>
</template>
