import type { DOMWrapper } from '@vue/test-utils';
import { flushPromises } from '@vue/test-utils';
import { vi } from 'vitest';

import { isApplePlatform } from '@wod-sdk-beta/fe/foundation/shortcuts';

import type { CommerceDraft } from '@/domain/common/models/Commerce';
import type { DesignDocument, DesignSnapshot } from '@/domain/common/models/EditorModels';

import { createCatalogueTemplate, templateAsked } from './CatalogueTemplates';
import { openDesk, Org, type DeskAnswer } from './DeskShell';

/** The id of the design number `index`. */
export const designId = (index: number) => `${String(index).repeat(8)}-0000-4000-8000-000000000000`;

/** The brand a catalogue takes its products from. */
export const BrandId = 'aaaaaaaa-1111-4111-8111-111111111111';

/** A saved design of the organization. */
export const savedDesign = (index: number, snapshot: DesignSnapshot, title = `Design ${index}`): DesignDocument => ({
  id: designId(index),
  organizationId: Org,
  kind: snapshot.kind,
  title,
  revision: 1,
  archived: false,
  createdAtUtc: '2026-09-29T12:00:00Z',
  updatedAtUtc: '2026-09-29T12:00:00Z',
  snapshot,
});

export interface DesignDeskOptions {
  designs?: DesignDocument[];
  brands?: { id: string; name: string }[];
  drafts?: Record<string, CommerceDraft>;
  /** Answers before the design store does. */
  answer?: DeskAnswer;
  person?: string;
}

/** The whole Desk over a design store that keeps what is saved and answers with it. */
export async function openDesignDesk(path: string, options: DesignDeskOptions = {}) {
  const store = new Map((options.designs ?? []).map((item) => [item.id, item]));
  const summary = ({ snapshot, ...rest }: DesignDocument) => ({ ...rest, locale: snapshot.locale });
  /** One page of what a search finds in a kind, the last changed first, with their number in its header. */
  const listed = (search: string) => {
    const query = new URLSearchParams(search);
    const text = query.get('search')?.toLowerCase() ?? '';
    const found = ({ title, snapshot }: DesignDocument) =>
      [title, snapshot.catalogue?.slug ?? ''].some((value) => value.toLowerCase().includes(text));
    const kept = [...store.values()].filter((item) => item.kind === query.get('kind') && !item.archived && found(item));
    const items = kept.sort((one, other) => other.updatedAtUtc.localeCompare(one.updatedAtUtc)).map(summary);
    const from = Number(query.get('offset') ?? 0);
    return Response.json(
      { data: items.slice(from, from + Number(query.get('limit') ?? 50)) },
      { headers: { 'X-Total-Count': String(items.length) } },
    );
  };
  const desk = await openDesk(
    path,
    (request) => {
      const answered = options.answer?.(request);
      if (answered !== undefined) return answered;
      const template = templateAsked(request.path);
      if (template) return Response.json(createCatalogueTemplate(template));
      const [, resource, id, child] =
        /\/api\/organizations\/[^/]+\/(design-documents|brands)(?:\/([^/]+))?(?:\/(.+))?$/.exec(request.path) ?? [];
      if (resource === 'brands')
        return Response.json(
          child === 'commerce'
            ? { data: options.drafts?.[id!] }
            : child
              ? { data: [] }
              : {
                  data: (options.brands ?? []).map((brand) => ({
                    ...brand,
                    organizationId: Org,
                    timeZone: 'Asia/Tashkent',
                  })),
                },
        );
      if (resource !== 'design-documents' || child) return undefined;
      if (request.method === 'GET') {
        if (!id) return listed(request.search);
        const found = store.get(id);
        return found ? Response.json({ data: found }) : Response.json({ status: 404 }, { status: 404 });
      }
      const input = request.body as { kind?: DesignDocument['kind']; title: string; snapshot: DesignSnapshot };
      const known = id ? store.get(id)! : savedDesign(9, input.snapshot);
      const saved = {
        ...known,
        ...input,
        id: known.id,
        revision: id ? known.revision + 1 : 1,
        updatedAtUtc: new Date().toISOString(),
      } as DesignDocument;
      store.set(saved.id, saved);
      return Response.json({ data: saved });
    },
    options.person,
  );
  const { wrapper } = desk;
  // The page is a chunk of its own.
  await vi.waitFor(() => {
    if (wrapper.find('.skeleton-gallery, .skeleton-rows').exists()) throw new Error('still loading');
  });
  await flushPromises();
  const all = (selector: string) => wrapper.findAll(selector);
  const byText = (selector: string, label: string): DOMWrapper<Element> => {
    const found = all(selector).find((item) => item.text() === label);
    if (!found) throw new Error(`Missing ${selector}: ${label}`);
    return found;
  };
  return {
    ...desk,
    byText,
    async press(label: string): Promise<void> {
      await byText('button', label).trigger('click');
      await flushPromises();
    },
    /** Presses keys where the focus is; `mod` is Command or Ctrl, as the platform has it. */
    async keys(key: string, { mod = false, shift = false, alt = false } = {}): Promise<KeyboardEvent> {
      const event = new KeyboardEvent('keydown', {
        key,
        shiftKey: shift,
        altKey: alt,
        [isApplePlatform() ? 'metaKey' : 'ctrlKey']: mod,
        bubbles: true,
        cancelable: true,
      });
      (document.activeElement ?? document.body).dispatchEvent(event);
      await flushPromises();
      return event;
    },
    saves: () => desk.requests.filter((request) => /design-documents/.test(request.path) && request.method !== 'GET'),
  };
}
export type DesignDeskControls = Awaited<ReturnType<typeof openDesignDesk>>;

/** The address of the card editor or the catalogue, on a saved design when one is named. */
export const editorAddress = (section: 'business-cards' | 'catalogue', query = '') =>
  `/organizations/${Org}/${section}${query && `?${query}`}`;
