// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@vue/compiler-sfc';
import { __unstable__loadDesignSystem as loadDesignSystem } from 'tailwindcss';
import { expect, it } from 'vitest';

const app = fileURLToPath(new URL('..', import.meta.url));
/** The packages' stylesheets, as Vite resolves them for `index.css`. */
const packageStyles: Readonly<Record<string, string>> = {
  tailwindcss: 'node_modules/tailwindcss/index.css',
  '@wod-sdk-beta/fe/styles.css': 'node_modules/@wod-sdk-beta/fe/dist/index.css',
  '@wod-sdk-beta/fe/themes.css': 'node_modules/@wod-sdk-beta/fe/dist/themes.css',
};
/** Tailwind's anchors: they mark an element for its children's variants and draw nothing. */
const MarkerClasses: ReadonlySet<string> = new Set(['group', 'peer']);
const templates = import.meta.glob<string>('../src/**/*.vue', {
  eager: true,
  query: '?raw',
  import: 'default',
});
const stylesheets = readdirSync(resolve(app, 'src'), { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.css'))
  .map((name) => readFileSync(resolve(app, 'src', name), 'utf8'));

/** Every class a template names in a `class` attribute, or in a quoted string of a `:class` binding. */
function classesOf(markup: string): string[] {
  const fixed = [...markup.matchAll(/\sclass="([^"]*)"/g)].map((match) => match[1]!);
  const bound = [...markup.matchAll(/\s:class="([^"]*)"/g)].flatMap((match) =>
    // A string that `+` or a template literal completes is a prefix, not a class.
    [...match[1]!.replace(/'[^']*'\s*\+|`[^`]*`|[!=]==?\s*'[^']*'/g, '').matchAll(/'([^']*)'/g)].map(
      (part) => part[1]!,
    ),
  );
  return [...fixed, ...bound].flatMap((value) => value.split(/\s+/).filter(Boolean));
}
/** The classes a component styles inside its children. */
const deepStyles = readdirSync(resolve(app, 'src'), { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.vue'))
  .flatMap((name) => readFileSync(resolve(app, 'src', name), 'utf8').match(/:deep\([^)]*\)/g) ?? []);
const selectorsIn = (css: string) => new Set([...css.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1]!));

it('gives every class a template names a rule, from Tailwind, the theme or a stylesheet of the app', async () => {
  const design = await loadDesignSystem(readFileSync(resolve(app, 'src/bootstrap/index.css'), 'utf8'), {
    base: resolve(app, 'src/bootstrap'),
    loadStylesheet: async (id, base) => {
      const path = packageStyles[id] ? resolve(app, packageStyles[id]) : resolve(base, id);
      return { path, base: dirname(path), content: readFileSync(path, 'utf8') };
    },
  });
  const shared = selectorsIn([...stylesheets, ...deepStyles].join('\n'));
  const unstyled = Object.entries(templates).flatMap(([file, source]) => {
    const { template, styles } = parse(source, { filename: file }).descriptor;
    const own = selectorsIn(styles.map((style) => style.content).join('\n'));
    const names = [...new Set(classesOf(template?.content ?? ''))].filter(
      (name) => !own.has(name) && !shared.has(name),
    );
    const rules = design.candidatesToCss(names);
    return names
      .filter((name, index) => rules[index] === null && !MarkerClasses.has(name))
      .map((name) => `${file}: ${name}`);
  });
  expect(unstyled).toEqual([]);
}, 30_000);
