<script setup lang="ts">
import type { ExcludedProduct } from '../../application/design/UseCatalogueRelease';
import { useEditionText } from '../../application/design/UseEditionText';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { ExclusionReason } from '../../domain/design/CatalogueDesign';

/** Defines props for the products an edition leaves out. */
interface ExcludedProductListProps {
  readonly products: ReadonlyArray<ExcludedProduct>;
  /** The edition's language, which a product is confirmed for or not. */
  readonly locale: string;
}

/** Renders the products a prepared edition leaves out, each by name with the API's reason. */
defineOptions({ name: 'ExcludedProductList' });
/** What each reason says of a product. @internal */
const ReasonLabels: Readonly<Record<string, string>> = {
  [ExclusionReason.NotActive]: 'not active',
  [ExclusionReason.LanguageNotApproved]: 'the {language} text is not confirmed',
  [ExclusionReason.NoActiveImage]: 'no active image',
  [ExclusionReason.OpenQuestion]: 'an open question',
};
const props = defineProps<ExcludedProductListProps>();
const { t } = useUiLocale();
const text = useEditionText();

const nameOf = ({ id, name }: ExcludedProduct) => (name ? `${name} (${id})` : id);
/** Says why a product is left out; a rule this app does not know yet still says that there is one. */
const reasonOf = ({ reason }: ExcludedProduct) =>
  t(ReasonLabels[reason] ?? 'not confirmed for {language}', { language: text.language(props.locale) });
</script>

<template>
  <div class="publication-excluded mt-4 rounded-xl border border-border p-3 text-sm">
    <p class="font-semibold">
      {{ t('Left out of the {language} edition:', { language: text.language(props.locale) }) }}
    </p>
    <ul class="mt-2 grid max-h-60 gap-1 overflow-y-auto">
      <li v-for="product in props.products" :key="product.id" class="wrap-anywhere">
        {{ nameOf(product) }}: {{ reasonOf(product) }}
      </li>
    </ul>
  </div>
</template>
