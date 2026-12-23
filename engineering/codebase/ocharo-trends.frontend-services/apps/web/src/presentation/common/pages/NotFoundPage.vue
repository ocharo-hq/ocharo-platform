<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';

/** Renders an address no Trends place answers, with the way back to the guides. */
defineOptions({ name: 'NotFoundPage' });
</script>

<template>
  <Card
    v-bind="{ role: 'region', 'aria-labelledby': 'not-found-heading' }"
    radius="2xl"
    padding="2xl"
    class="text-center"
  >
    <h1 id="not-found-heading" class="font-editorial text-3xl">Page not found.</h1>
    <Button as-child tone="primary" class="mt-6">
      <RouterLink to="/">Back to the guides</RouterLink>
    </Button>
  </Card>
</template>
