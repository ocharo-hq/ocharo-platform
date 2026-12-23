import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import { catalogueRoutes } from '../src/bootstrap/CatalogueRouter';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';

let wrapper: VueWrapper | undefined;
beforeEach(() => localStorage.clear());
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('unsaved edits in the operator frame (CF-02)', () => {
  it('keeps the page and its draft when only the address’s hash or query changes', async () => {
    const mounted = await mountCatalogue('/settings', { stubs: { CatalogueSelect: SelectStub } });
    wrapper = mounted.wrapper;
    await vi.waitFor(() => expect(wrapper!.find('#brand').exists()).toBe(true));
    const field = wrapper.get<HTMLInputElement>('#brand');
    await field.setValue('Unsaved brand');

    // The frame's own skip link, then a query change.
    await mounted.router.push('#app-shell-main');
    await flushPromises();
    await mounted.router.push('/settings?tab=defaults');
    await flushPromises();

    expect(mounted.router.currentRoute.value.fullPath).toBe('/settings?tab=defaults');
    expect(wrapper.get<HTMLInputElement>('#brand').element).toBe(field.element);
    expect(field.element.value).toBe('Unsaved brand');
    expect(confirmation.value).toBeNull();
  });
});

const source = resolve('src');

/** Lists the modules `entries` load before any code-split part, relative to `src`. */
function staticModules(...entries: string[]): string[] {
  const seen = new Set<string>();
  const queue = entries.map((entry) => resolve(source, entry));
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    const imports = readFileSync(file, 'utf8').matchAll(
      /^\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*?from\s+)?['"](\.[^'"]+)['"]/gm,
    );
    for (const [, target] of imports) {
      const base = resolve(dirname(file), target!);
      const found = [base, `${base}.ts`, `${base}/index.ts`].find(
        (path) => /\.(?:ts|vue)$/.test(path) && existsSync(path),
      );
      if (found) queue.push(found);
    }
  }
  return [...seen].map((file) => relative(source, file));
}

describe('what a published edition’s visitor downloads (CO-07)', () => {
  it('splits both frames from the entry', () => {
    const frames = catalogueRoutes.map((route) => [typeof route.lazy, route.layout, route.component]);
    expect(frames).toEqual([
      ['function', undefined, undefined],
      ['function', undefined, undefined],
    ]);
    const entry = staticModules('bootstrap/main.ts');
    expect(entry).toContain('bootstrap/CatalogueRouter.ts');
    expect(entry).not.toContain('bootstrap/AppLayout.vue');
    expect(entry).not.toContain('bootstrap/PublicReaderLayout.vue');
  });

  it('keeps every operator module out of the reader’s own', () => {
    const reader = staticModules('bootstrap/PublicReaderLayout.vue', 'presentation/public/CatalogueEditionPage.vue');
    expect(reader).toContain('presentation/common/WebEditionView.vue');
    const operator =
      /^(?:bootstrap\/AppLayout|presentation\/(?:frame|design|catalogue)\/|application\/(?:catalogue|design)\/|integration\/(?:catalogue|design|common\/IdentitySession)|domain\/design\/)/;
    expect(reader.filter((file) => operator.test(file))).toEqual([]);
  });
});

/** Reads the `--color-*` values of the first rule `selector` opens in `css`. */
function colors(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  const rule = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...rule.matchAll(/(--color-[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
  );
}

describe('paper in the dark theme (CP-01)', () => {
  it('prints the sheet with the theme’s light ink on white', () => {
    const app = readFileSync('src/bootstrap/index.css', 'utf8');
    const theme = readFileSync('node_modules/@wod-sdk-beta/fe/dist/themes.css', 'utf8');
    const light = colors(theme, '.theme-ocharo');
    const paper = colors(app.slice(app.indexOf('@media print')), '.dark.theme-ocharo');
    expect(paper).toMatchObject({ '--color-background': 'white', '--color-card': 'white' });
    // Every colour the sheet names, in the theme's own light value; a new SDK theme shows up here.
    const sheet = readFileSync('src/presentation/catalogue/PrintPage.vue', 'utf8').split('<template>').slice(1).join();
    const named = new Set(
      [...sheet.matchAll(/\b(?:text|bg|border)-(foreground|card|muted-foreground|muted|border)\b/g)].map(
        ([, name]) => name,
      ),
    );
    expect([...named].sort()).toEqual(['border', 'card', 'foreground', 'muted', 'muted-foreground']);
    for (const name of named) {
      if (name === 'card') continue;
      expect(paper[`--color-${name}`], name).toBe(light[`--color-${name}`]);
    }
  });
});
