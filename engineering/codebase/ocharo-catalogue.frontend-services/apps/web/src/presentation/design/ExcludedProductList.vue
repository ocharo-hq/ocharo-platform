<script setup lang="ts">
import type { ExcludedProduct } from '../../application/design/UseCatalogueRelease';
import { useEditionText } from '../../application/design/UseEditionText';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { PublicationGap } from '../../domain/design/CatalogueDesign';

/** Defines props for the products a release leaves out. */
interface ExcludedProductListProps {
  readonly products: ReadonlyArray<ExcludedProduct>;
  /** The release's language, which a product is confirmed for or not. */
  readonly locale: string;
}

/** Renders the products a prepared release leaves out, each by name with what it is missing. */
defineOptions({ name: 'ExcludedProductList' });
/** What each gap says of a product. @internal */
const GapLabels: Readonly<Record<PublicationGap, string>> = {
  [PublicationGap.Status]: 'not active',
  [PublicationGap.Translation]: 'the {language} text is not confirmed',
  [PublicationGap.Image]: 'no active image',
  [PublicationGap.Question]: 'an open question',
};
const props = defineProps<ExcludedProductListProps>();
const { t } = useUiLocale();
const text = useEditionText();

const nameOf = ({ id, name }: ExcludedProduct) => (name ? `${name} (${id})` : id);
/** Says what a product is missing, or repeats the API's reason when this app sees nothing missing. */
function reasonOf({ gaps }: ExcludedProduct): string {
  const language = text.language(props.locale);
  if (!gaps.length) return t('not confirmed for {language}', { language });
  return gaps.map((gap) => t(GapLabels[gap], { language })).join(', ');
}
</script>

<template>
  <div class="publication-excluded mt-4 rounded-xl border border-border p-3 text-sm">
    <p class="font-semibold">
      {{
        t('Left out of this release, because they are not confirmed for {language}:', {
          language: text.language(props.locale),
        })
      }}
    </p>
    <ul class="mt-2 grid max-h-60 gap-1 overflow-y-auto">
      <li v-for="product in props.products" :key="product.id" class="wrap-anywhere">
        {{ nameOf(product) }}: {{ reasonOf(product) }}
      </li>
    </ul>
  </div>
</template>
