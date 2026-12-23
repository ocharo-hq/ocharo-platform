type TranslateDesignerMessage = (source: string, variables?: Record<string, string | number>) => string;

/** Translate operator notices while leaving authored catalogue text and product IDs unchanged. */
export function translateDesignerNotice(message: string, t: TranslateDesignerMessage): string {
  const patterns: [RegExp, string, string[]][] = [
    [
      /^Product unavailable: (.+)\. Existing text retained\.$/,
      'Product unavailable: {id}. Existing text retained.',
      ['id'],
    ],
    [/^Missing (\S+) (\S+): (.+)\.$/, 'Missing {locale} {field}: {id}.', ['locale', 'field', 'id']],
    [/^Complete the shared (\S+) catalogue text\.$/, 'Complete the shared {locale} catalogue text.', ['locale']],
    [
      /^No (\S+) images for (.+); existing photographs retained\.$/,
      'No {group} images for {id}; existing photographs retained.',
      ['group', 'id'],
    ],
    [
      /^(.+): (\d+) images fill (\d+) frames; some repeat\.$/,
      '{id}: {images} images fill {frames} frames; some repeat.',
      ['id', 'images', 'frames'],
    ],
    [/^Connect unlinked fields manually: (.+)\.$/, 'Connect unlinked fields manually: {page}.', ['page']],
    [/^Review unlinked (\S+) text: (.+)\.$/, 'Review unlinked {locale} text: {page}.', ['locale', 'page']],
    [/^Map the (.*) price for (.+)\.$/, 'Map the {tier} price for {id}.', ['tier', 'id']],
    [
      /^Complete this (\S+) catalogue text before export\.$/,
      'Complete this {locale} catalogue text before export.',
      ['locale'],
    ],
    [
      /^Add the (\S+) quantity unit in shared catalogue text\.$/,
      'Add the {locale} quantity unit in shared catalogue text.',
      ['locale'],
    ],
    [
      /^Confirm this independent text is in (\S+)\. It is not connected to translated product fields\.$/,
      'Confirm this independent text is in {locale}. It is not connected to translated product fields.',
      ['locale'],
    ],
    [
      /^Choose one to (\d+) available images for each product\.$/,
      'Choose one to {capacity} available images for each product.',
      ['capacity'],
    ],
  ];
  for (const [pattern, source, fields] of patterns) {
    const values = pattern.exec(message);
    if (!values) continue;
    return t(
      source,
      Object.fromEntries(
        fields.map((field, index) => [
          field,
          ['field', 'group', 'tier'].includes(field) ? t(values[index + 1] ?? '') : (values[index + 1] ?? ''),
        ]),
      ),
    );
  }
  return t(message);
}
