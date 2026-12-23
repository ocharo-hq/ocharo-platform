<script setup lang="ts">
import { useRecordText } from '../../../application/common/UseRecordText';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { DeletedCollection } from '../../../domain/catalogue/CatalogueModels';
import { ProductNameExtensions } from '../../../domain/catalogue/ProductNameExtensions';

/** Defines props for the folded list of deleted collections. */
interface DeletedCollectionsSectionProps {
  readonly deletions: readonly DeletedCollection[];
  readonly isLoading: boolean;
  /** Whether the list was read; until then nothing is claimed about it. */
  readonly isLoaded: boolean;
}

/** Renders the deleted collections, latest first, each with who deleted it and when; folded until asked for. */
defineOptions({ name: 'DeletedCollectionsSection' });
const props = defineProps<DeletedCollectionsSectionProps>();
const emit = defineEmits<{ open: [] }>();
const { t } = useUiLocale();
const text = useRecordText();

/** Names a deleted collection by its name and id, or by its id alone. */
function nameOf(deletion: DeletedCollection): string {
  const name = ProductNameExtensions.resolveListed(deletion);
  return name ? `${name} (${deletion.collectionId})` : deletion.collectionId;
}
function toggle(event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open) emit('open');
}
</script>

<template>
  <details class="deleted-collections text-sm" @toggle="toggle">
    <summary class="w-fit cursor-pointer py-3 text-muted-foreground hover:text-foreground">
      {{ t('Deleted collections') }}
    </summary>
    <p v-if="props.isLoading && !props.isLoaded" role="status" class="text-muted-foreground">
      {{ t('Loading collections') }}
    </p>
    <p v-else-if="props.isLoaded && !props.deletions.length" class="text-muted-foreground">
      {{ t('No deletion is recorded.') }}
    </p>
    <ul v-else class="max-h-96 divide-y divide-border overflow-y-auto">
      <li v-for="deletion in props.deletions" :key="deletion.id" class="py-2 wrap-anywhere">
        <p class="font-medium">{{ nameOf(deletion) }}</p>
        <p class="text-xs text-muted-foreground">
          {{
            t('Deleted {time} by {person}', {
              time: text.when(deletion.deletedAtUtc),
              person: text.who(deletion.deletedBy),
            })
          }}
        </p>
      </li>
    </ul>
  </details>
</template>
