import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router';

import {
  useCatalogueDocument,
  type CatalogueDocumentControls,
} from '../../src/application/design/UseCatalogueDocument';
import { coverPage, refreshCatalogue } from '../../src/domain/design/CatalogueDesign';
import type { DesignDocument, DesignPage, DesignSnapshot } from '../../src/domain/design/EditorModels';
import { designApi } from '../../src/integration/design/DesignApi';
import { documentFixture, sourceFixture } from '../NativeDesignFixture';
import { personalKey } from './IdentitySessions';

/** The mocked design API a designer test stubs; each call answers what the test sets. */
export const api = vi.mocked(designApi);

/** Where a designer keeps the owner's recovery copies of the fixture catalogue. */
export const RecoveryKey = personalKey(`design:${documentFixture().id}`);

/** Represents one mounted designer: its controls, router and unmount. */
export interface DesignerHost {
  readonly editor: CatalogueDocumentControls;
  readonly router: Router;
  readonly wrapper: VueWrapper;
}

/** A catalogue the designer saved before, of plain pages that need no product approval to export. */
export function catalogueDocument(titles: ReadonlyArray<string> = ['Cover'], revision = 2): DesignDocument {
  const value = documentFixture();
  value.revision = revision;
  value.snapshot.pages = titles.map((title, index): DesignPage => ({
    ...coverPage(title, '', 'en'),
    id: `page-${index + 1}`,
    elements: [
      { id: `mark-${index + 1}`, type: 'shape', label: 'Mark', x: 10, y: 10, width: 40, height: 40, rotation: 0 },
    ],
  }));
  value.snapshot = refreshCatalogue(value.snapshot, sourceFixture().products);
  return value;
}

/** The API's refusal with `status`, the sentence it gives the person and, on a conflict, its reason code. */
export function refused(status: number, detail: string, reason?: string) {
  const problem = { status, title: 'Refused', detail, ...(reason ? { reason } : {}) };
  return ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status }), problem));
}

/** Serves `document` and `products`, and echoes every save as the next revision, the way the API does. */
export function serveCatalogue(document: DesignDocument, products = sourceFixture().products): void {
  let held = document;
  api.get.mockImplementation(async () => ResultExtensions.ok(structuredClone(held)));
  api.source.mockImplementation(async () => ResultExtensions.ok(structuredClone({ ...sourceFixture(), products })));
  // Opening a catalogue reads its editions too; a test about them says which ones there are.
  if (!api.releases.getMockImplementation()) api.releases.mockResolvedValue(ResultExtensions.ok([]));
  api.save.mockImplementation(async (_id, title, snapshot, revision) => {
    const stored = JSON.parse(JSON.stringify(snapshot)) as DesignSnapshot;
    held = { ...held, title, snapshot: stored, revision: (revision ?? 0) + 1 };
    return ResultExtensions.ok(structuredClone(held));
  });
}

/** Opens the fixture catalogue in a designer that renders nothing. */
export async function openDesigner(): Promise<DesignerHost> {
  let editor!: CatalogueDocumentControls;
  const Designer = defineComponent({
    setup() {
      editor = useCatalogueDocument();
      return () => null;
    },
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/catalogues/:id/pdf', component: Designer },
      { path: '/stock', component: defineComponent(() => () => h('p', 'Stock')) },
    ],
  });
  await router.push(`/catalogues/${documentFixture().id}/pdf`);
  const wrapper = mount(RouterView, { global: { plugins: [router] } });
  await flushPromises();
  return { editor, router, wrapper };
}

/** Rotates the fixture's first mark, as its slider does. */
export function rotate(editor: CatalogueDocumentControls, degrees: number, coalesceKey?: string): boolean {
  return editor.change((next) => (next.pages[0]!.elements[0]!.rotation = degrees), { coalesceKey });
}

/** Reads the first mark's rotation. */
export function rotation(editor: CatalogueDocumentControls): number | undefined {
  return editor.snapshot.value?.pages[0]?.elements[0]?.rotation;
}
