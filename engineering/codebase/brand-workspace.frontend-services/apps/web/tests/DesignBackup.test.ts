import { computed, defineComponent, h, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { useAccess } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import type { DesignDocument, DesignSnapshot } from '@/domain/common/models/EditorModels';
import DesignEditorPage from '@/presentation/design/pages/DesignEditorPage.vue';
import { designPage } from './helpers/DesignLists';
import { deskPlugins } from './helpers/DeskPlugins';

const organizationId = '11111111-1111-4111-8111-111111111111';
const documentId = '22222222-2222-4222-8222-222222222222';
const stubs = {
  DesignCanvas: true,
  DesignPrintPreview: true,
  CataloguePublication: true,
  CatalogueSettingsPanel: true,
  DesignRecovery: true,
  DesignRevisionHistory: true,
  CatalogueTools: true,
  CardTools: true,
};

function design(pages: number, frames: number, text: string): DesignSnapshot {
  return {
    schemaVersion: 1,
    kind: 'catalogue',
    templateId: 'fixture',
    locale: 'en',
    pages: Array.from({ length: pages }, (_, page) => ({
      id: `page-${page}`,
      title: 'Notes',
      width: 210,
      height: 297,
      background: '#ffffff',
      elements: Array.from({ length: frames }, (_, index) => ({
        id: `text-${index}`,
        type: 'text' as const,
        label: `Note ${index}`,
        x: 10,
        y: 10,
        width: 80,
        height: 20,
        text,
      })),
    })),
  };
}
/** Many small frames: under the server's 1 MiB cap when compact, over it when indented. */
const detailed = () => design(30, 200, 'Silk');
/** Long frames: over the cap either way, the case the recovery copy sends to this backup. */
const oversized = () => design(1, 120, 'a'.repeat(9_900));
const MebibyteBytes = 1_048_576;

let wrapper: VueWrapper | undefined;
let downloaded: Blob | undefined;
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  downloaded = undefined;
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});

async function render(snapshot: DesignSnapshot | null) {
  URL.createObjectURL = (blob: Blob | MediaSource) => {
    downloaded = blob as Blob;
    return 'blob:backup';
  };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const saved =
    snapshot &&
    ({
      id: documentId,
      organizationId,
      title: 'Large catalogue',
      kind: 'catalogue' as const,
      revision: 1,
      archived: false,
      createdAtUtc: '2026-09-29T12:00:00Z',
      updatedAtUtc: '2026-09-29T12:00:00Z',
      snapshot,
    } satisfies DesignDocument);
  const plugins = await deskPlugins();
  wrapper = mount(
    defineComponent({
      setup() {
        const access = useAccess({ assign: vi.fn(), reload: vi.fn() });
        access.session.value = {
          authenticated: true,
          user: { id: 'operator', email: 'review@example.test', displayName: 'Review' },
          sessionId: 's',
          csrfToken: 'c',
          organizationId: null,
          role: null,
          permissions: [],
        };
        vi.spyOn(access.api, 'getDesigns').mockResolvedValue(designPage([]));
        if (saved) access.api.getDesign = vi.fn().mockResolvedValue(ResultExtensions.ok(saved));
        const workspace = {
          organization: ref({ id: organizationId, role: 'owner' }),
          canEdit: computed(() => true),
        } as unknown as WorkspaceControls;
        return () =>
          h(DesignEditorPage, {
            access,
            workspace,
            kind: 'catalogue',
            initialDocumentId: saved ? documentId : null,
            initialPageId: null,
          });
      },
    }),
    { global: { stubs, plugins } },
  );
  await flushPromises();
}
const read = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blob);
  });
async function exportFile(): Promise<string> {
  downloaded = undefined;
  await wrapper!
    .findAll('button')
    .find((button) => button.text() === 'Editable file')!
    .trigger('click');
  return read(downloaded!);
}
async function importFile(content: string): Promise<void> {
  const input = wrapper!.get<HTMLInputElement>('input[aria-label="Import editable design"]').element;
  const file = new File([content], 'backup.ocharo.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new Event('change'));
  await flushPromises();
}

describe('editable design backup', () => {
  it.each([
    ['a detailed', detailed, false],
    ['an oversized', oversized, true],
  ] as const)('exports %s design and imports the same file again', async (_name, source, over) => {
    await render(source());
    const backup = await exportFile();
    expect(backup.length > MebibyteBytes).toBe(over);
    expect(backup).not.toContain('\n');
    wrapper!.unmount();
    await render(null);
    await importFile(backup);
    expect(wrapper!.get<HTMLInputElement>('input[aria-label="Design name"]').element.value).toBe('Large catalogue');
    expect(await exportFile()).toBe(backup);
  });

  it('imports a pretty-printed backup from before, though its file is over 1 MiB', async () => {
    await render(null);
    const earlier = JSON.stringify({ title: 'Earlier backup', snapshot: detailed() }, null, 2);
    expect(earlier.length).toBeGreaterThan(MebibyteBytes);
    await importFile(earlier);
    expect(wrapper!.get<HTMLInputElement>('input[aria-label="Design name"]').element.value).toBe('Earlier backup');
  });
});
